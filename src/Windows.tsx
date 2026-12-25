import { useEffect, useState } from 'react'
import { listen } from '@tauri-apps/api/event'
import { register, unregister } from '@tauri-apps/plugin-global-shortcut'
import { create } from 'zustand'
import { Gamepad2, Monitor, Speaker } from 'lucide-react'
import { command, native } from './platformBridge'
import { attempt, fail, hub, inputStore, settings, set, toast } from './store'
import { Button, Toggle } from './components'
import { openLayer, focusables } from './useInputEngine'
import { systemModeStore } from './systemModeStore'
type Pad = { id: string; name: string; battery?: number; vendor?: number; product?: number }
type Audio = { devices: { id: string; name: string }[]; active: string }
export type Display = { id: string; width: number; height: number; primary: boolean }
const devices = create<{ pads: Pad[]; monitors: Display[]; audio?: Audio }>(() => ({
  pads: [],
  monitors: [],
}))
export function haptic() {
  const pad = Array.from(navigator.getGamepads?.() ?? []).find((p) => p?.vibrationActuator)
  if (pad?.vibrationActuator?.playEffect)
    void pad.vibrationActuator
      .playEffect('dual-rumble', { duration: 85, weakMagnitude: 0.2, strongMagnitude: 0.1 })
      .catch(() => {})
  else if (native) void command('pulse_pad').catch(() => {})
}
export function useDevices() {
  useEffect(() => {
    if (!native) return
    let registered = false
    const hotkey = 'Control+Alt+Space'
    void register(hotkey, (ev) => {
      if (ev.state !== 'Pressed') return
      void attempt(async () => {
        if (systemModeStore.getState().mode === 'Desktop') await command('show_console')
        openLayer('quick')
      })
    })
      .then(() => {
        registered = true
      })
      .catch(fail)
    const guide = listen('guide-pressed', () => {
      if (!systemModeStore.getState().visible || !document.hasFocus()) openLayer('quick')
    })
    const unlisten = listen<Pad[]>('pads-changed', ({ payload }) => {
      const old = devices.getState().pads
      const next = payload.some((v) => !old.some((o) => o.id === v.id))
      devices.setState({ pads: payload })
      if (next || old.length !== payload.length) {
        toast(next ? 'Mando conectado' : 'Mando desconectado')
        if (next) recoverFocus()
        haptic()
      }
    })
    void command<Pad[]>('get_pads')
      .then((pads) => devices.setState({ pads }))
      .catch(fail)
    return () => {
      if (registered) void unregister(hotkey)
      void unlisten.then((off) => off())
      void guide.then((off) => off())
    }
  }, [])
}
export function usePadLabel() {
  const count = devices((s) => s.pads.filter(Boolean).length)
  const web = inputStore((s) => s.pads.filter(Boolean).length)
  const total = Math.max(web, count)
  return total
    ? total + (total === 1 ? ' mando conectado' : ' mandos conectados')
    : 'Sin mando conectado'
}
export function PadStatus() {
  const pads = devices((s) => s.pads),
    web = inputStore((v) => v.pads)
  const count = Math.max(web.filter(Boolean).length, pads.length)
  const battery = pads.find((p) => p.battery != null)?.battery
  return (
    <>
      <Gamepad2 className={count ? '' : 'offline'} />
      <small>{battery != null ? battery + '%' : count || ''}</small>
    </>
  )
}
export function Outputs() {
  const audio = devices((s) => s.audio)
  const sync = async (id?: string) => {
    const next = await command<Audio>('audio_outputs', { id })
    devices.setState({ audio: next })
    if (id) {
      set({ master: await command<number>('get_set_audio_volume') })
      toast('Salida de audio actualizada')
    }
  }
  useEffect(() => {
    void attempt(() => sync())
  }, [])
  return (
    <div>
      <h3>
        <Speaker />
        Salida de Windows
      </h3>
      <div className="choices">
        {audio?.devices.map((d) => (
          <button
            key={d.id}
            aria-pressed={audio.active === d.id}
            onClick={() => void attempt(() => sync(d.id))}
          >
            {d.name}
          </button>
        ))}
        <Button onClick={() => sync()}>Actualizar salidas</Button>
      </div>
    </div>
  )
}
export function DisplayPicker({ value, change }: { value: string; change: (value: string) => unknown }) {
  const monitors = devices((s) => s.monitors)
  useEffect(() => {
    void command<Display[]>('monitors')
      .then((monitors) => devices.setState({ monitors }))
      .catch(fail)
  }, [])
  return (
    <div>
      <h3>
        <Monitor />
        Pantalla de destino
      </h3>
      <div className="choices">
        {monitors.map((m, i) => (
          <button
            key={m.id}
            aria-pressed={value ? value === m.id : m.primary}
            onClick={() => void attempt(() => change(m.id))}
          >
            {m.primary ? 'Principal' : 'Pantalla ' + (i + 1)} · {m.width} × {m.height}
          </button>
        ))}
      </div>
    </div>
  )
}
export function WindowsSettings() {
  const [startup, save] = useState<boolean>()
  const s = hub((h) => h.data.settings)
  useEffect(() => {
    void command<boolean>('startup').then(save).catch(fail)
  }, [])
  return (
    <>
      <Toggle
        label="Abrir al conectar un mando"
        value={s.wake}
        change={() => settings({ wake: !s.wake })}
      />
      {startup !== undefined && (
        <Toggle
          label="Iniciar en la bandeja con Windows"
          value={startup}
          change={async () => save(await command('startup', { enabled: !startup }))}
        />
      )}
      <DisplayPicker
        value={s.display}
        change={async (display) => {
          await command('set_display', { id: display })
          settings({ display })
        }}
      />
    </>
  )
}

