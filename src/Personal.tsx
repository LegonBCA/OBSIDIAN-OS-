import { useEffect, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Clock3,
  Trophy,
  Users,
  HardDrive,
  Cpu,
  Orbit,
  Cat,
  Gamepad2,
  Headphones,
  Rocket,
  Ghost,
  Settings2,
} from 'lucide-react'
import { motion, useReducedMotion } from 'framer-motion'
import {
  Game,
  hub,
  settings,
  Widget,
  widgetTitles,
  patch,
  switchPlayer,
  go,
  gb,
  push,
  stats,
  toast,
} from './store'
import { ThemeStudio } from './Studio'
import { Button, Field, Toggle } from './components'
import { native, localSrc } from './platformBridge'
import { systemModeStore } from './systemModeStore'
const icons = [Orbit, Cat, Rocket, Ghost, Gamepad2, Headphones]
export function Avatar({ index }: { index: number }) {
  const Icon = icons[index] ?? Orbit
  return (
    <span className="avatar" data-icon={index}>
      <Icon />
    </span>
  )
}
export function UserButton() {
  const { players, player } = hub((v) => v.data),
    current = players.find((p) => p.id === player) ?? players[0]
  return (
    <Button title={'Perfil · ' + current.name} onClick={() => push({ type: 'personalize' })}>
      <Avatar index={current.avatar} />
    </Button>
  )
}
export function Personal() {
  const { players, player, settings: s } = hub((v) => v.data),
    current = players.find((p) => p.id === player)!
  const [name, edit] = useState(current.name)
  const widgets = s.widgets
  function move(w: Widget, delta: number) {
    const order = widgets.filter((t) => t !== w)
    order.splice(widgets.indexOf(w) + delta, 0, w)
    settings({ widgets: order })
  }
  const replace = (update: Partial<typeof current>) =>
    patch({ players: players.map((p) => (p === current ? { ...p, ...update } : p)) })
  return (
    <>
      <h3>Perfiles locales</h3>
      <div className="choices">
        {players.map((p) => (
          <button
            key={p.id}
            aria-pressed={p === current}
            onClick={() => {
              if (p.id !== player) switchPlayer(p)
              else toast('Perfil activo · ' + current.name)
            }}
          >
            <Avatar index={p.avatar} />
            {p.name}
          </button>
        ))}
      </div>
      <div className="row">
        <Field label="Nombre de perfil" value={name} onChange={edit} max={24} />
        <Button
          onClick={() => {
            if (!name.trim()) return toast('Escribe un nombre')
            replace({ name: name.trim() })
            settings({ name: name.trim() })
            toast('Nombre guardado')
          }}
        >
          Renombrar
        </Button>
        <Button
          onClick={() => {
            if (!name.trim() || players.some((p) => p.name === name.trim()))
              return toast('Elige otro nombre de perfil')
            switchPlayer({
              id: crypto.randomUUID(),
              name: name.trim(),
              avatar: players.length % icons.length,
            })
          }}
        >
          Crear perfil
        </Button>
      </div>
      <div className="choices">
        {icons.map((_, i) => (
          <button
            key={i}
            aria-label={'Avatar ' + (i + 1)}
            aria-pressed={current.avatar === i}
            onClick={() => replace({ avatar: i })}
          >
            <Avatar index={i} />
          </button>
        ))}
      </div>
      <h3>Apariencia</h3>
      <ThemeStudio compact />
      <Toggle
        label="Tráiler tras 2 segundos"
        value={s.previews}
        change={() => settings({ previews: !s.previews })}
      />
      <Toggle
        label="Música ambiental"
        value={s.ambient}
        change={() => settings({ ambient: !s.ambient })}
      />
      <h3>Widgets de inicio</h3>
      {[...widgets, ...widgetTitles.filter((w) => !widgets.includes(w))].map((w, i) => (
        <div className="widget-config" key={w}>
          <Toggle
            label={w}
            value={widgets.includes(w)}
            change={() =>
              settings({
                widgets: widgets.includes(w) ? widgets.filter((t) => t !== w) : [...widgets, w],
              })
            }
          />
          {i < widgets.length && i > 0 && (
            <Button title={'Adelantar ' + w} onClick={() => move(w, -1)}>
              <ArrowLeft />
            </Button>
          )}
          {i < widgets.length - 1 && (
            <Button title={'Retrasar ' + w} onClick={() => move(w, 1)}>
              <ArrowRight />
            </Button>
          )}
        </div>
      ))}
    </>
  )
}
export function Widgets() {
  const { data: d, metrics: m, peers, lan } = hub()
  const [now, setNow] = useState(new Date())
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 15000)
    return () => clearInterval(t)
  }, [])
  const disk = m?.disks[0]
  const recent =
    d.feed
      .find((item) => item.text.startsWith('Logro desbloqueado'))
      ?.text.split(' · ')
      .slice(1)
      .join(' · ') ||
    Object.values(d.stats)
      .flatMap((v) => v.ach ?? [])
      .find((a) => a.done)?.name
  const items = {
    Reloj: [
      Clock3,
      now.toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' }),
      now.toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long' }),
      'personalize',
    ],
    'Últimos logros': [Trophy, 'Últimos logros', recent || 'Ver progreso', 'Logros'],
    Sistema: [
      Cpu,
      'Sistema',
      m
        ? 'CPU ' + Math.round(m.cpu) + '%   ·   RAM ' + Math.round((m.ram / m.total) * 100) + '%'
        : 'Ajustes de interfaz',
      'Ajustes',
    ],
    Amigos: [Users, 'Amigos', lan ? peers.length + ' en línea' : 'Abrir sala local', 'Chat LAN'],
    Almacenamiento: [
      HardDrive,
      'Almacenamiento',
      disk ? gb(disk.free) + ' libres' : 'Gestionar espacio',
      'Almacenamiento',
    ],
  } as const
  return (
    <div className="widgets">
      {d.settings.widgets.map((w) => {
        const [Icon, label, detail, page] = items[w]
        return (
          <button
            className="widget"
            key={w}
            onClick={() => (page === 'personalize' ? push({ type: 'personalize' }) : go(page))}
          >
            <Icon />
            <span>
              <b>{label}</b>
              <small>{detail}</small>
            </span>
          </button>
        )
      })}
      <Button
        title="Personalizar inicio"
        kind="widget-edit"
        onClick={() => push({ type: 'personalize' })}
      >
        <Settings2 />
      </Button>
    </div>
  )
}
let audio: AudioContext | undefined
function useAmbience(g: Game, running: boolean) {
  const music = stats(g).music
  const { ambient, mute, ui } = hub((s) => s.data.settings)
  useEffect(() => {
    if (!running || !ambient || mute || ui === 0) return
    if (music) {
      const track = new Audio(music.startsWith('https://') ? music : localSrc(music))
      track.loop = true
      track.volume = ui / 100
      const play = () => {
        void track.play().catch(() => {})
      }
      play()
      window.addEventListener('pointerdown', play)
      window.addEventListener('keydown', play)
      track.onerror = () => toast('Comprueba el archivo de música')
      return () => {
        window.removeEventListener('pointerdown', play)
        window.removeEventListener('keydown', play)
        track.onerror = null
        track.pause()
        track.removeAttribute('src')
      }
    }
    const ctx = (audio ??= new AudioContext()),
      time = ctx.currentTime
    const wake = () => {
      void ctx.resume()
    }
    window.addEventListener('pointerdown', wake)
    window.addEventListener('keydown', wake)
    if (ctx.state === 'suspended') wake()
    const root = [98, 110, 130.81, 146.83, 164.81][
      [...g.id].reduce((a, b) => a + b.charCodeAt(0), 0) % 5
    ]
    const master = ctx.createGain()
    master.gain.value = 0
    master.gain.linearRampToValueAtTime(ui * 0.00065, time + 1.7)
    master.connect(ctx.destination)
    const voices = [1, 1.5, 2.002, 2.378, 3].map((ratio, i) => {
      const voice = ctx.createOscillator(),
        filter = ctx.createGain(),
        lfo = ctx.createOscillator(),
        amount = ctx.createGain()
      voice.frequency.value = ratio * root
      filter.gain.value = 0.35
      amount.gain.value = 0.28
      lfo.frequency.value = 0.055 + i * 0.021
      lfo.connect(amount).connect(filter.gain)
      voice.connect(filter).connect(master)
      lfo.start()
      voice.start()
      return [voice, lfo]
    })
    return () => {
      const t = ctx.currentTime
      master.gain.cancelAndHoldAtTime(t)
      master.gain.linearRampToValueAtTime(0, t + 1.25)
      voices.flat().forEach((v) => v.stop(t + 1.3))
      window.removeEventListener('pointerdown', wake)
      window.removeEventListener('keydown', wake)
    }
  }, [ambient, running, g.id, mute, ui, music])
}
export function Preview({ game: g }: { game: Game }) {
  const active = systemModeStore((s) => s.mode === 'Console')
  const running = hub((s) => !s.idle && !s.modalStack.length) && active
  const s = hub((v) => v.data.settings)
  useAmbience(g, running)
  const [playing, show] = useState('')
  const url = stats(g).trailer
  useEffect(() => {
    if (!running || !s.previews || !url) return
    const timer = setTimeout(() => show(url), 2000)
    return () => {
      clearTimeout(timer)
      show('')
    }
  }, [running, url, s.previews, g.id])
  useEffect(() => {
    if (!running || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const backdrop = document.querySelector<HTMLElement>('.backdrop')!
    const drift = (x: number, y: number) => {
      backdrop.style.setProperty('--dx', x + 'px')
      backdrop.style.setProperty('--dy', y + 'px')
    }
    const pointer = (e: PointerEvent) =>
      drift((e.clientX / innerWidth - 0.5) * -23, (e.clientY / innerHeight - 0.5) * -15)
    const focus = (e: FocusEvent) => {
      if (e.target instanceof HTMLElement)
        drift((e.target.getBoundingClientRect().left / innerWidth - 0.5) * -18, 0)
    }
    window.addEventListener('pointermove', pointer)
    window.addEventListener('focusin', focus)
    return () => {
      window.removeEventListener('pointermove', pointer)
      window.removeEventListener('focusin', focus)
    }
  }, [running])
  return running && playing === url && url ? (
    <video
      className="trailer"
      autoPlay
      muted
      playsInline
      loop
      src={url.startsWith('https://') ? url : localSrc(url)}
      onError={() => {
        show('')
        toast('Comprueba la ruta y el formato del tráiler')
      }}
    />
  ) : null
}
export function GameTitle({ g }: { g: Game }) {
  const online = hub((s) => s.data.settings.onlineArt)
  const path =
    native && g.logo
      ? localSrc(g.logo)
      : online && g.steam
        ? 'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/' + g.steam + '/logo.png'
        : ''
  const [loaded, ready] = useState('')
  const reduce = useReducedMotion()
  return (
    <motion.h1
      initial={reduce ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, ease: 'easeOut' }}
      className={g.name.length > 19 ? 'long' : ''}
    >
      {path && (
        <img
          className="game-logo"
          style={{ display: loaded === path ? 'block' : 'none' }}
          alt={g.name}
          src={path}
          onLoad={() => ready(path)}
        />
      )}
      {(!path || loaded !== path) && g.name}
    </motion.h1>
  )
}
