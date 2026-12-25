import { create } from 'zustand'
import { systemModeStore } from './systemModeStore'
import { command, native, external, loadData, storeData, inFront } from './platformBridge'
export type Game = {
  historical?: number
  played?: number
  manual?: boolean
  id: string
  name: string
  source: string
  steam?: string
  path?: string
  logo?: string
  cover?: string
  hero?: string
  genre?: string
  price?: number
  discount?: number
  currency?: string
}
export const steamGame = (steam: string, name: string, genre: string, price?: number): Game => ({
  id: 'steam-' + steam,
  steam,
  name,
  genre,
  source: 'Steam',
  price,
})
export const catalog = [
  steamGame('1245620', 'ELDEN RING', 'Rol'),
  steamGame('1091500', 'Cyberpunk 2077', 'Rol'),
  steamGame('1551360', 'Forza Horizon 5', 'Carreras'),
  steamGame('1145350', 'Hades II', 'Acción'),
  steamGame('1174180', 'Red Dead Redemption 2', 'Aventura'),
  steamGame('367520', 'Hollow Knight', 'Aventura'),
  steamGame('1593500', 'God of War', 'Acción'),
  steamGame('620', 'Portal 2', 'Puzles'),
  steamGame('413150', 'Stardew Valley', 'Simulación'),
  steamGame('730', 'Counter-Strike 2', 'Acción', 0),
  steamGame('570', 'Dota 2', 'Estrategia', 0),
  steamGame('1085660', 'Destiny 2', 'Acción', 0),
  steamGame('230410', 'Warframe', 'Acción', 0),
  steamGame('814380', 'Sekiro: Shadows Die Twice', 'Acción'),
]
export const tabs = ['Inicio', 'Biblioteca', 'Tienda', 'Logros', 'Centro']
export const pages = [
  ...tabs,
  'Almacenamiento',
  'Capturas',
  'Navegador',
  'Chat LAN',
  'Remote Play',
  'Together',
  'Ajustes',
  'Actividad',
  'Controles',
]
export const duration = (secs: number) =>
  secs >= 3600
    ? Math.floor(secs / 3600) + ' h ' + Math.floor((secs % 3600) / 60) + ' min'
    : secs >= 60
      ? Math.floor(secs / 60) + ' min'
      : Math.floor(secs) + ' s'
