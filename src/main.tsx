import { themeOf, variables } from './themes'
import { Startup } from './Studio'
import { listen } from '@tauri-apps/api/event'
import React, { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Bell,
  ChevronRight,
  Gamepad2,
  LayoutGrid,
  Power,
  Search,
  SlidersHorizontal,
  Volume2,
} from 'lucide-react'
import '@fontsource-variable/inter/index.css'
import '@fontsource-variable/jetbrains-mono/index.css'
import './style.css'
import { connectModes, systemModeStore } from './systemModeStore'
import { Achievements, Home, Library, Mapper, Shop, Storage } from './Games'
import { Browser, Center, Gallery, Settings, Social } from './Extras'
import { LayerView } from './Layers'
import { Button, Feed, Heading, Notifications } from './components'
import {
  attempt,
  boot,
  data,
  fail,
  go,
  hub,
  inputStore,
  pollSession,
  push,
  read,
  refreshGallery,
  scan,
  set,
  tabs,
  toast,
} from './store'
import { bindGlobal, openLayer, useInputEngine } from './useInputEngine'
import { command, native } from './platformBridge'
import { UserButton } from './Personal'
import './v2.css'
import './v3.css'
import { useDevices, PadStatus, usePadLabel } from './Windows'
function Clock() {
  const [date, update] = useState(new Date())
  useEffect(() => {
    const timer = setInterval(() => update(new Date()), 1000)
    return () => clearInterval(timer)
  }, [])
  return (
    <time className="mono">
      {date.toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit', hour12: false })}
    </time>
  )
}
function Header() {
  const { page, metrics, data: d, gallery, activeGameProcess } = hub()
  const padLabel = usePadLabel()
  return (
    <header>
      <button className="brand" onClick={() => go('Inicio')} title="Inicio">
        <svg viewBox="0 0 40 44" fill="currentColor">
          <path fillRule="evenodd" d="M20 0 39 11v22L20 44 1 33V11ZM20 8 8 15v14l12 7 12-7V15Z" />
          <path d="M20 8 32 15 20 36Z" />
        </svg>
        <span>
          OBSIDIAN <strong>OS</strong>
        </span>
      </button>
      <nav>
        {tabs.map((t) => (
          <button
            key={t}
            aria-current={page === t || (t === 'Centro' && !tabs.includes(page)) ? 'page' : undefined}
            onClick={() => go(t)}
          >
            {t === 'Centro' && <LayoutGrid />}
            {t}
          </button>
        ))}
      </nav>
      <div className="tools">
        {gallery?.recording && <b className="record">● REC</b>}
        {activeGameProcess && (
          <Button title="Sesión activa" onClick={() => openLayer('overlay')}>
            <Gamepad2 />
          </Button>
        )}
        {d.settings.hud && metrics && (
          <span className="mini mono">
            CPU {metrics.cpu.toFixed(0)}%<br />
            RAM {Math.round((metrics.ram * 100) / metrics.total)}%
          </span>
        )}
        <Button title="Buscar" onClick={() => openLayer('search')}>
          <Search />
        </Button>
        <Button title="Actividad" onClick={() => push({ type: 'activity' })}>
          <Bell />
          {d.queue.length > 0 && <sup>{d.queue.length}</sup>}
        </Button>
        <Button title="Acceso rápido" onClick={() => openLayer('quick')}>
          <SlidersHorizontal />
        </Button>
        <Button title={padLabel} onClick={() => go('Controles')}>
          <PadStatus />
        </Button>
        <UserButton />
        <Clock />
        <Button title="Sistema" onClick={() => push({ type: 'power' })}>
          <Power />
        </Button>
      </div>
    </header>
  )
}
function Footer() {
  const device = inputStore((s) => s.device)
  const [a, b, y, more] =
    device === 'kbm'
      ? ['Click', 'Esc', 'Ctrl K', 'Ctrl Q']
      : device === 'xbox'
        ? ['A', 'B', 'Y', '☰']
        : ['✕', '○', '△', 'PS']
  return (
    <footer>
      <div>
        <kbd>{a}</kbd>Seleccionar <kbd>{b}</kbd>Volver <kbd>{y}</kbd>Buscar <kbd>{more}</kbd>Acceso
        rápido
      </div>
      <div>
        <Volume2 />
        {native ? 'Windows' : 'Modo navegador'}
        <ChevronRight />
        {device === 'kbm' ? 'Ratón y teclado' : device === 'xbox' ? 'Xbox' : 'PlayStation'}
      </div>
    </footer>
  )
}
function View({ page }: { page: string }) {
  switch (page) {
    case 'Inicio':
      return <Home />
    case 'Biblioteca':
      return <Library />
    case 'Tienda':
      return <Shop />
    case 'Logros':
      return <Achievements />
    case 'Almacenamiento':
      return <Storage />
    case 'Controles':
      return <Mapper />
    case 'Centro':
      return <Center />
    case 'Capturas':
      return <Gallery />
    case 'Navegador':
      return <Browser />
    case 'Ajustes':
      return <Settings />
    case 'Actividad':
      return (
        <>
          <Heading title="Actividad" />
          <Feed />
        </>
      )
    default:
      return <Social page={page} />
  }
}
import { useAchievementSync } from './AchievementSync'
function App() {
  useAchievementSync()
  useInputEngine()
  useDevices()
  const [starting, showBoot] = useState(() => systemModeStore.getState().mode === 'Console')
  const mode = systemModeStore((v) => v.mode)
  const {
    page,
    idle,
    modalStack,
    activeGameProcess,
    data: { settings: s },
  } = hub()
  const theme = themeOf(s)
  const overlay = !!activeGameProcess && ['overlay', 'quick'].includes(modalStack[0]?.type)
  useEffect(() => {
    if (!activeGameProcess?.pid || !native || !s.hud) return
    let disposed = false,
      timer = 0
    async function sample() {
      try {
        const gameFps = await command<{ fps: number; ms: number; low: number } | null>('sample_game_fps')
        if (disposed) return
        set({ gameFps: gameFps ?? undefined })
        timer = window.setTimeout(sample, 1200)
      } catch {
        if (!disposed) set({ gameFps: undefined })
      }
    }
    void sample()
    return () => {
      disposed = true
      clearTimeout(timer)
      set({ gameFps: undefined })
    }
  }, [activeGameProcess?.pid, s.hud])
  useEffect(() => {
    if (!native) return
    const bind = bindGlobal()!
    if (read().activeGameProcess) bind(true)
    const unsub = hub.subscribe((now, prev) => {
      if (!!now.activeGameProcess !== !!prev.activeGameProcess) bind(!!now.activeGameProcess)
    })
    let busy = false,
      ticks = 0
    async function poll(heartbeat = false) {
      if (busy) return
      busy = true
      try {
        const { mode, visible } = systemModeStore.getState()
        if (mode === 'Desktop' && !read().gallery?.recording) return
        if (mode === 'Gaming' && !visible && !heartbeat) return
        await pollSession()
        if (heartbeat || ticks % 2 === 0) set({ metrics: await command('get_system_metrics') })
        if (ticks % 3 === 0 && read().gallery?.recording) await refreshGallery()
        if (ticks % 25 === 0 && data().queue.length) await scan(false)
        ticks++
      } catch (e) {
        fail(e)
      } finally {
        busy = false
      }
    }
    const captureEnd = listen<{ Ok?: unknown; Err?: string }>('capture-finished', ({ payload }) => {
      void attempt(refreshGallery)
      if (payload.Err) fail(payload.Err)
      else toast('Clip guardado')
    })
    void poll()
    const off = listen('game-heartbeat', () => {
      if (!systemModeStore.getState().visible) void poll(true)
    })
    const timer = setInterval(() => void poll(), 1000)
    return () => {
      clearInterval(timer)
      void off.then((end) => end())
      void captureEnd.then((fn) => fn())
      unsub()
      bind(false)
    }
  }, [])
  return (
    <div
      data-theme={theme.name}
      data-motion={theme.animation}
      data-mode={mode}
      className={'app ' + (overlay ? 'in-game' : '')}
      style={{
        ...variables(theme),
        filter: 'brightness(' + s.light + '%) ' + (s.night ? 'sepia(.36)' : ''),
      }}
    >
      {starting ? (
        <Startup enter={() => showBoot(false)} />
      ) : (
        <div className={'shell ' + (page === 'Inicio' ? 'landing' : '')} inert={!!modalStack.length}>
          <div className="aura" />
          <Header />
          <main key={page}>
            <View page={page} />
          </main>
          <Footer />
        </div>
      )}
      {modalStack.map((l, i) => (
        <LayerView key={l.key} layer={l} active={i === modalStack.length - 1} />
      ))}
      <Notifications />
      {idle && (
        <div className="idle">
          <Clock />
        </div>
      )}
    </div>
  )
}
class Boundary extends React.Component<{ children: React.ReactNode }, { error: string }> {
  state = { error: '' }
  static getDerivedStateFromError(error: Error) {
    return { error: error.message }
  }
  componentDidCatch(error: Error) {
    fail(error)
  }
  render() {
    return this.state.error ? (
      <div className="box">
        <h2>No se pudo mostrar esta vista</h2>
        <p>{this.state.error}</p>
        <Button
          onClick={() => {
            go('Inicio')
            this.setState({ error: '' })
          }}
        >
          Inicio
        </Button>
      </div>
    ) : (
      this.props.children
    )
  }
}
const root = createRoot(document.getElementById('root')!)
root.render(<div className="splash">OBSIDIAN OS</div>)
window.addEventListener('unhandledrejection', (e) => {
  e.preventDefault()
  fail(e.reason)
})
void attempt(boot)
  .then(() => attempt(connectModes))
  .finally(() =>
    root.render(
      <Boundary>
        <App />
      </Boundary>,
    ),
  )
