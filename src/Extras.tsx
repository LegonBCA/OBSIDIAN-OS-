import { ThemeStudio, ThemePreview } from './Studio'
import { AudioOptions, Diagnostics, Backup, Updates, ProcessUsage } from './Diagnostics'
import { useEffect, useRef, useState } from 'react'
import {
  ArrowUpRight,
  Bookmark,
  Camera,
  Circle,
  Clapperboard,
  Clock,
  Folder,
  Gamepad2,
  Globe,
  Headphones,
  Keyboard,
  MessageCircle,
  Mic,
  MicOff,
  Monitor,
  MousePointer2,
  Play,
  Power,
  Radio,
  Settings2,
  Users,
  Video,
  Volume2,
  VolumeX,
  Wifi,
} from 'lucide-react'
import { Button, Choices, DesktopInfo, Field, Heading, Range, Toggle } from './components'
import {
  capture,
  data,
  duration,
  gb,
  go,
  hub,
  inputStore,
  log,
  patch,
  push,
  refreshGallery,
  refreshTools,
  set,
  settings,
  toast,
  attempt,
} from './store'
import { command, external, fullScreen, localSrc, native } from './platformBridge'
import { connect, message, mic } from './lan'
import { Outputs, WindowsSettings } from './Windows'
export const centers = [
  ['Controles', Gamepad2],
  ['Capturas', Clapperboard],
  ['Chat LAN', MessageCircle],
  ['Remote Play', Radio],
  ['Together', Users],
  ['Navegador', Globe],
  ['Almacenamiento', Folder],
  ['Actividad', Clock],
  ['Ajustes', Settings2],
] as const
export function Center() {
  return (
    <>
      <Heading title="Centro">
        <Button onClick={() => push({ type: 'power' })}>
          <Power />
          Sistema
        </Button>
      </Heading>
      <div className="centers">
        {centers.map(([title, Icon]) => (
          <Button key={title} onClick={() => go(title)}>
            <Icon />
            {title}
          </Button>
        ))}
      </div>
    </>
  )
}
export function QuickControls() {
  const {
    master,
    gallery,
    data: { settings: s },
  } = hub()
  const timer = useRef<number>(undefined)
  return (
    <>
      {native && <Outputs />}
      {master != null ? (
        <Range
          label="Volumen maestro"
          value={master}
          onChange={(value) => {
            set({ master: value })
            clearTimeout(timer.current)
            timer.current = window.setTimeout(
              () =>
                void attempt(async () =>
                  set({ master: await command('get_set_audio_volume', { value }) }),
                ),
              100,
            )
          }}
        />
      ) : native ? (
        <Button
          onClick={() => command<number>('get_set_audio_volume').then((master) => set({ master }))}
        >
          <Volume2 />
          Conectar audio de Windows
        </Button>
      ) : null}
      <Range label="Sonido de interfaz" value={s.ui} onChange={(ui) => settings({ ui })} />
      <Toggle
        label="Música ambiental"
        value={s.ambient}
        change={() => settings({ ambient: !s.ambient })}
      />
      <Toggle label="Silenciar interfaz" value={s.mute} change={() => settings({ mute: !s.mute })} />
      <Range
        label="Brillo de OBSIDIAN"
        min={30}
        value={s.light}
        onChange={(light) => settings({ light })}
      />
      <Toggle label="Filtro nocturno" value={s.night} change={() => settings({ night: !s.night })} />
      <Toggle label="Mostrar telemetría" value={s.hud} change={() => settings({ hud: !s.hud })} />
      {native && (
        <>
          <h3>Perfil de energía</h3>
          <div className="choices">
            {['Equilibrado', 'Alto rendimiento', 'Ahorro'].map((plan) => (
              <Button
                key={plan}
                onClick={async () => {
                  await command('set_power_plan', { plan })
                  log('Energía · ' + plan)
                }}
              >
                {plan}
              </Button>
            ))}
          </div>
          <ProcessUsage />
          <AudioOptions />
          <div className="row">
            <Button onClick={() => capture()}>
              <Camera />
              Captura
            </Button>
            <Button onClick={() => capture(true)}>
              <Video />
              {gallery?.recording ? 'Detener' : 'Grabar'}
            </Button>
          </div>
        </>
      )}
    </>
  )
}
import { MetricsPanel } from './Performance'
import { SteamPreferences } from './AchievementSync'
export function Settings() {
  const [section, choose] = useState('General')
  const {
    metrics,
    data: { settings: s },
  } = hub()
  return (
    <>
      <Heading title="Ajustes" back="Centro">
        <Button onClick={fullScreen}>
          <Monitor />
          Pantalla completa
        </Button>
      </Heading>
      <div className="settingsTabs">
        <Choices
          items={
            native
              ? ['General', 'Temas', 'Diagnóstico', 'Respaldo y actualizaciones']
              : ['General', 'Temas', 'Respaldo']
          }
          value={section}
          change={choose}
        />
      </div>
      <div className="columns">
        {section === 'Temas' ? (
          <>
            <ThemeStudio />
            <ThemePreview />
          </>
        ) : section === 'Diagnóstico' ? (
          <>
            <Diagnostics />
            <MetricsPanel />
          </>
        ) : section === 'Respaldo y actualizaciones' || section === 'Respaldo' ? (
          <>
            <Backup />
            {native && <Updates />}
          </>
        ) : (
          <>
            <article className="box">
              <h2>Imagen y sonido</h2>
              <QuickControls />
            </article>
            <article className="box">
              <h2>Preferencias</h2>
              <Button onClick={() => push({ type: 'personalize' })}>Perfiles, temas y widgets</Button>
              {native && <WindowsSettings />}
              <p>Nombre para las salas</p>
              <Field label="Jugador" value={s.name} onChange={(name) => settings({ name })} max={28} />
              <p>Protector OLED · minutos sin actividad</p>
              <Choices
                items={[0, 1, 3, 5, 10, 20, 30]}
                labels={['Desactivado', '1', '3', '5', '10', '20', '30']}
                value={s.idle}
                change={(idle) => settings({ idle })}
              />
              <Toggle
                label="Portadas en línea de Steam y Riot"
                value={s.onlineArt}
                change={() => settings({ onlineArt: !s.onlineArt })}
              />
              <h3>
                <Keyboard />
                Atajos
              </h3>
              <p>
                Ctrl + K · Buscar
                <br />
                Ctrl + Q / Ctrl + Alt + Espacio · Acceso rápido
                <br />
                Shift + Tab / Ctrl + Alt + O · Superposición
                <br />
                Vista + Menú o Share + Options · Acceso en partida
                <br />
                Alt + Enter · Pantalla completa
              </p>
              {metrics ? (
                <p>
                  {metrics.host} · {duration(metrics.uptime)} encendido
                  <br />
                  CPU {metrics.cpu.toFixed(0)}% · RAM {gb(metrics.ram)} / {gb(metrics.total)}
                </p>
              ) : (
                <p>Modo navegador · datos en este dispositivo</p>
              )}
            </article>

            {native && <SteamPreferences />}
          </>
        )}
      </div>
    </>
  )
}
export function Gallery() {
  const {
    gallery,
    data: { settings: s },
  } = hub()
  useEffect(() => {
    if (native) void attempt(refreshGallery)
  }, [])
  return (
    <>
      <Heading title="Capturas" back="Centro">
        {native && (
          <>
            <Button onClick={() => capture()}>
              <Camera />
              Capturar
            </Button>
            <Button kind="primary" onClick={() => capture(true)}>
              <Video />
              {gallery?.recording ? 'Guardar clip' : 'Grabar'}
            </Button>
          </>
        )}
      </Heading>
      <div className="columns">
        <article className="box">
          <h2>Grabación del escritorio</h2>
          <p>30 FPS · Búfer circular o sesión completa</p>
          <AudioOptions />
          <Range
            value={s.limit}
            min={1}
            max={100}
            onChange={(limit) => settings({ limit })}
            label="Límite de la galería"
            suffix=" GB"
          />
        </article>
        <article className="box">
          {native ? (
            <>
              <h3>
                <Circle />
                FFmpeg · {gallery?.ffmpeg ? 'Disponible' : 'No detectado'}
              </h3>
              {!gallery?.ffmpeg && (
                <>
                  <p>
                    Coloca ffmpeg.exe en <code>resources/bin</code> y reinicia OBSIDIAN.
                  </p>
                  <Button onClick={() => external('https://ffmpeg.org/download.html')}>
                    Descargar FFmpeg <ArrowUpRight />
                  </Button>
                </>
              )}
              <p>{gallery?.folder}</p>
              <Button
                onClick={async () => {
                  await command('choose_folder')
                  await refreshGallery()
                }}
              >
                <Folder />
                Cambiar carpeta
              </Button>
            </>
          ) : (
            <DesktopInfo text="Grabación y galería de archivos locales." />
          )}
        </article>
      </div>
      {native && (
        <>
          <h2>Galería · {gb(gallery?.items.reduce((sum, i) => sum + i.bytes, 0) ?? 0)}</h2>
          {!gallery?.items.length && <p>Haz una captura o guarda un clip para verlo aquí.</p>}
          <div className="gridcards">
            {gallery?.items.map((clip) => (
              <button key={clip.path} className="clip" onClick={() => push({ type: 'clip', clip })}>
                {clip.name.endsWith('.png') ? <img src={localSrc(clip.path)} /> : <Play />}
                {clip.name}
              </button>
            ))}
          </div>
        </>
      )}
    </>
  )
}
const sites: Record<string, string> = {
  Guías: 'https://steamcommunity.com/guides/',
  YouTube: 'https://www.youtube.com/',
  ProtonDB: 'https://www.protondb.com/',
  Wikis: 'https://www.pcgamingwiki.com/',
}
export function Browser() {
  const {
    url,
    data: { history, bookmarks },
  } = hub()
  const [address, edit] = useState(url),
    [pointer, enable] = useState(false)
  const frame = useRef<HTMLDivElement>(null)
  const visit = (value: string) => {
    const address = new URL(value.includes('://') ? value : 'https://' + value)
    if (address.protocol !== 'https:') throw Error('Introduce una URL https://')
    set({ url: address.href })
    edit(address.href)
    patch({ history: [address.href, ...history.filter((h) => h !== address.href)].slice(0, 40) })
  }
  useEffect(() => {
    if (!pointer) return
    const container = frame.current!
    const cursor = container.querySelector('i')!
    let x = container.clientWidth / 2,
      y = container.clientHeight / 2,
      request = 0,
      down = false
    const loop = () => {
      if (document.hidden || !document.hasFocus() || document.querySelector('[role=dialog]')) {
        request = requestAnimationFrame(loop)
        return
      }
      const p = Array.from(navigator.getGamepads()).find(Boolean)
      x = Math.max(0, Math.min(container.clientWidth - 22, x + (p?.axes[0] ?? 0) * 11))
      y = Math.max(0, Math.min(container.clientHeight - 22, y + (p?.axes[1] ?? 0) * 11))
      cursor.style.transform = 'translate(' + x + 'px,' + y + 'px)'
      container.scrollTop += (p?.axes[3] ?? 0) * 15
      if (p?.buttons[1]?.pressed) enable(false)
      if (p?.buttons[0]?.pressed && !down && !native)
        toast('El navegador limita el clic virtual en páginas externas. Usa el ratón.')
      if (p?.buttons[0]?.pressed && !down && native) {
        const bounds = container.getBoundingClientRect()
        void attempt(() =>
          command('web_click', {
            x: Math.round((bounds.left + x) * devicePixelRatio),
            y: Math.round((bounds.top + y) * devicePixelRatio),
          }),
        )
      }
      down = !!p?.buttons[0]?.pressed
      request = requestAnimationFrame(loop)
    }
    request = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(request)
  }, [pointer])
  return (
    <>
      <Heading title="Navegador" back="Centro">
        {url && (
          <Button onClick={() => external(url)}>
            Abrir fuera <ArrowUpRight />
          </Button>
        )}
      </Heading>
      <div className="row">
        <Field
          label="Dirección"
          value={address}
          onChange={edit}
          submit={() => visit(address)}
          placeholder="https://"
        />
        <Button kind="primary" onClick={() => visit(address)}>
          Ir
        </Button>
        {url && (
          <Button
            title="Marcador"
            onClick={() =>
              patch({
                bookmarks: bookmarks.includes(url)
                  ? bookmarks.filter((b) => b !== url)
                  : [...bookmarks, url],
              })
            }
          >
            <Bookmark fill={bookmarks.includes(url) ? 'white' : 'none'} />
          </Button>
        )}
      </div>
      <div className="choices">
        {Object.entries(sites).map(([name, site]) => (
          <Button key={name} onClick={() => visit(site)}>
            {name}
          </Button>
        ))}
        {bookmarks.map((b) => (
          <Button key={b} onClick={() => visit(b)}>
            {new URL(b).hostname}
          </Button>
        ))}
      </div>
      {url ? (
        <>
          <div className="between">
            <p>Si el sitio bloquea la vista integrada, usa «Abrir fuera».</p>
            <Button onClick={() => enable(!pointer)}>
              <MousePointer2 />
              {pointer ? 'Salir del cursor · B' : 'Cursor del mando'}
            </Button>
          </div>
          <div className="webframe" ref={frame} data-pointer={pointer}>
            <i>
              <MousePointer2 fill="white" />
            </i>
            <iframe
              title="Página web"
              src={url}
              sandbox="allow-forms allow-scripts allow-same-origin"
              referrerPolicy="no-referrer"
            />
          </div>
        </>
      ) : (
        <div className="box">
          <h3>
            <Globe />
            Explorar
          </h3>
          <p>Elige un marcador o escribe la dirección del sitio.</p>
        </div>
      )}
      <h2>Historial local</h2>
      {history.length > 0 && <Button onClick={() => patch({ history: [] })}>Limpiar historial</Button>}
      {history.map((h) => (
        <Button key={h} kind="link" onClick={() => visit(h)}>
          {h}
        </Button>
      ))}
    </>
  )
}
function Tool({ name, stream = false }: { name: string; stream?: boolean }) {
  const tools = hub((s) => s.tools),
    s = data().settings
  const sites: Record<string, string> = {
    Sunshine: 'https://docs.lizardbyte.dev/projects/sunshine/latest/',
    Moonlight: 'https://moonlight-stream.org/',
    Parsec: 'https://parsec.app/downloads',
    Discord: 'https://discord.com/download',
  }
  const found = tools[name]?.installed
  return (
    <Button
      onClick={() =>
        found
          ? command('open_external_tool', {
              tool: name,
              ...(stream
                ? { host: s.host, resolution: s.resolution, fps: s.fps, bitrate: s.bitrate }
                : {}),
            })
          : external(sites[name])
      }
    >
      <ArrowUpRight />
      {found ? (stream ? 'Conectar con ' : 'Abrir ') : 'Obtener '}
      {name}
    </Button>
  )
}
function Room() {
  const { data: d, lan, peers } = hub()
  return (
    <article className="box">
      <h2>
        <Wifi />
        Sala {native ? 'LAN' : 'entre pestañas'}
      </h2>
      <p>
        {native
          ? 'Texto y voz por difusión UDP sin cifrar. Úsalo en una red de confianza. El código identifica la sala.'
          : 'Abre otra pestaña del mismo sitio para conversar en este equipo.'}
      </p>
      {lan ? (
        <h3>
          {d.room} · {peers.length + 1} en línea
        </h3>
      ) : (
        <>
          <Field
            label="Código de sala"
            value={d.room}
            onChange={(room) => patch({ room: room.toUpperCase().replace(/[^A-Z0-9-]/g, '') })}
            max={16}
          />
          <Button onClick={() => patch({ room: crypto.randomUUID().slice(0, 6).toUpperCase() })}>
            Generar código
          </Button>
        </>
      )}
      <Button kind="primary" onClick={() => (d.room ? connect() : toast('Escribe el código de sala'))}>
        {lan ? 'Desconectar' : 'Conectar sala'}
      </Button>
      {peers.map((p) => (
        <div className="line" key={p.id}>
          {p.name} · {p.playing ? 'Jugando a ' + p.playing : 'En línea'} · {p.ip}
        </div>
      ))}
    </article>
  )
}
export function Social({ page }: { page: string }) {
  const { data: d, metrics, tools, lan, muted, mic: live, peers } = hub(),
    s = d.settings
  const [text, edit] = useState('')
  const pads = inputStore((v) => v.pads)
  const submit = async () => {
    await message(text)
    edit('')
  }
  useEffect(() => {
    if (native) void attempt(refreshTools)
  }, [page])
  const seats = [
    ...pads.filter(Boolean).map(() => s.name),
    ...peers.flatMap((p) => Array(p.pads).fill(p.name)),
  ]
  return (
    <>
      <Heading title={page} back="Centro">
        {native && <Button onClick={refreshTools}>Detectar clientes</Button>}
      </Heading>
      <div className="columns">
        {page === 'Remote Play' ? (
          <article className="box">
            <h2>
              <Monitor />
              Host local
            </h2>
            <p>
              IP · {metrics?.ip ?? 'Sin dirección LAN detectada'}
              <br />
              Sunshine ·{' '}
              {tools.Sunshine?.running
                ? 'En ejecución'
                : tools.Sunshine?.installed
                  ? 'Detenido'
                  : 'Sin detectar'}
            </p>
            <div className="row">
              <Tool name="Sunshine" />
              <Tool name="Moonlight" />
            </div>
            <p>Configura el host y empareja Moonlight antes de iniciar una sesión de escritorio.</p>
          </article>
        ) : (
          <Room />
        )}
        {page === 'Chat LAN' ? (
          <article className="box">
            <h2>
              <Headphones />
              {d.room}
            </h2>
            <div className="row">
              {lan && (
                <>
                  <Button onClick={mic}>
                    {live ? <MicOff /> : <Mic />}
                    {live ? 'Apagar micrófono' : 'Activar micrófono'}
                  </Button>
                  <Button onClick={() => set({ muted: !muted })}>
                    {muted ? <VolumeX /> : <Volume2 />}
                    {muted ? 'Escuchar' : 'Silenciar sala'}
                  </Button>
                </>
              )}
              <Tool name="Discord" />
            </div>
            <div className="messages">
              {d.messages
                .filter((m) => m.room === d.room)
                .slice()
                .reverse()
                .map((m, i) => (
                  <div key={i}>
                    <b>{m.name}</b> <small>{new Date(m.time).toLocaleTimeString('es')}</small>
                    <p>{m.message}</p>
                  </div>
                ))}
            </div>
            <div className="row">
              <Field
                label="Mensaje"
                placeholder={lan ? 'Escribir a la sala' : 'Nota privada local'}
                value={text}
                onChange={edit}
                submit={submit}
                max={500}
              />
              <Button onClick={submit}>{lan ? 'Enviar' : 'Guardar'}</Button>
            </div>
          </article>
        ) : page === 'Together' ? (
          <article className="box">
            <h2>Mandos de la sala</h2>
            <p>
              Los mandos detectados se muestran por jugador. Parsec o Moonlight gestionan la conexión al
              juego.
            </p>
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="line">
                <Gamepad2 /> P{i + 1} · {seats[i] ?? 'Libre'}
              </div>
            ))}
            <div className="row">
              <Tool name="Parsec" />
              <Tool name="Moonlight" />
            </div>
          </article>
        ) : (
          <article className="box">
            <h2>Sesión de Moonlight</h2>
            <Field
              label="IP del host"
              value={s.host}
              placeholder="192.168.1.10"
              onChange={(host) => settings({ host })}
            />
            <p>Resolución</p>
            <Choices
              items={[720, 1080, 1440, 2160]}
              labels={['720p', '1080p', '1440p', '4K']}
              value={s.resolution}
              change={(resolution) => settings({ resolution })}
            />
            <p>FPS</p>
            <Choices items={[30, 60, 90, 120]} value={s.fps} change={(fps) => settings({ fps })} />
            <Range
              label="Bitrate"
              min={5000}
              max={100000}
              step={1000}
              value={s.bitrate}
              suffix=" kbps"
              onChange={(bitrate) => settings({ bitrate })}
            />
            <Tool name="Moonlight" stream />
          </article>
        )}
      </div>
    </>
  )
}