function family(p: Pad) {
  if (
    (p.vendor === 1356 && [3302, 3570].includes(p.product ?? 0)) ||
    /dualsense|0ce6|0df2/i.test(p.name)
  )
    return 'DualSense'
  if (p.vendor === 1356 || /dualshock|wireless controller|054c|playstation/i.test(p.name))
    return 'DualShock'
  if (p.vendor === 1118 || /xbox|xinput|045e/i.test(p.name)) return 'Xbox'
  return 'Gamepad'
}
export function recoverFocus() {
  if (
    systemModeStore.getState().mode === 'Desktop' ||
    (systemModeStore.getState().mode === 'Gaming' && !systemModeStore.getState().visible)
  )
    return
  inputStore.setState({ last: Date.now() })
  set({ idle: false })
  requestAnimationFrame(() => {
    const all = focusables()
    if (!all.includes(document.activeElement as HTMLElement))
      (all.find((el) => el.hasAttribute('data-first')) ?? all[0])?.focus({ preventScroll: true })
  })
}
function slots(web: string[], pads: Pad[]) {
  const remaining = [...pads]
  const list: (Pad | undefined)[] = Array.from({ length: 4 })
  web.slice(0, 4).forEach((name, i) => {
    if (!name) return
    const fallback = { id: 'web-' + i, name }
    const kind = family(fallback)
    const match = remaining.findIndex(
      (p) => family(p) === kind || [family(p), kind].every((k) => k.startsWith('Dual')),
    )
    list[i] = match >= 0 ? remaining.splice(match, 1)[0] : fallback
  })
  for (const p of remaining) {
    const at = list.findIndex((a) => !a)
    if (at >= 0) list[at] = p
  }
  return list
}
export function ControllerSlots() {
  const pads = devices((s) => s.pads),
    web = inputStore((s) => s.pads)
  return (
    <div className="slots">
      {slots(web, pads).map((pad, i) => (
        <div key={i} className={pad ? 'connected' : ''} title={pad?.name}>
          <b>
            P{i + 1} <Gamepad2 />{' '}
            {pad && (
              <span>
                {family(pad) === 'Xbox' ? 'ABXY' : family(pad).startsWith('Dual') ? '△ ○ × □' : 'USB'}
              </span>
            )}
          </b>
          <strong>{pad ? family(pad) : 'Libre'}</strong>
          <small>{pad ? 'Conectado' : 'Desconectado'}</small>
          {pad && (
            <small>{pad.battery != null ? 'Batería ' + pad.battery + '%' : 'Batería sin datos'}</small>
          )}
        </div>
      ))}
    </div>
  )
}
