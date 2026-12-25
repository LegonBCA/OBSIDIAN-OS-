import { listen } from '@tauri-apps/api/event'
import { command, native } from './platformBridge'
import { read, set, data, patch, inputStore, toast, fail, library } from './store'
const id = crypto.randomUUID()
type Packet = {
  app: string
  id: string
  room: string
  name: string
  ip?: string
  playing: string
  pads: number
  message?: string
  voice?: string
}
let bus: BroadcastChannel | undefined, off: (() => void) | undefined, timer: number | undefined
let context: AudioContext | undefined,
  stream: MediaStream | undefined,
  processor: ScriptProcessorNode | undefined
const schedule = new Map<string, number>()
function packet(): Packet {
  return {
    app: 'obsidian-lan-v1',
    id,
    room: data().room,
    name: data().settings.name.trim() || 'Jugador',
    playing: library().find((g) => g.id === read().activeGameProcess?.id)?.name ?? '',
    pads: inputStore.getState().pads.filter(Boolean).length,
  }
}
async function send(p: Packet) {
  if (native) await command('lan_send', { packet: p })
  else bus?.postMessage(p)
}
function append(p: Packet) {
  patch({
    messages: [
      ...data().messages,
      { room: p.room, name: p.name, message: p.message!, time: Date.now() },
    ].slice(-400),
  })
}
function receive(p: Packet) {
  if (
    !read().lan ||
    p.app !== 'obsidian-lan-v1' ||
    p.id === id ||
    p.room !== data().room ||
    typeof p.name !== 'string' ||
    typeof p.playing !== 'string' ||
    typeof p.id !== 'string' ||
    !Number.isInteger(p.pads)
  )
    return
  if (typeof p.voice === 'string') {
    if (read().muted || !context || p.voice.length > 8000) return
    try {
      const raw = atob(p.voice)
      const buffer = context.createBuffer(1, raw.length, 16000),
        samples = buffer.getChannelData(0)
      for (let i = 0; i < samples.length; i++) samples[i] = (raw.charCodeAt(i) - 128) / 128
      const node = context.createBufferSource()
      node.buffer = buffer
      node.connect(context.destination)
      const when = Math.max(context.currentTime + 0.025, schedule.get(p.id) ?? 0)
      node.start(when)
      schedule.set(p.id, when + buffer.duration)
    } catch {}
    return
  }
  const peers = read()
    .peers.filter((peer) => peer.id !== p.id)
    .slice(-31)
  set({
    peers: [
      ...peers,
      {
        id: p.id,
        name: p.name.slice(0, 48),
        ip: p.ip ?? 'Local',
        playing: p.playing.slice(0, 120),
        seen: Date.now(),
        pads: Math.max(0, Math.min(4, p.pads)),
      },
    ],
  })
  if (typeof p.message === 'string' && p.message.length <= 500) {
    append(p)
    if (read().page !== 'Chat LAN') toast('Mensaje de ' + p.name)
  }
}
export async function message(text: string) {
  if (!text.trim()) return
  const p = { ...packet(), message: text.trim().slice(0, 500) }
  if (read().lan) await send(p)
  append(p)
}
export async function mic() {
  if (stream) {
    processor?.disconnect()
    processor = undefined
    stream.getTracks().forEach((t) => t.stop())
    stream = undefined
    set({ mic: false })
    return
  }
  if (!read().lan || !context) throw Error('Conecta la sala para usar el micrófono')
  const ctx = context
  stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true },
  })
  const source = ctx.createMediaStreamSource(stream)
  processor = ctx.createScriptProcessor(2048, 1, 1)
  processor.onaudioprocess = (e) => {
    if (!read().mic) return
    const samples = e.inputBuffer.getChannelData(0),
      step = ctx.sampleRate / 16000
    let raw = ''
    for (let i = 0; i < samples.length; i += step)
      raw += String.fromCharCode(
        Math.min(255, Math.max(0, 128 + Math.round(samples[Math.floor(i)] * 127))),
      )
    void send({ ...packet(), voice: btoa(raw) }).catch(() => {
      if (read().mic) void mic()
    })
  }
  source.connect(processor)
  processor.connect(ctx.destination)
  set({ mic: true })
}
export async function connect() {
  if (read().lan) {
    if (stream) await mic()
    window.clearInterval(timer)
    off?.()
    bus?.close()
    if (native) await command('lan_connect', { enabled: false })
    set({ lan: false, peers: [] })
    await context?.close()
    context = undefined
    return
  }
  context ??= new AudioContext()
  await context.resume()
  if (native) {
    await command('lan_connect', { enabled: true })
    off = await listen<Packet>('lan-packet', (e) => receive(e.payload))
  } else {
    bus = new BroadcastChannel('obsidian-local')
    bus.onmessage = (e) => receive(e.data)
  }
  set({ lan: true })
  const announce = () => {
    set({ peers: read().peers.filter((p) => Date.now() - p.seen < 14000) })
    void send(packet()).catch(fail)
  }
  announce()
  timer = window.setInterval(announce, 4500)
}