export const gb = (b: number) => (b / 1e9).toLocaleString('es', { maximumFractionDigits: 1 }) + ' GB'
export type Profile = { dead: number; right: number; sensitivity: number; curve: number; keys: number[] }
export const defaultProfile: Profile = {
  dead: 0.25,
  right: 0.25,
  sensitivity: 1,
  curve: 1,
  keys: Array.from({ length: 17 }, (_, i) => i),
}
export type Achievement = { key?: string; name: string; done: boolean }
export type PlaySession = {
  started: number
  last: number
  session: number
  recovered?: boolean
  elapsedMs?: number
}
export type Stats = {
  sessions?: PlaySession[]
  performance?: { plan: string; volume: number; display: string; controller: string }
  trailer?: string
  music?: string
  fav?: boolean
  wish?: boolean
  last?: number
  session?: number
  time?: number
  ach?: Achievement[]
  notes?: string
  profile?: Profile
  cover?: string
  hero?: string
  alias?: string
  progress?: number
}
export type Line = { room: string; name: string; message: string; time: number }
export const widgetTitles = ['Reloj', 'Últimos logros', 'Sistema', 'Amigos', 'Almacenamiento'] as const
export type Widget = (typeof widgetTitles)[number]
export type Player = {
  id: string
  name: string
  avatar: number
  save?: Pick<Data, 'stats' | 'feed' | 'selected' | 'history' | 'messages' | 'bookmarks' | 'settings'>
}
export type Data = {
  savedSteam?: Game[]
  player: string
  players: Player[]
  games: Game[]
  stats: Record<string, Stats>
  selected: string
  catalogue: Game[]
  queue: Game[]
  feed: { text: string; time: number }[]
  settings: {
    look?: import('./themes').Theme
    customThemes?: import('./themes').Theme[]
    recordMic: boolean
    recordAudio: boolean
    updates: boolean
    endpoint: string
    publicKey: string
    ui: number
    mute: boolean
    idle: number
    light: number
    night: boolean
    hud: boolean
    limit: number
    buffer: number
    name: string
    host: string
    resolution: number
    fps: number
    bitrate: number
    theme: string
    steamId: string
    wake: boolean
    display: string
    ambient: boolean
    previews: boolean
    widgets: Widget[]
    onlineArt: boolean
  }
  history: string[]
  room: string
  messages: Line[]
  bookmarks: string[]
}
const initial: Data = {
  player: 'default',
  players: [{ id: 'default', name: 'Jugador', avatar: 0 }],
  games: [],
  stats: {},
  selected: '',
  catalogue: [],
  queue: [],
  feed: [],
  settings: {
    recordMic: false,
    recordAudio: true,
    updates: false,
    endpoint: '',
    publicKey: '',
    ui: 25,
    mute: false,
    idle: 10,
    light: 100,
    night: false,
    hud: true,
    limit: 10,
    buffer: 30,
    name: 'Jugador',
    host: '',
    resolution: 1080,
    fps: 60,
    bitrate: 20000,
    steamId: '',
    wake: false,
    display: '',
    theme: 'Obsidian Violet',
    ambient: false,
    previews: true,
    widgets: [...widgetTitles],
    onlineArt: true,
  },
  history: [],
  room: 'LOCAL',
  messages: [],
  bookmarks: [],
}
export type Gpu = {
  name: string
  vram: number
  used?: number
  temperature?: number
  load?: number
  source: string
}
type Metrics = {
  own?: { cpu: number; ram: number }
  gpu: Gpu[]
  cpu: number
  ram: number
  total: number
  uptime: number
  host: string
  ip?: string
  disks: { name: string; total: number; used: number; free: number }[]
}
export type Clip = { name: string; bytes: number; path: string }
type Gallery = { items: Clip[]; folder: string; recording: boolean; ffmpeg: boolean; ended: boolean }
export type Active = {
  id: string
  pid?: number
  seconds: number
  pending: boolean
  running: boolean
  failed: boolean
  saved?: Stats
}
export type Layer = {
  type:
    | 'detail'
    | 'search'
    | 'quick'
    | 'power'
    | 'overlay'
    | 'confirm'
    | 'keyboard'
    | 'add'
    | 'clip'
    | 'activity'
    | 'personalize'
    | 'options'
  game?: Game
  clip?: Clip
  title?: string
  action?: () => unknown
  target?: HTMLInputElement | HTMLTextAreaElement
  restore?: HTMLElement
  key?: number
}
export type Peer = { id: string; ip: string; name: string; playing: string; pads: number; seen: number }
type Hub = {
  data: Data
  page: string
  modalStack: Layer[]
  toasts: { id: number; text: string }[]
  metrics?: Metrics
  activeGameProcess?: Active
  gameFps?: { fps: number; ms: number; low: number }
  gallery?: Gallery
  fps: number
  idle: boolean
  master?: number
  peers: Peer[]
  lan: boolean
  mic: boolean
  muted: boolean
  tools: Record<string, { installed: boolean; running: boolean }>
  url: string
  filter: string
}
export const hub = create<Hub>(() => ({
  data: initial,
  page: 'Inicio',
  modalStack: [],
  toasts: [],
  fps: 0,
  idle: false,
  peers: [],
  lan: false,
  mic: false,
  muted: false,
  tools: {},
  url: '',
  filter: 'Todos',
}))
export const read = hub.getState,
  set = hub.setState
export const inputStore = create<{
  device: 'kbm' | 'xbox' | 'playstation'
  pads: string[]
  last: number
}>(() => ({ device: 'kbm', pads: [], last: Date.now() }))
export const data = () => read().data
export const selected = () => library().find((g) => g.id === data().selected) ?? library()[0]
export function library(d = data()) {
  const all = new Map<string, Game>()
  for (const g of [...d.games, ...(d.savedSteam ?? []), ...d.catalogue, ...catalog])
    if (!all.has(g.id)) all.set(g.id, g)
  return [...all.values()].map((g) => ({ ...g, name: d.stats[g.id]?.alias || g.name }))
}
export const installed = (g: Game) => data().games.some((i) => i.id === g.id)
export const stats = (g: Game) => data().stats[g.id] ?? {}
let soundContext: AudioContext | undefined
const freqs = { move: 500, confirm: 780, back: 320, open: 620, toast: 920, award: 1250 }
export function sound(kind: keyof typeof freqs) {
  const { ui, mute } = data().settings
  if (mute || !ui || !navigator.userActivation?.hasBeenActive) return
  try {
    const ctx = (soundContext ??= new AudioContext())
    if (ctx.state === 'suspended') void ctx.resume()
    const osc = ctx.createOscillator(),
      gain = ctx.createGain(),
      now = ctx.currentTime
    osc.frequency.value = freqs[kind]
    osc.frequency.exponentialRampToValueAtTime(freqs[kind] * (kind === 'back' ? 0.72 : 1.34), now + 0.08)
    gain.gain.setValueAtTime(0.0001, now)
    gain.gain.linearRampToValueAtTime(ui * 0.00065, now + 0.009)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.105)
    osc.connect(gain).connect(ctx.destination)
    osc.start()
    osc.stop(now + 0.11)
  } catch {}
}
let id = 0
export function toast(text: string) {
  if (text.startsWith('Mando ') && read().toasts.some((t) => t.text === text)) return
  const key = ++id
  set({ toasts: [...read().toasts, { id: key, text }].slice(-6) })
  if (text.startsWith('Logro desbloqueado')) {
    sound('confirm')
    setTimeout(() => sound('toast'), 90)
    setTimeout(() => sound('award'), 190)
  } else sound('toast')
}
export function fail(error: unknown) {
  if (native) void command('log_event', { error: true, detail: String(error) }).catch(() => {})
  toast(error instanceof Error ? error.message : String(error))
}
export async function attempt(action: () => unknown) {
  try {
    await action()
  } catch (error) {
    fail(error)
  }
}
let saving = Promise.resolve()
export function patch(partial: Partial<Data>) {
  const value = { ...data(), ...partial }
  set({ data: value })
  saving = saving.then(() => storeData(value)).catch(fail)
}
export const flush = () => saving
export const settings = (change: Partial<Data['settings']>) =>
  patch({ settings: { ...data().settings, ...change } })
