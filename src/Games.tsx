import { ControllerSlots } from './Windows'
import { VirtualProfile } from './Diagnostics'
import { useState, useEffect, useRef } from 'react'
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Ellipsis,
  FolderPlus,
  Gamepad2,
  HardDrive,
  ListPlus,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Trophy,
} from 'lucide-react'
import {
  Button,
  Choices,
  DesktopInfo,
  Fav,
  Field,
  GameArtwork,
  Heading,
  Play as PlayButton,
  Progress,
  Range,
  Tile,
  Feed,
} from './components'
import {
  defaultProfile,
  duration,
  Game,
  gb,
  go,
  hub,
  installed,
  library,
  log,
  patch,
  push,
  scan,
  select,
  selected,
  set,
  stats,
  update,
  toast,
  inputStore,
  Profile,
  confirmAction,
} from './store'
import { command, external, native } from './platformBridge'
import { GameTitle, Widgets, Preview } from './Personal'
function Crossfade({ game }: { game: Game }) {
  const last = useRef(game)
  const [previous, remember] = useState<Game>()
  useEffect(() => {
    if (last.current.id === game.id) return
    remember(last.current)
    last.current = game
    const timer = setTimeout(() => remember(undefined), 650)
    return () => clearTimeout(timer)
  }, [game.id])
  return (
    <div className="backdrop">
      {previous && previous.id !== game.id && <GameArtwork key={previous.id} game={previous} hero />}
      <GameArtwork key={game.id} game={game} hero />
      <Preview game={game} />
    </div>
  )
}
export function Home() {
  const d = hub((s) => s.data),
    g = selected(),
    s = stats(g)
  const games = library().sort(
    (a, b) => Number(installed(b)) - Number(installed(a)) || (stats(b).last ?? 0) - (stats(a).last ?? 0),
  )
  const shift = (by: number) =>
    document.querySelector('.rail')?.scrollBy({ left: by * innerWidth * 0.69, behavior: 'smooth' })
  useEffect(() => {
    document.querySelector('.rail .chosen')?.scrollIntoView({ inline: 'nearest', block: 'nearest' })
  }, [])
  return (
    <div className="home">
      <Crossfade game={g} />
      <section className="hero">
        <div className="description">
          <div className="eyebrow">
            <span className="source">
              <Gamepad2 />
              {g.source}
            </span>
            <i />
            {installed(g) ? (native ? 'Instalado' : 'En tu biblioteca') : (g.genre ?? 'Catálogo')}
          </div>
          <GameTitle key={g.id} g={g} />
          <div className="row">
            <PlayButton g={g} />
            <Button onClick={() => push({ type: 'detail', game: g })}>Ver detalles</Button>
            <Button
              title="Opciones del juego"
              kind="circle"
              onClick={() => push({ type: 'options', game: g })}
            >
              <Ellipsis />
            </Button>
          </div>
        </div>
        <button className="summary glass" onClick={() => go('Logros', g)}>
          <Progress g={g} />
          <span className="session">
            <Clock3 />
            {s.session ? 'Última sesión' : 'Tiempo jugado'}
            <b>{duration(s.session ?? s.time ?? 0)}</b>
          </span>
        </button>
      </section>
      <section className="shelf">
        <div className="between">
          <h2>{d.games.length ? 'Tus juegos' : 'Explorar juegos'}</h2>
          <div className="row">
            <Button kind="bare" onClick={() => go('Biblioteca')}>
              Biblioteca <ArrowUpRight />
            </Button>
            <Button title="Anteriores" kind="circle small" onClick={() => shift(-1)}>
              <ChevronLeft />
            </Button>
            <Button title="Siguientes" kind="circle small" onClick={() => shift(1)}>
              <ChevronRight />
            </Button>
          </div>
        </div>
        <div
          className="rail"
          onWheel={(e) => {
            if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
              e.currentTarget.scrollLeft += e.deltaY
            }
          }}
        >
          {games.map((game) => (
            <Tile rail g={game} key={game.id} chosen={g.id === game.id} />
          ))}
          <Button kind="addtile" onClick={() => push({ type: 'add' })}>
            <Plus />
            Añadir
          </Button>
        </div>
      </section>
      <Widgets />
      <section className="recent">
        <h2>Actividad reciente</h2>
        <Feed />
      </section>
    </div>
  )
}
export function Library() {
  const { filter, data: d } = hub()
  const [q, query] = useState('')
  const games = library().filter(
    (g) =>
      g.name.toLowerCase().includes(q.toLowerCase()) &&
      (filter === 'Todos' ||
        (filter === 'Instalados'
          ? installed(g)
          : filter === 'Favoritos'
            ? stats(g).fav
            : g.source === filter)),
  )
  return (
    <>
      <Heading title="Biblioteca">
        <Button onClick={() => go('Almacenamiento')}>
          <HardDrive />
          Almacenamiento
        </Button>
        {native && (
          <Button title="Volver a escanear" onClick={() => scan()}>
            <RefreshCw />
          </Button>
        )}
        <Button kind="primary" onClick={() => push({ type: 'add' })}>
          <FolderPlus />
          Añadir juego
        </Button>
      </Heading>
      <div className="between">
        <Choices
          items={[
            'Todos',
            native ? 'Instalados' : 'Guardados',
            'Favoritos',
            'Steam',
            'Epic',
            'Riot',
            'Xbox',
            'Ubisoft',
            'EA',
            'Battle.net',
            'Emuladores',
            'Local',
          ]}
          value={!native && filter === 'Instalados' ? 'Guardados' : filter}
          change={(filter) => set({ filter: filter === 'Guardados' ? 'Instalados' : filter })}
        />
        <Field label="Filtrar juegos" value={q} onChange={query} placeholder="Filtrar juegos" />
      </div>
      <p>
        {games.length} títulos · {d.games.length} {native ? 'instalados' : 'guardados'} · Incluye el
        catálogo local
      </p>
      <div className="gridcards">
        {games.map((g) => (
          <div key={g.id}>
            <Tile g={g} />
            <small>
              {g.source} · {installed(g) ? (native ? 'Instalado' : 'Guardado') : 'Catálogo'}
            </small>
          </div>
        ))}
      </div>
      {!games.length && (
        <div className="box">
          <h3>Sin coincidencias</h3>
          <Button
            onClick={() => {
              query('')
              set({ filter: 'Todos' })
            }}
          >
            Mostrar todos
          </Button>
        </div>
      )}
    </>
  )
}
export function Storage() {
  const { metrics, data: d } = hub()
  return (
    <>
      <Heading title="Almacenamiento" back="Biblioteca">
        {native && (
          <Button onClick={() => scan()}>
            <RefreshCw />
            Actualizar
          </Button>
        )}
      </Heading>
      <div className="columns">
        {metrics?.disks.map((disk) => (
          <article className="box" key={disk.name}>
            <h3>
              <HardDrive />
              {disk.name}
            </h3>
            <div className="track">
              <i style={{ width: (disk.used / disk.total) * 100 + '%' }} />
            </div>
            <p>
              {gb(disk.free)} libres de {gb(disk.total)}
            </p>
          </article>
        ))}
        {!native && <BrowserStorage />}
      </div>
      <h2>Cola de instalación</h2>
      <p>Steam gestiona la descarga. La lista local se actualiza al detectar el juego instalado.</p>
      {d.queue.map((g) => (
        <div className="line" key={g.id}>
          <span>{g.name}</span>
          <Button
            onClick={() =>
              native
                ? command('install_steam', { steam: Number(g.steam) })
                : external('https://store.steampowered.com/app/' + g.steam + '/')
            }
          >
            {native ? 'Instalar en Steam' : 'Abrir en Steam'}
          </Button>
          <Button
            title="Quitar de la cola"
            onClick={() => patch({ queue: d.queue.filter((q) => q.id !== g.id) })}
          >
            <Trash2 />
          </Button>
        </div>
      ))}
      <Button onClick={() => go('Tienda')}>
        <ListPlus />
        Explorar catálogo
      </Button>
    </>
  )
}
function BrowserStorage() {
  const [size, change] = useState<StorageEstimate>()
  useEffect(() => {
    void navigator.storage?.estimate().then(change)
  }, [])
  return (
    <article className="box">
      <h3>Datos del navegador</h3>
      <p>
        {size
          ? ((size.usage ?? 0) / 1024).toFixed(1) + ' KB utilizados en este sitio'
          : 'Biblioteca guardada en este navegador'}
      </p>
      <DesktopInfo text="Consulta tus discos físicos." />
    </article>
  )
}
export function Shop() {
  const { catalogue, queue } = hub((s) => s.data)
  const [filter, change] = useState('Todos'),
    [price, setPrice] = useState('Todo precio'),
    [loading, busy] = useState(false)
  const items = [
    ...catalogue,
    ...library().filter((g) => g.steam && !catalogue.some((c) => c.id === g.id)),
  ]
  let results = items.filter(
    (g) =>
      (filter === 'Todos' || (filter === 'Deseos' ? stats(g).wish : g.genre === filter)) &&
      (price === 'Todo precio' || (price === 'Gratis' ? g.price === 0 : (g.discount ?? 0) > 0)),
  )
  if (price === 'Menor precio')
    results = [...items]
      .filter(
        (g) =>
          g.price != null &&
          (filter === 'Todos' || (filter === 'Deseos' ? stats(g).wish : g.genre === filter)),
      )
      .sort((a, b) => a.price! - b.price!)
  const refresh = async () => {
    busy(true)
    try {
      const list = await command<Game[]>('catalog_feed')
      patch({ catalogue: list.map((g) => ({ ...g, id: 'steam-' + g.steam, source: 'Steam' })) })
      change('Ofertas')
      setPrice('Todo precio')
      log('Catálogo actualizado')
    } finally {
      busy(false)
    }
  }
  return (
    <>
      <Heading title="Tienda">
        <Button onClick={() => go('Almacenamiento')}>
          <ListPlus />
          Cola · {queue.length}
        </Button>
        {native ? (
          <Button onClick={refresh}>
            <RefreshCw />
            {loading ? 'Consultando Steam' : 'Actualizar ofertas y estrenos'}
          </Button>
        ) : (
          <Button onClick={() => external('https://store.steampowered.com/search/?specials=1')}>
            Ofertas en Steam
            <ArrowUpRight />
          </Button>
        )}
      </Heading>
      <Choices
        items={[
          'Todos',
          'Deseos',
          ...new Set(items.map((g) => g.genre).filter((s): s is string => !!s)),
        ]}
        value={filter}
        change={change}
      />
      <Choices
        items={['Todo precio', 'Gratis', 'En oferta', 'Menor precio']}
        value={price}
        change={setPrice}
      />
      <div className="gridcards">
        {results.map((g, i) => (
          <article key={g.id + i}>
            <Tile g={g} />
            <small>
              {g.genre} ·{' '}
              {g.price === 0
                ? 'Gratis'
                : g.price != null && g.currency
                  ? new Intl.NumberFormat('es', { style: 'currency', currency: g.currency }).format(
                      g.price / 100,
                    )
                  : 'Precio en Steam'}{' '}
              {g.discount ? ' −' + g.discount + '%' : ''}
            </small>
            <div className="row">
              <Fav g={g} wish />
              <Button
                title="Añadir a la cola"
                onClick={() => {
                  if (installed(g)) return toast('Ya está en tu biblioteca')
                  if (!queue.some((q) => q.id === g.id)) patch({ queue: [...queue, g] })
                  toast('En la cola de instalación')
                }}
              >
                <Plus />
              </Button>
            </div>
          </article>
        ))}
      </div>
      {!results.length && (
        <article className="box">
          <h3>Sin títulos con estos filtros</h3>
          <Button
            onClick={() => {
              change('Todos')
              setPrice('Todo precio')
            }}
          >
            Ver todo
          </Button>
        </article>
      )}
    </>
  )
}
export function GamePicker() {
  const g = selected()
  return (
    <div className="picker">
      {library().map((item) => (
        <button key={item.id} aria-pressed={item.id === g.id} onClick={() => select(item)}>
          {item.name}
        </button>
      ))}
    </div>
  )
}
import { ImportAwards, unlocked } from './AchievementSync'
export function Achievements() {
  const g = selected(),
    s = stats(g),
    list = s.ach ?? []
  const [name, rename] = useState('')
  function add() {
    if (!name.trim()) return toast('Escribe el nombre del logro')
    update(g, { ach: [...list, { name: name.trim(), done: false }] })
    rename('')
  }
  return (
    <>
      <Heading title="Logros">
        <Button onClick={() => push({ type: 'search' })}>
          <Search />
          Buscar
        </Button>
      </Heading>
      <GamePicker />
      <div className="columns">
        <div className="box">
          <div className="detail-hero">
            <GameArtwork hero game={g} />
            <h2>{g.name}</h2>
          </div>
          <Progress g={g} />
          <p>
            Tiempo total · {duration(s.time ?? 0)}
            <br />
            Última sesión ·{' '}
            {s.last
              ? new Date(s.last).toLocaleString('es') + ' · ' + duration(s.session ?? 0)
              : 'Sin registrar'}
          </p>
          {s.sessions?.length ? (
            <details className="session-list">
              <summary>Historial de sesiones · {s.sessions.length}</summary>
              {[...s.sessions].reverse().map((item, index) => (
                <div className="line" key={index}>
                  <span>
                    {new Date(item.started).toLocaleString('es')} –{' '}
                    {new Date(item.last).toLocaleTimeString('es')}
                    {item.recovered ? ' · Recuperada' : ''}
                  </span>
                  <b>{duration(item.session)}</b>
                </div>
              ))}
            </details>
          ) : null}
          {!list.length && (
            <Range
              value={s.progress ?? 0}
              onChange={(progress) => update(g, { progress })}
              label="Progreso manual"
            />
          )}
          {g.steam && (
            <Button
              onClick={() =>
                external('https://steamcommunity.com/my/stats/' + g.steam + '/achievements/')
              }
            >
              Consultar en Steam <ArrowUpRight />
            </Button>
          )}
        </div>
        <div className="box">
          <h2>Registro local</h2>
          <ImportAwards game={g} />
          <p>
            {list.length
              ? 'El porcentaje refleja los logros marcados.'
              : 'Añade tus logros y márcalos al desbloquearlos.'}
          </p>
          <div className="row">
            <Field
              label="Logro"
              value={name}
              onChange={rename}
              placeholder="Nombre del logro"
              submit={add}
            />
            <Button onClick={add} title="Añadir logro">
              <Plus />
            </Button>
          </div>
          {list.map((a, i) => (
            <div className="line" key={i}>
              <button
                className="flexible"
                aria-pressed={a.done}
                onClick={() => {
                  update(g, { ach: list.map((l, j) => (j === i ? { ...l, done: !a.done } : l)) })
                  if (!a.done) unlocked(a.name)
                }}
              >
                <Trophy />
                {a.name} · {a.done ? 'Conseguido' : 'Bloqueado'}
              </button>
              <Button
                title="Quitar logro"
                onClick={() =>
                  confirmAction('¿Quitar ' + a.name + '?', () =>
                    update(g, { ach: list.filter((_, j) => j !== i) }),
                  )
                }
              >
                <Trash2 />
              </Button>
            </div>
          ))}
        </div>
      </div>
    </>
  )
}
function PadDiagram({ profile, names, dual }: { profile: Profile; names: string[]; dual: boolean }) {
  const left = dual ? [153, 153] : [100, 94]
  const cross = dual ? [100, 94] : [153, 153]
  const sticks = [left, [267, 153]]
  const buttons = [
    [321, 130],
    [355, 96],
    [287, 96],
    [321, 62],
    [97, 28],
    [323, 28],
  ]
  return (
    <svg className="diagram" viewBox="0 0 420 250" role="img" aria-label={dual ? 'DualSense' : 'Xbox'}>
      <path
        d="M60 64 Q72 10 120 21 L145 51 H275 L300 21 Q348 10 360 64"
        fill="#393944"
        stroke="#868690"
        strokeWidth="2"
      />
      <path
        d="M55 65 Q75 33 112 41 Q210 59 308 41 Q345 33 365 65 Q398 117 400 201 Q397 245 359 221 L303 177 Q210 193 117 177 L61 221 Q23 245 20 201 Q22 117 55 65Z"
        fill={dual ? '#c9cad5' : '#252530'}
        stroke="#707080"
        strokeWidth="2"
      />
      {dual ? (
        <path d="M137 57 H283 L268 111 H152Z" fill="#444451" stroke="#dedee7" />
      ) : (
        <circle cx="210" cy="78" r="16" fill="#121217" stroke="#888898" />
      )}
      <path
        d="M-9 -28 H9 V-9 H28 V9 H9 V28 H-9 V9 H-28 V-9 H-9Z"
        fill="#101014"
        stroke="#68687a"
        strokeWidth="2"
        transform={'translate(' + cross.join(' ') + ')'}
      />
      {sticks.map(([x, y]) => (
        <g key={x}>
          <circle cx={x} cy={y} r="28" fill="#121218" stroke="#555567" strokeWidth="3" />
          <circle cx={x} cy={y} r="19" fill="#353540" stroke="#74747f" strokeWidth="2" />
        </g>
      ))}
      {buttons.map(([x, y], i) => (
        <g key={i}>
          <rect
            x={x - (i < 4 ? 15 : 28)}
            y={y - 15}
            height="30"
            width={i < 4 ? 30 : 56}
            rx="14"
            fill="#13131a"
            stroke={profile.keys[i] === i ? '#77778a' : 'var(--focus)'}
          />
          <text x={x} y={y + 5} textAnchor="middle" fill="white" fontWeight="600" fontSize="14">
            {names[profile.keys[i]]}
          </text>
        </g>
      ))}
    </svg>
  )
}
export function Mapper() {
  const g = selected(),
    ps = inputStore((s) => s.device === 'playstation')
  const player = hub((s) => s.data.player)
  const profileId = player === 'default' ? g.id : player + '-' + g.id
  const [p, change] = useState<Profile>(defaultProfile),
    [style, choose] = useState(ps ? 'DualSense' : 'Xbox')
  const names =
    style === 'Xbox'
      ? ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menú']
      : ['✕', '○', '□', '△', 'L1', 'R1', 'L2', 'R2', 'Share', 'Options']
  const load = async () =>
    change(
      (native
        ? await command<Profile | null>('load_controller_profile', { id: profileId })
        : stats(g).profile) ?? defaultProfile,
    )
  useEffect(() => {
    change(stats(g).profile ?? defaultProfile)
  }, [g.id])
  const save = async () => {
    if (native) await command('save_controller_profile', { id: profileId, value: p })
    update(g, { profile: p })
    log('Perfil guardado · ' + g.name)
  }
  const swap = (i: number) => {
    const keys = [...p.keys],
      next = (keys[i] + 1) % 10,
      j = keys.indexOf(next)
    ;[keys[i], keys[j]] = [keys[j], keys[i]]
    change({ ...p, keys })
  }
  return (
    <>
      <Heading title="Controles" back="Centro">
        <Button onClick={load}>Cargar</Button>
        <Button onClick={() => change(defaultProfile)}>Restablecer</Button>
        <Button kind="primary" onClick={save}>
          Guardar perfil
        </Button>
      </Heading>
      <GamePicker />
      <ControllerSlots />
      <div className="columns">
        <article className="box">
          <Choices items={['Xbox', 'DualSense']} value={style} change={choose} />
          <PadDiagram profile={p} names={names} dual={style === 'DualSense'} />
          <p>
            Perfil de navegación de OBSIDIAN para {g.name}. Elige una acción para intercambiar su botón
            físico.
          </p>
          <div className="choices">
            {[
              'Aceptar',
              'Volver',
              'Borrar',
              'Buscar',
              'Anterior',
              'Siguiente',
              'Subir',
              'Bajar',
              'Opciones',
              'Menú',
            ].map((a, i) => (
              <Button key={a} onClick={() => swap(i)}>
                {a} · {names[p.keys[i]]}
              </Button>
            ))}
          </div>
        </article>
        <article className="box">
          <h2>Joysticks</h2>
          <Range
            label="Zona muerta izquierda"
            max={85}
            value={Math.round(p.dead * 100)}
            onChange={(v) => change({ ...p, dead: v / 100 })}
          />
          <Range
            label="Zona muerta derecha"
            max={85}
            value={Math.round(p.right * 100)}
            onChange={(v) => change({ ...p, right: v / 100 })}
          />
          <Range
            label="Sensibilidad"
            min={25}
            max={200}
            value={Math.round(p.sensitivity * 100)}
            onChange={(v) => change({ ...p, sensitivity: v / 100 })}
          />
          <Range
            label="Curva"
            value={p.curve}
            min={0.5}
            max={3}
            step={0.1}
            onChange={(curve) => change({ ...p, curve })}
            suffix="×"
          />
          <svg className="graph" viewBox="0 0 220 80">
            <path d="M0 79 H220 M0 0 V80" stroke="#555" />
            <polyline
              fill="none"
              stroke="var(--focus)"
              strokeWidth={2}
              points={Array.from({ length: 101 }, (_, i) =>
                [
                  i * 2.2,
                  78 -
                    74 *
                      Math.min(
                        1,
                        Math.pow(Math.max(0, (i / 100 - p.dead) / (1 - p.dead)), p.curve) *
                          p.sensitivity,
                      ),
                ].join(','),
              ).join(' ')}
            />
          </svg>
          <VirtualProfile profile={p} id={g.id} />
        </article>
      </div>
    </>
  )
}
