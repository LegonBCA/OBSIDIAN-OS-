import { useEffect, useState, useRef } from 'react'
import {
  Activity,
  ShieldCheck,
  ArrowDownToLine,
  Clipboard,
  Trash2,
  HardDriveDownload,
  RefreshCw,
} from 'lucide-react'
import { Button, Field, Toggle, Choices } from './components'
import {
  hub,
  settings,
  toast,
  confirmAction,
  attempt,
  flush,
  read,
  type Data,
  widgetTitles,
  data,
  refreshGallery,
  type Profile,
} from './store'
import { command, native, previewDocument, restorePreview, storeData } from './platformBridge'
import { documentSave } from './Studio'
import { validTheme } from './themes'
import { ControllerSlots } from './Windows'

export function ProcessUsage() {
  const v = hub((s) => s.metrics?.own)
  return v ? (
    <p className="mono">
      OBSIDIAN · CPU {v.cpu.toFixed(1)} % · RAM {(v.ram / 1048576).toFixed()} MiB
    </p>
  ) : null
}
type Report = {
  trace?: boolean
  file: string
  lines: { time: number; level: string; event: string; detail: string }[]
  vigem: boolean
  installed: boolean
  xinput: boolean
  ffmpeg?: string
  present?: string
}
export function Diagnostics() {
  const [report, setReport] = useState<Report>()
  const refresh = async (clear = false) => {
    setReport(await command<Report>('diagnostics', { clear }))
    await refreshGallery()
  }
  useEffect(() => {
    void attempt(() => refresh())
  }, [])
  const text =
    report?.lines
      .map((l) => [new Date(l.time).toLocaleString('es'), l.level, l.event, l.detail].join(' · '))
      .join('\n') ?? ''
  return (
    <article className="box diagnostics">
      <h2>
        <Activity /> Diagnóstico
      </h2>
      <ProcessUsage />
      {report && (
        <>
          {(
            [
              ['PresentMon', report.present],
              ['FFmpeg', report.ffmpeg],
              ['XInput', report.xinput ? 'Disponible' : ''],
              ['ViGEmBus', report.vigem ? 'Instalado' : ''],
            ] as const
          ).map(([label, v]) => (
            <div key={label} className="checkline">
              <b>{label}</b>
              <span title={v || undefined} data-ok={!!v}>
                {v || (label === 'ViGEmBus' && report.installed ? 'Deshabilitado' : 'No detectado')}
              </span>
            </div>
          ))}
          {report.trace === false && (
            <div className="notice">
              <b>Permiso de telemetría pendiente</b>
              <p>
                Windows no detecta el permiso de registro de rendimiento en esta sesión. PresentMon puede
                necesitar que tu cuenta pertenezca al grupo Performance Log Users. El resto de OBSIDIAN
                sigue disponible.
              </p>
            </div>
          )}
          <ControllerSlots />
          <p>Registro local · últimos 200 eventos</p>
          <div className="log mono" tabIndex={0}>
            {text || 'Registro vacío'}
          </div>
          <small>{report.file}</small>
        </>
      )}
      <div className="choices">
        <Button onClick={() => refresh()}>
          <RefreshCw />
          Comprobar
        </Button>
        <Button
          onClick={async () => {
            await navigator.clipboard.writeText(text)
            toast('Registro copiado')
          }}
        >
          <Clipboard />
          Copiar
        </Button>
        <Button
          onClick={() => confirmAction('¿Limpiar el registro de diagnóstico?', () => refresh(true))}
        >
          <Trash2 />
          Limpiar
        </Button>
      </div>
    </article>
  )
}
const validProfile = (p: Profile) =>
  p &&
  [p.dead, p.right, p.sensitivity, p.curve].every(Number.isFinite) &&
  Array.isArray(p.keys) &&
  p.keys.length === 17 &&
  new Set(p.keys).size === 17 &&
  p.keys.every((v) => Number.isInteger(v) && v >= 0 && v < 17)
