import { useEffect, useState, type ReactNode } from 'react'
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Gamepad2,
  Keyboard as KeyIcon,
  Monitor,
  Play as PlayIcon,
  Plus,
  ShoppingBag,
  Star,
  Trophy,
} from 'lucide-react'
import { command, localSrc, native } from './platformBridge'
import {
  attempt,
  data,
  duration,
  Game,
  go,
  hub,
  installed,
  play,
  push,
  select,
  stats,
  update,
  toast,
} from './store'
export function Button({
  children,
  onClick,
  kind = '',
  title,
  first = false,
}: {
  children: ReactNode
  onClick: () => unknown
  kind?: string
  title?: string
  first?: boolean
}) {
  return (
    <button
      title={title}
      aria-label={title}
      data-first={first || undefined}
      className={kind}
      onClick={() => void attempt(onClick)}
    >
      {children}
    </button>
  )
}
export function Heading({
  title,
  children,
  back,
}: {
  title: string
  children?: ReactNode
  back?: string
}) {
  return (
    <div className="heading">
      <div className="row">
        {back && (
          <Button title="Atrás" onClick={() => go(back)}>
            <ArrowLeft />
          </Button>
        )}
        <h1>{title}</h1>
      </div>
      <div className="row">{children}</div>
    </div>
  )
}
export function Field({
  label,
  value,
  onChange,
  submit,
  multi = false,
  placeholder,
  max = 250,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  submit?: () => unknown
  multi?: boolean
  placeholder?: string
  max?: number
}) {
  const props = {
    value,
    placeholder,
    maxLength: max,
    'aria-label': label,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onChange(e.target.value),
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === 'Enter' && submit && !e.shiftKey) {
        e.preventDefault()
        void attempt(submit)
      }
    },
  }
  return (
    <div className="field">
      {multi ? <textarea {...props} /> : <input {...props} />}
      <button
        aria-label={'Teclado · ' + label}
        title="Teclado en pantalla"
        onClick={(e) =>
          push({ type: 'keyboard', target: e.currentTarget.previousElementSibling as HTMLInputElement })
        }
      >
        <KeyIcon />
      </button>
    </div>
  )
}
export function Range({
  label,
  value,
  onChange,
  min = 0,
  max = 100,
  step = 1,
  suffix = '%',
}: {
  label: string
  value: number
  onChange: (v: number) => void
  min?: number
  max?: number
  step?: number
  suffix?: string
}) {
  return (
    <label className="range">
      <span>
        {label}
        <b className="mono">
          {value}
          {suffix}
        </b>
      </span>
      <input
        aria-label={label}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  )
}
export function Choices<T extends string | number>({
  items,
  value,
  change,
  labels,
}: {
  items: readonly T[]
  value: T
  change: (v: T) => unknown
  labels?: string[]
}) {
  return (
    <div className="choices">
      {items.map((v, i) => (
        <button key={v} aria-pressed={value === v} onClick={() => void attempt(() => change(v))}>
          {labels?.[i] ?? v}
        </button>
      ))}
    </div>
  )
}
export function Toggle({
  label,
  value,
  change,
}: {
  label: string
  value: boolean
  change: () => unknown
}) {
  return (
    <button className="toggle" role="switch" aria-checked={value} onClick={() => void attempt(change)}>
      {label}
      <i />
    </button>
  )
}
export function GameArtwork({ game: g, hero = false }: { game: Game; hero?: boolean }) {
  const custom = hub((s) => s.data.stats[g.id])
  const online = hub((s) => s.data.settings.onlineArt)
  const path = hero ? custom?.hero || g.hero : custom?.cover || g.cover
  const src = path?.startsWith('https://') ? (online ? path : '') : path ? localSrc(path) : ''
  const urls = [
    src,
    ...(online && g.steam
      ? [
          'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/' +
            g.steam +
            '/' +
            (hero ? 'library_hero.jpg' : 'library_600x900.jpg'),
          'https://cdn.akamai.steamstatic.com/steam/apps/' +
            g.steam +
            '/' +
            (hero ? 'library_hero.jpg' : 'header.jpg'),
        ]
      : []),
  ].filter(Boolean)
  const key = urls.join('|')
  const [attempted, retry] = useState({ key, index: 0 })
  const index = attempted.key === key ? attempted.index : 0
  const [visible, show] = useState('')
  const url = urls[index]
  const angle = ([...g.id].reduce((sum, c) => sum + c.charCodeAt(0), 0) * 37) % 360
  return (
    <div className={'art ' + (hero ? 'hero-art' : '')} aria-hidden>
      {hero ? (
        <img className="empty-art" src="/eclipse.png" alt="" />
      ) : (
        <svg className="fallback" viewBox="0 0 200 300" preserveAspectRatio="xMidYMid slice">
          <defs>
            <linearGradient id={'grad' + g.id} x2="0.8" y2="1">
              <stop stopColor="#46316e" />
              <stop offset="1" stopColor="#0c0b13" />
            </linearGradient>
          </defs>
          <rect width="200" height="300" fill={'url(#grad' + g.id + ')'} />
          <g transform={'rotate(' + angle + ' 100 150)'}>
            {Array.from({ length: 26 }, (_, i) => (
              <ellipse
                key={i}
                cx="90"
                cy={100 + i * 5}
                rx="130"
                ry="73"
                fill="none"
                stroke="#b8a1fa"
                strokeOpacity=".36"
                transform={'rotate(' + i * 2 + ' 100 150)'}
              />
            ))}
          </g>
        </svg>
      )}
      {url && (
        <img
          key={url}
          referrerPolicy="no-referrer"
          className={'loaded ' + (visible === url ? 'show' : '')}
          src={url}
          alt=""
          onLoad={() => show(url)}
          onError={() => retry({ key, index: index + 1 })}
        />
      )}
    </div>
  )
}
export function Play({ g }: { g: Game }) {
  const running = hub((s) => s.activeGameProcess?.id === g.id)
  const canPlay = installed(g)
  return (
    <Button first kind="primary" onClick={() => play(g)}>
      {canPlay ? <PlayIcon fill="currentColor" /> : <ShoppingBag />}
      {running ? 'Continuar' : canPlay ? 'Jugar' : 'Ver en Steam'}
    </Button>
  )
}
export function Fav({ g, wish = false }: { g: Game; wish?: boolean }) {
  const field = wish ? 'wish' : 'fav'
  const active = stats(g)[field]
  const label = wish ? 'deseos' : 'favoritos'
  return (
    <Button
      title={(active ? 'Quitar de ' : 'Añadir a ') + label}
      onClick={() => {
        update(g, { [field]: !active })
        toast((active ? 'Quitado de ' : 'Añadido a ') + label)
      }}
    >
      <Star fill={active ? 'currentColor' : 'none'} />
      {wish && (active ? 'En tu lista' : 'Lista de deseos')}
    </Button>
  )
}
export function Tile({
  g,
  rail = false,
  chosen = false,
  selectOnly = false,
  onChoose,
}: {
  g: Game
  rail?: boolean
  chosen?: boolean
  selectOnly?: boolean
  onChoose?: () => void
}) {
  const choose = () => {
    select(g)
    onChoose?.()
  }
  return (
    <button
      data-game={g.id}
      className={'tile ' + (chosen ? 'chosen' : '')}
      onFocus={() => {
        if (rail) choose()
      }}
      onMouseEnter={() => {
        if (rail) choose()
      }}
      onClick={() => {
        choose()
        if (!selectOnly) push({ type: 'detail', game: g })
      }}
      onContextMenu={(e) => {
        e.preventDefault()
        push({ type: 'options', game: g })
      }}
    >
      <GameArtwork game={g} />
      <span className="tile-text">{g.name}</span>
      {stats(g).fav && (
        <i>
          <Star fill="white" />
        </i>
      )}
    </button>
  )
}
export function Progress({ g }: { g: Game }) {
  const st = stats(g),
    ach = st.ach ?? [],
    count = ach.filter((a) => a.done).length
  const percent = ach.length ? Math.round((count * 100) / ach.length) : st.progress
  return (
    <div className="progress">
      <span>
        <Trophy />
        {ach.length ? count + ' / ' + ach.length + ' logros' : 'Progreso'}
        <strong>{percent != null ? percent + '%' : 'Sin registrar'}</strong>
      </span>
      <div className="track">
        <i style={{ width: (percent || 0) + '%' }} />
      </div>
    </div>
  )
}
export function Feed() {
  const feed = hub((s) => s.data.feed)
  return feed.length ? (
    <div className="list">
      {feed.map((item, i) => (
        <div className="line" key={i}>
          <Clock />
          <span>{item.text}</span>
          <small>{new Date(item.time).toLocaleString('es')}</small>
        </div>
      ))}
    </div>
  ) : (
    <div className="box">
      <h3>Tu actividad</h3>
      <p>Las sesiones, capturas y logros que registres se guardarán en este dispositivo.</p>
      <Button onClick={() => go('Biblioteca')}>
        Ir a la biblioteca <ChevronRight />
      </Button>
    </div>
  )
}
export function DesktopInfo({ text }: { text: string }) {
  return (
    <div className="line">
      <Monitor />
      <span>{text} Disponible en la aplicación de Windows.</span>
    </div>
  )
}
export function Details({ g }: { g: Game }) {
  const s = stats(g)
  return (
    <>
      <div className="detail-hero">
        <GameArtwork game={g} hero />
        <h2>{g.name}</h2>
      </div>
      <div className="row">
        <Play g={g} />
        <Fav g={g} />
        <Button onClick={() => push({ type: 'options', game: g })}>
          Opciones <ChevronDown />
        </Button>
      </div>
      <div className="box">
        <Progress g={g} />
        <p>
          {duration(s.time ?? 0)} jugados ·{' '}
          {s.last
            ? 'Última sesión ' + new Date(s.last).toLocaleDateString('es')
            : 'Sin sesiones registradas'}
        </p>
      </div>
      <div className="row">
        <Button onClick={() => go('Logros', g)}>
          <Trophy />
          Ver logros
        </Button>
        <Button onClick={() => go('Controles', g)}>
          <Gamepad2 />
          Controles
        </Button>
      </div>
      {!installed(g) && (
        <Button
          onClick={() => {
            patchLibrary(g)
          }}
        >
          <Plus />
          Guardar en biblioteca
        </Button>
      )}
      {g.path && <small>{g.path}</small>}
    </>
  )
}
export function patchLibrary(g: Game) {
  if (native) {
    if (!data().queue.some((i) => i.id === g.id)) patch({ queue: [...data().queue, g] })
    toast('Añadido a la cola de instalación')
    go('Almacenamiento')
  } else {
    if (!installed(g)) patch({ games: [...data().games, g] })
    toast('Acceso de Steam guardado')
    go('Biblioteca', g)
  }
}
import { patch } from './store'
export function Notifications() {
  const first = hub((s) => s.toasts[0])
  useEffect(() => {
    if (first) {
      if (
        native &&
        hub.getState().activeGameProcess &&
        first.text.startsWith('Logro desbloqueado') &&
        !document.hasFocus()
      ) {
        void command('award_banner', { title: first.text.split(' · ').slice(1).join(' · ') }).catch(
          () => {},
        )
      }
      const timer = setTimeout(() => hub.setState((s) => ({ toasts: s.toasts.slice(1) })), 3500)
      return () => clearTimeout(timer)
    }
  }, [first])
  return first ? (
    <div
      className={'toast ' + (first.text.startsWith('Logro desbloqueado') ? 'award' : '')}
      role="status"
      key={first.id}
    >
      {first.text.startsWith('Logro desbloqueado') ? <Trophy /> : <Check />}
      {first.text}
    </div>
  ) : null
}
