import { GameMedia } from './Studio'
import { ProcessUsage, AudioOptions } from './Diagnostics'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  ArrowUpRight,
  ChevronUp,
  Delete,
  Gamepad2,
  Globe,
  LogOut,
  MessageCircle,
  Minus,
  Monitor,
  Moon,
  Plus,
  Power,
  RotateCcw,
  Settings2,
  Trash2,
  Trophy,
  X,
} from 'lucide-react'
import {
  Game,
  Layer,
  attempt,
  confirmAction,
  data,
  gb,
  go,
  hub,
  library,
  log,
  patch,
  pop,
  push,
  read,
  refreshGallery,
  scan,
  select,
  selected,
  stats,
  steamGame,
  toast,
  update,
  pages,
  installed,
  play,
  duration,
} from './store'
import { Button, Choices, Details, Fav, Feed, Field, Progress } from './components'
import { QuickControls } from './Extras'
import { command, fullScreen, localSrc, native } from './platformBridge'
import { back, focusables, power } from './useInputEngine'
function Add() {
  const [source, pick] = useState('Local'),
    [name, edit] = useState(''),
    [id, change] = useState('')
  const add = async () => {
    if (native) {
      const selectedGame = await command<Game | null>('open_file_dialog_exe', { source })
      if (!selectedGame) return
      await scan(false)
      go('Biblioteca', selectedGame)
      log('Juego añadido · ' + selectedGame.name)
    } else {
      if (!/^\d{1,10}$/.test(id) || !name.trim())
        return toast('Escribe un nombre y un ID numérico de Steam')
      const g = steamGame(id, name.trim(), 'Biblioteca')
      patch({ games: [...data().games.filter((o) => o.id !== g.id), g] })
      go('Biblioteca', g)
      log('Acceso guardado · ' + name)
    }
  }
  return native ? (
    <>
      <p>Elige el origen del juego y su ejecutable de Windows.</p>
      <Choices items={['Local', 'Riot', 'Emuladores', 'Epic']} value={source} change={pick} />
      <Button kind="primary" onClick={add}>
        <Plus />
        Elegir archivo .exe
      </Button>
      <Button
        onClick={async () => {
          await scan()
          pop()
        }}
      >
        Detectar Steam y Epic
      </Button>
    </>
  ) : (
    <>
      <p>
        Añade un acceso de Steam a este navegador. Para abrir archivos .exe usa la aplicación de Windows.
      </p>
      <Field label="Título" placeholder="Nombre del juego" value={name} onChange={edit} />
      <Field label="ID" placeholder="ID de Steam" value={id} onChange={change} submit={add} />
      <Button kind="primary" onClick={add}>
        Guardar acceso
      </Button>
    </>
  )
}
import { Personal } from './Personal'
import { MetricsPanel, Performance } from './Performance'
function Options({ game: g }: { game: Game }) {
  const [alias, edit] = useState(g.name)
  const art = async (which: 'cover' | 'hero') => {
    const path = await command<string | null>('choose_art')
    if (path) update(g, { [which]: path })
  }
  return (
    <>
      <h2>{g.name}</h2>
      <div className="row">
        <Field label="Título personalizado" value={alias} onChange={edit} />
        <Button
          onClick={() => {
            update(g, { alias: alias.trim() })
            toast('Título guardado')
          }}
        >
          Guardar
        </Button>
      </div>
      <div className="row">
        <Fav g={g} />
        {g.steam && <Fav wish g={g} />}
      </div>
      {native && (
        <div className="row">
          <Button onClick={() => art('cover')}>Cambiar portada</Button>
          <Button onClick={() => art('hero')}>Cambiar fondo</Button>
          <Button
            onClick={async () => {
              const trailer = await command<string | null>('choose_trailer')
              if (trailer) {
                update(g, { trailer })
                toast('Tráiler guardado')
              }
            }}
          >
            Elegir tráiler
          </Button>
          {stats(g).trailer && (
            <Button onClick={() => update(g, { trailer: '' })}>Quitar tráiler</Button>
          )}
        </div>
      )}
      {native && <GameMedia g={g} />}
      {(stats(g).cover || stats(g).hero) && (
        <Button onClick={() => update(g, { cover: '', hero: '' })}>Restaurar arte</Button>
      )}
      <Button onClick={() => go('Controles', g)}>
        <Gamepad2 />
        Perfil de mando
      </Button>
      <Button onClick={() => go('Logros', g)}>
        <Trophy />
        Logros y progreso
      </Button>
      {native && <Performance game={g} />}
      {(g.manual || (!native && installed(g))) && (
        <Button
          onClick={() =>
            confirmAction('¿Quitar este acceso de la biblioteca?', async () => {
              if (native) {
                await command('remove_shortcut', { id: g.id })
                await scan(false)
              } else patch({ games: data().games.filter((i) => i.id !== g.id) })
              go('Biblioteca')
            })
          }
        >
          Quitar de biblioteca
        </Button>
      )}
    </>
  )
}
function Search() {
  const [query, edit] = useState('')
  const { data: d, peers } = hub()
  const match = (name: string) =>
    name
      .toLocaleLowerCase()
      .normalize('NFD')
      .replace(/\p{Diacritic}/gu, '')
      .includes(
        query
          .toLocaleLowerCase()
          .normalize('NFD')
          .replace(/\p{Diacritic}/gu, ''),
      )
  const results = [
    ...library()
      .filter((g) => match(g.name))
      .map((g) => ({
        name: g.name,
        tag: installed(g) ? 'Biblioteca' : 'Catálogo',
        run: () => {
          select(g)
          push({ type: 'detail', game: g })
        },
      })),
    ...library().flatMap((g) =>
      (stats(g).ach ?? [])
        .filter((a) => match(a.name))
        .map((a) => ({ name: a.name, tag: 'Logro · ' + g.name, run: () => go('Logros', g) })),
    ),
    ...peers
      .filter((p) => match(p.name))
      .map((p) => ({ name: p.name, tag: 'Contacto', run: () => go('Chat LAN') })),
    ...[...pages, 'Volumen', 'Energía', 'Brillo', 'Protector OLED', 'Sonido', 'Pantalla completa']
      .filter(match)
      .map((name) => ({
        name,
        tag: pages.includes(name) ? 'Sección' : 'Ajustes',
        run: () => go(pages.includes(name) ? name : 'Ajustes'),
      })),
    ...d.bookmarks.filter(match).map((name) => ({
      name,
      tag: 'Marcador',
      run: () => {
        hub.setState({ url: name })
        go('Navegador')
      },
    })),
  ]
  return (
    <>
      <Field
        label="Buscar"
        placeholder="Juegos, logros, contactos y ajustes"
        value={query}
        onChange={edit}
        submit={() => results[0]?.run()}
      />
      <div className="list">
        {results.map((item, i) => (
          <Button kind="result" key={i} onClick={item.run}>
            {item.name}
            <small>{item.tag}</small>
          </Button>
        ))}
        {!results.length && <p>Sin resultados para «{query}».</p>}
      </div>
    </>
  )
}
function Keyboard({ target }: { target: HTMLInputElement | HTMLTextAreaElement }) {
  const [value, write] = useState(target.value),
    [caps, shift] = useState(false)
  const enter = () => {
    const proto =
      target instanceof HTMLInputElement ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype
    Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(target, value)
    target.dispatchEvent(new Event('input', { bubbles: true }))
    pop()
  }
  const action = (n: number) => {
    if (n === 2) write((v) => v.slice(0, -1))
    if (n === 3) write((v) => v + ' ')
    if (n === 6) shift((v) => !v)
    if (n === 7) enter()
  }
  useEffect(() => {
    const pad = (e: Event) => action((e as CustomEvent).detail)
    window.addEventListener('osk', pad)
    return () => window.removeEventListener('osk', pad)
  })
  return (
    <div className="keyboard">
      <div className="typed">{value}▏</div>
      {['1234567890', 'qwertyuiop', 'asdfghjklñ', 'zxcvbnm.:/', '-@_?&=%#+'].map((row) => (
        <div className="keys" key={row}>
          {[...row].map((c) => (
            <Button
              key={c}
              onClick={() =>
                write((v) =>
                  (v + (caps ? c.toUpperCase() : c)).slice(
                    0,
                    target.maxLength > 0 ? target.maxLength : 5000,
                  ),
                )
              }
            >
              {caps ? c.toUpperCase() : c}
            </Button>
          ))}
        </div>
      ))}
      <div className="keys">
        <Button onClick={() => action(6)}>
          <ChevronUp />
          Mayús
        </Button>
        <Button onClick={() => action(3)}>Espacio</Button>
        <Button title="Borrar" onClick={() => action(2)}>
          <Delete />
        </Button>
        <Button kind="primary" onClick={enter}>
          Listo
        </Button>
      </div>
    </div>
  )
}
function ActiveControls() {
  const active = hub((s) => s.activeGameProcess)
  if (!active) return null
  const g = library().find((i) => i.id === active.id)
  if (!g) return null
  return (
    <div className="box">
      <h3>
        {g.name} · {active.pending ? 'Iniciando' : duration(active.seconds)}
      </h3>
      <div className="row">
        <Button onClick={() => play(g)}>Volver al juego</Button>
        {active.pid ? (
          <Button
            kind="danger"
            onClick={() =>
              confirmAction('¿Cerrar ' + g.name + '? Se perderá el progreso sin guardar.', async () => {
                await command('kill_active_game', { id: g.id })
                toast('Cierre solicitado')
              })
            }
          >
            Cerrar juego
          </Button>
        ) : (
          <p>Cierre gestionado por Steam.</p>
        )}
      </div>
    </div>
  )
}
function Overlay() {
  const { activeGameProcess, metrics, fps, gameFps } = hub()
  const g = library().find((i) => i.id === activeGameProcess?.id) ?? selected()
  return (
    <>
      <h2>{g.name}</h2>
      <div className="line mono">
        {new Date().toLocaleTimeString('es')} ·{' '}
        {gameFps != null
          ? gameFps.fps + ' FPS · ' + gameFps.ms.toFixed(1) + ' ms · 1% low ' + gameFps.low
          : activeGameProcess
            ? 'Sin lectura del juego · revisa Diagnóstico'
            : fps + ' FPS de interfaz'}{' '}
        {metrics && ' · CPU ' + metrics.cpu.toFixed(0) + '% · RAM ' + gb(metrics.ram)}
      </div>
      <ProcessUsage />
      <MetricsPanel compact />
      <AudioOptions />
      <Progress g={g} />
      {stats(g).ach?.map((a, i) => (
        <div className="line" key={i}>
          <Trophy />
          {a.name} · {a.done ? 'Conseguido' : 'Pendiente'}
        </div>
      ))}
      <h3>Notas del juego</h3>
      <Field
        multi
        max={12000}
        label="Notas del juego"
        placeholder="Escribe una nota local…"
        value={stats(g).notes ?? ''}
        onChange={(notes) => update(g, { notes })}
      />
      <div className="row">
        <Button onClick={() => go('Chat LAN')}>
          <MessageCircle />
          Chat
        </Button>
        <Button onClick={() => go('Navegador')}>
          <Globe />
          Navegador
        </Button>
        <Button onClick={() => push({ type: 'quick' })}>
          <Settings2 />
          Acceso rápido
        </Button>
      </div>
      <ActiveControls />
    </>
  )
}
function PowerMenu() {
  return native ? (
    <>
      <Button onClick={() => power('desktop', '¿Volver al escritorio?')}>
        <Minus />
        Volver al escritorio
      </Button>
      <Button onClick={() => power('sleep', '¿Suspender el equipo?')}>
        <Moon />
        Suspender
      </Button>
      <Button onClick={() => power('restart', '¿Reiniciar el equipo ahora?')}>
        <RotateCcw />
        Reiniciar PC
      </Button>
      <Button onClick={() => power('shutdown', '¿Apagar el equipo ahora?')}>
        <Power />
        Apagar PC
      </Button>
      <Button onClick={() => power('exit', '¿Salir de OBSIDIAN OS?')}>
        <LogOut />
        Salir de OBSIDIAN OS
      </Button>
    </>
  ) : (
    <>
      <p>Modo navegador · los controles del equipo están disponibles en la aplicación de Windows.</p>
      <Button
        onClick={async () => {
          await fullScreen()
          pop()
        }}
      >
        <Monitor />
        Alternar pantalla completa
      </Button>
      <Button onClick={() => go('Inicio')}>Volver al inicio</Button>
    </>
  )
}
function Content({ layer: l }: { layer: Layer }) {
  const g = l.game ?? selected()
  switch (l.type) {
    case 'keyboard':
      return <Keyboard target={l.target!} />
    case 'personalize':
      return <Personal />
    case 'options':
      return <Options game={g} />
    case 'detail':
      return <Details g={g} />
    case 'add':
      return <Add />
    case 'search':
      return <Search />
    case 'activity':
      return (
        <>
          <Feed />
          <Button onClick={() => go('Almacenamiento')}>
            Cola de instalación <ArrowUpRight />
          </Button>
        </>
      )
    case 'overlay':
      return <Overlay />
    case 'quick':
      return (
        <>
          <ActiveControls />
          <QuickControls />
          <Button onClick={() => go('Ajustes')}>Todos los ajustes</Button>
          <Button onClick={() => push({ type: 'power' })}>
            <Power />
            Sistema
          </Button>
        </>
      )
    case 'power':
      return <PowerMenu />
    case 'confirm':
      return (
        <>
          <h2>{l.title}</h2>
          <div className="row">
            <Button first onClick={pop}>
              Cancelar
            </Button>
            <Button
              kind="primary"
              onClick={() => {
                pop()
                void attempt(l.action!)
              }}
            >
              Confirmar
            </Button>
          </div>
        </>
      )
    case 'clip': {
      const clip = l.clip!
      return (
        <>
          {clip.name.endsWith('.png') ? (
            <img className="viewer" src={localSrc(clip.path)} />
          ) : (
            <video className="viewer" src={localSrc(clip.path)} controls />
          )}
          <Button
            onClick={() =>
              confirmAction('¿Eliminar este archivo de la galería?', async () => {
                await command('delete_capture', { name: clip.name })
                pop()
                await refreshGallery()
                log('Archivo eliminado')
              })
            }
          >
            <Trash2 />
            Eliminar
          </Button>
        </>
      )
    }
  }
}
const titles = {
  personalize: 'Perfil y personalización',
  keyboard: 'Teclado',
  options: 'Opciones',
  detail: 'Ficha del juego',
  add: 'Añadir juego',
  search: 'Buscar',
  activity: 'Actividad',
  overlay: 'Superposición',
  quick: 'Acceso rápido',
  power: 'Sistema',
  confirm: 'Confirmar',
  clip: 'Galería',
}
export function LayerView({ layer, active }: { layer: Layer; active: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const request = requestAnimationFrame(() => {
      if (read().modalStack.at(-1)?.key !== layer.key) return
      const first =
        ref.current?.querySelector<HTMLElement>(
          layer.type === 'options'
            ? '.scroll button[aria-label*=favoritos]'
            : '.scroll [data-first],.scroll input,.scroll button,.scroll textarea',
        ) ?? focusables()[0]
      first?.focus({ preventScroll: true })
    })
    return () => cancelAnimationFrame(request)
  }, [layer.key])
  return (
    <div
      ref={ref}
      className={'veil ' + layer.type}
      inert={!active}
      role="dialog"
      aria-modal
      aria-label={titles[layer.type]}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) back()
      }}
    >
      <div className="modal glass">
        <div className="between">
          <h3>{titles[layer.type]}</h3>
          <Button title="Cerrar" kind="circle small" onClick={back}>
            <X />
          </Button>
        </div>
        <div className="scroll">
          <Content layer={layer} />
        </div>
      </div>
    </div>
  )
}