function parseBackup(input: unknown) {
  const doc = input as { format?: string; files?: Record<string, unknown> }
  if (doc?.format !== 'obsidian/3' || !doc.files || typeof doc.files !== 'object')
    throw Error('Formato de copia no compatible')
  const d = doc.files['state.json'] as Data
  const journal = doc.files['library.json'] as {
    manual?: unknown[]
    active?: unknown
    profiles?: Record<string, Data['stats']>
  }
  if (!journal || journal.active || !Array.isArray(Array.isArray(journal) ? journal : journal.manual))
    throw Error('Historial de biblioteca inválido')
  for (const [file, contents] of Object.entries(doc.files)) {
    if (['state.json', 'library.json', 'captures.json', 'trailers.json'].includes(file)) continue
    if (!/^profile-[a-z0-9-]{1,149}\.json$/i.test(file) || !validProfile(contents as Profile))
      throw Error('Archivo de perfil no válido')
  }
  const intervals = (list: Data['stats'][string]['sessions']) =>
    list === undefined ||
    (Array.isArray(list) &&
      list.every(
        (i) =>
          i &&
          [i.started, i.last, i.session].every((v) => Number.isSafeInteger(v) && v >= 0) &&
          i.last >= i.started,
      ))
  const dictionary = (v: unknown) => !!v && typeof v === 'object' && !Array.isArray(v)
  if (journal.profiles !== undefined && !dictionary(journal.profiles))
    throw Error('Historial de perfiles inválido')
  for (const games of Object.values(journal.profiles ?? {})) {
    if (
      !dictionary(games) ||
      !Object.values(games).every(
        (g) =>
          dictionary(g) &&
          intervals(g.sessions) &&
          [g.time, g.session, g.last].every(
            (v) => v === undefined || (Number.isSafeInteger(v) && v >= 0),
          ),
      )
    )
      throw Error('Sesiones no válidas')
  }
  if (
    !d ||
    !Array.isArray(d.players) ||
    !d.players.length ||
    !d.players.some((p) => p.id === d.player) ||
    ![d.games, d.catalogue, d.queue, d.savedSteam ?? []].every(
      (list) =>
        Array.isArray(list) && list.every((g) => typeof g.name === 'string' && typeof g.id === 'string'),
    )
  )
    throw Error('La biblioteca del respaldo no es válida')
  for (const player of d.players) {
    if (typeof player.id !== 'string' || typeof player.name !== 'string') throw Error('Perfil no válido')
    const state = player.id === d.player ? d : player.save
    if (!state) continue
    const s = state.settings
    if (
      !s ||
      ![state.bookmarks, state.history, state.messages, state.feed, s.widgets].every(Array.isArray) ||
      !s.widgets.every((w) => widgetTitles.includes(w)) ||
      !state.stats ||
      typeof state.stats !== 'object' ||
      (s.look && !validTheme(s.look)) ||
      (s.customThemes && (!Array.isArray(s.customThemes) || !s.customThemes.every(validTheme)))
    )
      throw Error('Ajustes incompatibles')
    for (const v of Object.values(state.stats)) {
      if (
        !v ||
        typeof v !== 'object' ||
        !intervals(v.sessions) ||
        (v.profile && !validProfile(v.profile)) ||
        (v.ach &&
          (!Array.isArray(v.ach) ||
            !v.ach.every((a) => a && typeof a.name === 'string' && typeof a.done === 'boolean'))) ||
        (v.time != null && !Number.isFinite(v.time))
      )
        throw Error('Datos de juego dañados')
    }
    const sessions = journal.profiles?.[player.id] ?? {}
    for (const [id, session] of Object.entries(sessions)) {
      if (!/^[a-zA-Z0-9-]+$/.test(id)) throw Error('Identificador de sesión inválido')
      const previous = state.stats[id] ?? {}
      state.stats[id] = {
        ...previous,
        session: session.session ?? previous.session,
        time: Math.max(previous.time ?? 0, session.time ?? 0),
        last: Math.max(previous.last ?? 0, session.last ?? 0),
        sessions: session.sessions ?? previous.sessions,
      }
    }
  }
  return d
}
export function Backup() {
  const picker = useRef<HTMLInputElement>(null)
  function available() {
    if (read().lan || read().gallery?.recording || read().activeGameProcess)
      throw Error('Cierra la sala, la grabación y la partida antes de importar')
  }
  async function restore(doc: unknown) {
    if (!doc) return
    available()
    const d = parseBackup(doc)
    if (native)
      d.savedSteam = Array.from(
        new Map(
          [...(d.savedSteam ?? []), ...d.games.filter((g) => g.steam)].map((g) => [g.id, g]),
        ).values(),
      )
    const mic = [d.settings, ...d.players.map((p) => p.save?.settings)].some((s) => s?.recordMic)
    confirmAction(
      '¿Restaurar ' +
        d.players.length +
        ' perfil(es), biblioteca y ajustes? Solo importa archivos de confianza. Se guardará una copia previa.' +
        (mic ? ' La copia habilita el micrófono para futuras grabaciones.' : ''),
      async () => {
        available()
        await flush()
        if (native) await command('restore_document', { value: doc })
        else restorePreview(doc)
        location.reload()
      },
    )
  }
  async function download() {
    if (read().activeGameProcess) throw Error('Finaliza la partida para incluir su duración en la copia')
    await flush()
    if (native) {
      await storeData(data())
      await documentSave('respaldo')
      return
    }
    const doc = previewDocument(data())
    const files: Record<string, unknown> = doc.files
    for (const p of data().players) {
      const stats = p.id === data().player ? data().stats : p.save?.stats
      for (const [id, entry] of Object.entries(stats ?? {})) {
        if (entry.profile)
          files['profile-' + (p.id === 'default' ? '' : p.id + '-') + id + '.json'] = entry.profile
      }
    }
    await documentSave('respaldo', doc)
  }
  return (
    <article className="box">
      <h2>
        <HardDriveDownload />
        Copia de seguridad
      </h2>
      <p>
        Guarda la biblioteca, horas, historial de sesiones, logros, perfiles, temas, widgets y ajustes en
        un único JSON. Conserva los archivos de juegos y multimedia en sus rutas. Las credenciales de
        Steam quedan fuera.
      </p>
      <div className="choices">
        <Button kind="primary" onClick={download}>
          Exportar copia de seguridad (.json)
        </Button>
        <Button
          onClick={async () => {
            available()
            if (native) await restore(await command('read_document'))
            else picker.current?.click()
          }}
        >
          Importar (.json)
        </Button>
        {!native && (
          <input
            hidden
            ref={picker}
            type="file"
            accept=".json,application/json"
            aria-label="Seleccionar copia de seguridad"
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (file)
                void attempt(async () => {
                  if (file.size > 32 * 1024 * 1024) throw Error('El archivo supera 32 MB')
                  await restore(JSON.parse((await file.text()).replace(/^\uFEFF/, '')))
                })
            }}
          />
        )}
      </div>
    </article>
  )
}
export function Updates() {
  const s = hub((h) => h.data.settings)
  const [busy, working] = useState(false)
  async function check(install?: string) {
    if (busy || !s.updates) return
    working(true)
    try {
      await flush()
      const v = await command<string | null>('check_release', {
        url: s.endpoint,
        key: s.publicKey,
        install,
      })
      if (!v) {
        toast('No hay una versión más reciente')
        return
      }
      if (install !== v)
        confirmAction('¿Descargar, verificar e instalar la versión ' + v + '?', () => check(v))
    } finally {
      working(false)
    }
  }
  return (
    <article className="box">
      <h2>
        <ShieldCheck />
        OBSIDIAN OS · 3.0 RC 1
      </h2>
      <Toggle
        label="Actualizaciones con servidor propio"
        value={s.updates}
        change={() => settings({ updates: !s.updates })}
      />
      {s.updates ? (
        <>
          <p>Usa el manifiesto HTTPS de Tauri y la clave pública del editor. La consulta es manual.</p>
          <Field
            label="URL del manifiesto"
            value={s.endpoint}
            onChange={(endpoint) => settings({ endpoint })}
            max={1024}
            placeholder="https://…"
          />
          <Field
            label="Clave pública"
            value={s.publicKey}
            max={2048}
            onChange={(publicKey) => settings({ publicKey })}
            placeholder="Clave pública de actualización"
          />
          <Button onClick={() => check()}>
            <ArrowDownToLine />
            {busy ? 'Consultando…' : 'Buscar actualización'}
          </Button>
        </>
      ) : (
        <p>Modo local. No se contacta con un servidor de actualizaciones.</p>
      )}
    </article>
  )
}
export function VirtualProfile({ profile, id }: { profile: Profile; id: string }) {
  const [driver, status] = useState<boolean>()
  useEffect(() => {
    if (native)
      void attempt(async () => status((await command<Report>('diagnostics', { clear: false })).vigem))
  }, [])
  const emit = () => {
    if (!validProfile(profile)) throw Error('El perfil no es válido')
    const bits = [
      0x1000, 0x2000, 0x4000, 0x8000, 0x100, 0x200, 0, 0, 0x20, 0x10, 0x40, 0x80, 1, 2, 4, 8, 0x400,
    ]
    return documentSave('mando', {
      schema: 'obsidian/xusb/1',
      target: 'ViGEmBus',
      report: 'XUSB_REPORT',
      game: id,
      player: data().player,
      source: 'Gamepad Standard',
      mapping: profile.keys.map((physical, index) => ({
        physical,
        field: index === 6 ? 'bLeftTrigger' : index === 7 ? 'bRightTrigger' : 'wButtons',
        mask: bits[index] || 255,
      })),
      axes: ['sThumbLX', 'sThumbLY', 'sThumbRX', 'sThumbRY'].map((field, i) => ({
        axis: i,
        field,
        invert: i % 2 === 1,
        deadzone: i < 2 ? profile.dead : profile.right,
      })),
      sensitivity: profile.sensitivity,
      curve: profile.curve,
    })
  }
  return (
    <section className="box">
      <h3>Salida virtual · Xbox 360</h3>
      <p>
        {driver ? 'ViGEmBus instalado. ' : 'Control local activo. '}El JSON contiene el mapeo XUSB para
        un adaptador virtual. OBSIDIAN aplica el perfil al menú y no inyecta entradas en el juego.
      </p>
      <Button onClick={emit}>Exportar perfil XUSB</Button>
    </section>
  )
}
export function AudioOptions() {
  const s = hub((h) => h.data.settings)
  return (
    <>
      <Choices
        items={[30, 120, 0]}
        labels={['Replay 30 s', 'Replay 2 min', 'Sesión']}
        value={s.buffer}
        change={(buffer) => settings({ buffer })}
      />
      <Toggle
        label="Audio de Windows, incluido el juego"
        value={s.recordAudio}
        change={() => settings({ recordAudio: !s.recordAudio })}
      />
      <Toggle
        label="Incluir micrófono"
        value={s.recordMic}
        change={() => settings({ recordMic: !s.recordMic })}
      />
      <p>
        La próxima grabación captura el escritorio. En acceso rápido o superposición pulsa X de Xbox o □
        para iniciar. Pulsa otra vez para guardar. El replay comienza al activarlo.
      </p>
    </>
  )
}