export const update = (g: Game, change: Stats) =>
  patch({ stats: { ...data().stats, [g.id]: { ...stats(g), ...change } } })
export function log(text: string) {
  if (native) void command('log_event', { error: false, detail: text }).catch(() => {})
  patch({ feed: [{ text, time: Date.now() }, ...data().feed].slice(0, 120) })
  toast(text)
}
export function select(g: Game) {
  if (data().selected !== g.id) patch({ selected: g.id })
}
export const top = () => read().modalStack.at(-1)
export function push(layer: Layer) {
  if (top()?.type === layer.type) return
  const restore = document.activeElement as HTMLElement
  set({ modalStack: [...read().modalStack, { ...layer, restore, key: ++id }], idle: false })
  sound('open')
}
export function pop() {
  const layer = top()
  if (!layer) return
  set({ modalStack: read().modalStack.slice(0, -1) })
  sound('back')
  requestAnimationFrame(() => {
    if (layer.restore?.isConnected) {
      layer.restore.dataset.restoring = 'true'
      layer.restore.focus({ preventScroll: true })
      delete layer.restore.dataset.restoring
    }
  })
}
export function go(page: string, g?: Game) {
  if (g) select(g)
  set({ page, modalStack: [], filter: 'Todos', idle: false })
  requestAnimationFrame(() => {
    document.querySelector('main')?.scrollTo(0, 0)
    ;(
      document.querySelector<HTMLElement>('main [data-first],main button') ??
      document.querySelector<HTMLElement>('header button')
    )?.focus({ preventScroll: true })
  })
}
export function confirmAction(title: string, action: () => unknown) {
  push({ type: 'confirm', title, action })
}
export async function scan(announce = true) {
  const games = await command<Game[]>('scan_local_games')
  const before = data().games
  const added = games.filter((g) => !before.some((old) => old.id === g.id))
  const history = { ...data().stats }
  for (const g of games) {
    if (!g.historical || read().activeGameProcess?.id === g.id) continue
    const old = history[g.id] ?? {}
    history[g.id] = {
      ...old,
      time: Math.max(g.historical, old.time ?? 0),
      last: Math.max(old.last ?? 0, g.played ?? 0),
    }
  }
  patch({ games, stats: history, queue: data().queue.filter((q) => !games.some((g) => g.id === q.id)) })
  if (announce || (before.length && added.length))
    log(
      added.length
        ? 'Instalación detectada · ' + added.map((g) => g.name).join(', ')
        : games.length + ' juegos encontrados',
    )
}
export async function refreshGallery() {
  const gallery = await command<Gallery>('list_local_captures')
  set({ gallery })
  if (gallery.ended) log('Grabación finalizada')
}
export async function refreshTools() {
  set({ tools: await command('tools_status') })
}
async function syncSessions() {
  const player = data().player
  const journal = await command<Record<string, Stats> | null>('session_times', { player })
  if (!journal || player !== data().player) return
  const merged = { ...data().stats }
  for (const [id, entry] of Object.entries(journal)) {
    const old = merged[id] ?? {}
    merged[id] = {
      ...old,
      time: Math.max(old.time ?? 0, entry.time ?? 0),
      last: Math.max(old.last ?? 0, entry.last ?? 0),
      session: entry.session ?? old.session,
      sessions: entry.sessions ?? old.sessions,
    }
  }
  patch({ stats: merged })
}
export async function boot() {
  const saved = await loadData<Data>()
  if (saved)
    set({ data: { ...initial, ...saved, settings: { ...initial.settings, ...saved.settings } } })
  if (native) {
    await attempt(() => scan(false))
    await attempt(syncSessions)
    await attempt(() => command('restore_trailers'))
    void attempt(refreshGallery)
    void attempt(refreshTools)
    void command<number>('get_set_audio_volume')
      .then((master) => set({ master }))
      .catch(() => {})
  }
}
let capturing = false
export async function capture(record = false) {
  if (capturing) return
  capturing = true
  try {
    await captureAction(record)
  } catch (err) {
    if (native) void refreshGallery().catch(() => {})
    throw err
  } finally {
    capturing = false
  }
}
async function captureAction(record: boolean) {
  if (!read().gallery?.ffmpeg) {
    toast('Añade ffmpeg.exe a resources/bin y compruébalo en Diagnóstico')
    return
  }
  const { buffer, limit } = data().settings
  const start = !read().gallery?.recording
  if (read().activeGameProcess && (!record || start)) {
    systemModeStore.setState({ visible: false })
    await inFront(false)
    set({ modalStack: [] })
    await command('return_to_game')
    await new Promise((resolve) => setTimeout(resolve, 400))
  }
  if (record)
    await command('start_stop_recording', {
      start,
      duration: buffer,
      limit: limit * 1e9,
      desktop: data().settings.recordAudio,
      microphone: data().settings.recordMic,
    })
  else await command('capture_screenshot', { limit: limit * 1e9 })
  await refreshGallery()
  log(record ? (start ? 'Grabación iniciada' : 'Clip guardado') : 'Captura guardada')
}
export async function play(g: Game) {
  if (read().activeGameProcess?.id === g.id) {
    systemModeStore.setState({ visible: false })
    await inFront(false)
    set({ modalStack: [] })
    await command('return_to_game')
    return
  }
  if (!installed(g)) {
    await external('https://store.steampowered.com/app/' + g.steam + '/')
    return
  }
  if (!native) {
    if (!g.steam) throw Error('Abre este juego desde OBSIDIAN OS para Windows')
    await external('steam://rungameid/' + g.steam)
    log('Solicitud enviada a Steam · ' + g.name)
    return
  }
  await flush()
  try {
    await command('launch_game', { id: g.id })
  } catch (e) {
    if (!read().activeGameProcess) {
      systemModeStore.setState({ mode: 'Console', visible: true })
      inputStore.setState({ last: Date.now() })
      go('Inicio')
    }
    throw e
  }
  set({
    activeGameProcess: { id: g.id, pending: true, running: false, failed: false, seconds: 0 },
    modalStack: [],
  })
  select(g)
  log('Abriendo ' + g.name)
}
export async function pollSession() {
  const active = read().activeGameProcess
  if (!active) return
  const next = await command<Active | null>('get_active_game_status')
  if (next?.running || next?.pending) {
    if (read().activeGameProcess?.id === next.id) set({ activeGameProcess: next })
    return
  }
  // A single native end event owns accounting even when the last poll overlaps it.
}
export function finishSession(next: Active) {
  set({ activeGameProcess: undefined, gameFps: undefined, modalStack: [], page: 'Inicio', idle: false })
  inputStore.setState({ last: Date.now() })
  go('Inicio')
  const game = library().find((g) => g.id === next.id)
  if (!next || !game || next.failed) {
    toast('No se detectó el inicio del juego')
    return
  }
  update(
    game,
    next.saved ?? {
      last: Date.now(),
      session: next.seconds,
      time: (stats(game).time ?? 0) + next.seconds,
    },
  )
  log(game.name + ' · sesión de ' + duration(next.seconds))
}

export function switchPlayer(target: Player) {
  if (read().activeGameProcess || read().lan) {
    toast('Finaliza la partida y desconecta la sala antes de cambiar de perfil')
    return
  }
  const current = data()
  const { stats, feed, selected, history, messages, bookmarks, settings } = current
  const save = { stats, feed, selected, history, messages, bookmarks, settings }
  const others = current.players
    .filter((p) => p.id !== target.id)
    .map((p) => (p.id === current.player ? { ...p, save } : p))
  const players = [...others, { ...target, save: undefined }]
  const next = target.save ?? {
    stats: {},
    feed: [],
    selected: '',
    history: [],
    messages: [],
    bookmarks: [],
    settings: { ...initial.settings, name: target.name },
  }
  patch({ ...next, settings: { ...initial.settings, ...next.settings }, player: target.id, players })
  go('Inicio')
  if (native)
    void attempt(async () => {
      await flush()
      await scan(false)
      await syncSessions()
    })
}
