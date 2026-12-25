import { useState, useEffect } from 'react'
import { Paintbrush, Download, FolderOpen, Music2 } from 'lucide-react'
import { Button, Choices, Field, Range, GameArtwork } from './components'
import { command, native } from './platformBridge'
import {
  settings,
  hub,
  toast,
  Game,
  stats,
  update,
  duration,
  switchPlayer,
  go,
  library,
  selected,
  push,
} from './store'
import { Avatar } from './Personal'
import { type Theme, presets, themeOf, validTheme } from './themes'

export async function documentSave(kind: string, value?: unknown) {
  if (native) {
    if (await command<boolean>('save_document', { kind, value })) toast('Archivo guardado')
  } else {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' }),
    )
    const link = document.createElement('a')
    link.download = 'Obsidian-' + kind + '.json'
    link.href = url
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
}
export function ThemeStudio({ compact = false }: { compact?: boolean }) {
  const s = hub((v) => v.data.settings),
    t = themeOf(s)
  const [name, edit] = useState('')
  const custom = s.customThemes ?? []
  const apply = (look: Theme) => settings({ theme: look.name, look })
  const tweak = (change: Partial<Theme>) => apply({ ...t, ...change })
  const save = (theme: Theme) => {
    if (!validTheme(theme) || presets.some((p) => p.name === theme.name))
      throw Error('Comprueba el tema y elige un nombre distinto de los preajustes')
    settings({
      theme: theme.name,
      look: theme,
      customThemes: [...custom.filter((p) => p.name !== theme.name), theme],
    })
    edit('')
    toast('Tema guardado · ' + theme.name)
  }
  return (
    <section className={compact ? 'studio' : 'studio box'}>
      {!compact && (
        <h2>
          <Paintbrush /> Estudio de temas
        </h2>
      )}
      <div className="swatches">
        {[...presets, ...custom].map((p) => (
          <button key={p.name} aria-pressed={t.name === p.name} onClick={() => apply(p)}>
            <span
              style={{ background: 'linear-gradient(135deg,' + p.accent + ', ' + p.surface + ' 72%)' }}
            />
            {p.name}
          </button>
        ))}
      </div>
      {!compact && (
        <>
          <div className="colorLine">
            {(
              [
                ['accent', 'Acento'],
                ['base', 'Fondo'],
                ['surface', 'Paneles'],
              ] as const
            ).map(([key, label]) => (
              <label key={key}>
                <input
                  type="color"
                  aria-label={label}
                  value={t[key]}
                  onChange={(e) => tweak({ [key]: e.target.value })}
                />
                {label}
              </label>
            ))}
          </div>
          <Range label="Intensidad del brillo" value={t.glow} onChange={(glow) => tweak({ glow })} />
          <Range
            label="Opacidad del cristal"
            min={20}
            value={t.opacity}
            onChange={(opacity) => tweak({ opacity })}
          />
          <Range
            label="Desenfoque"
            suffix=" px"
            max={48}
            value={t.blur}
            onChange={(blur) => tweak({ blur })}
          />
          <Range
            label="Redondeo"
            min={20}
            max={160}
            value={t.radius}
            onChange={(radius) => tweak({ radius })}
          />
          <h3>Movimiento del fondo</h3>
          <Choices
            items={['Desactivado', 'Sutil', 'Intenso'] as const}
            value={t.animation}
            change={(animation) => tweak({ animation })}
          />
          <Field
            label="Nombre del tema"
            value={name}
            max={38}
            onChange={edit}
            placeholder="Nombre de tu tema"
          />
          <div className="choices">
            <Button kind="primary" onClick={() => save({ ...t, name: name.trim() })}>
              Guardar tema
            </Button>
            <Button onClick={() => documentSave('tema', { ...t, name: name.trim() || t.name })}>
              <Download />
              Exportar
            </Button>
            {native && (
              <Button
                onClick={async () => {
                  const theme = await command<Theme | null>('read_document')
                  if (theme) {
                    if (presets.some((p) => p.name === theme.name)) theme.name += ' · copia'
                    save(theme)
                  }
                }}
              >
                <FolderOpen />
                Importar
              </Button>
            )}
            {custom.some((c) => c.name === t.name) && (
              <Button
                onClick={() =>
                  settings({
                    theme: presets[0].name,
                    look: presets[0],
                    customThemes: custom.filter((c) => c.name !== t.name),
                  })
                }
              >
                Eliminar tema
              </Button>
            )}
          </div>
        </>
      )}
    </section>
  )
}
export function ThemePreview() {
  const s = hub((h) => h.data.settings),
    g = selected()
  return (
    <aside className="themeDemo">
      <div className="demoBackdrop">
        <GameArtwork game={g} hero />
      </div>
      <div className="demoView">
        <small>VISTA PREVIA &nbsp; / &nbsp; {themeOf(s).name}</small>
        <h2>{g.name}</h2>
        <Button kind="primary" onClick={() => push({ type: 'detail', game: g })}>
          Ver detalles
        </Button>
        <div className="box">
          <h3>{s.name}</h3>
          <p>{s.widgets.join(' · ') || 'Sin widgets activos'}</p>
        </div>
      </div>
    </aside>
  )
}
export function Startup({ enter }: { enter: () => void }) {
  const d = hub((s) => s.data)
  const [intro, show] = useState(!matchMedia('(prefers-reduced-motion: reduce)').matches)
  useEffect(() => {
    if (!intro) {
      document.querySelector<HTMLButtonElement>('.players [data-first]')?.focus()
      return
    }
    const skip = () => show(false)
    const timer = setTimeout(skip, 1750)
    window.addEventListener('obsidian-skip', skip)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('obsidian-skip', skip)
    }
  }, [intro])
  return (
    <section
      className="welcome"
      data-boot={intro ? 'intro' : 'players'}
      onPointerDown={() => intro && show(false)}
    >
      <div className="aura" />
      {intro ? (
        <div className="bootmark">
          <svg viewBox="0 0 40 44" fill="currentColor">
            <path fillRule="evenodd" d="M20 0 39 11v22L20 44 1 33V11ZM20 8 8 15v14l12 7 12-7V15Z" />
            <path d="M20 8 32 15 20 36Z" />
          </svg>
          OBSIDIAN OS
        </div>
      ) : (
        <div className="choose">
          <div className="brandline">
            OBSIDIAN <b>OS</b>
          </div>
          <h1>¿Quién juega?</h1>
          <div className="players">
            {d.players.map((p) => {
              const list = Object.entries(p.id === d.player ? d.stats : (p.save?.stats ?? {}))
              const recent = list
                .filter(([, v]) => v.last)
                .sort((a, b) => (b[1].last ?? 0) - (a[1].last ?? 0))[0]
              const last = recent && (recent[1].alias || library().find((g) => g.id === recent[0])?.name)
              const total = list.reduce((n, [, v]) => n + (v.time ?? 0), 0)
              return (
                <button
                  key={p.id}
                  data-first={p.id === d.player || undefined}
                  onClick={() => {
                    if (p.id !== d.player) switchPlayer(p)
                    else go('Inicio')
                    enter()
                  }}
                >
                  <Avatar index={p.avatar} />
                  <strong>{p.name}</strong>
                  <span>{duration(total)} jugados</span>
                  <small>{last || 'Sin partidas recientes'}</small>
                </button>
              )
            })}
          </div>
          <p>Selecciona tu perfil para entrar</p>
        </div>
      )}
    </section>
  )
}
export function GameMedia({ g }: { g: Game }) {
  const [kind, change] = useState<'music' | 'hero' | 'trailer'>('music'),
    [url, edit] = useState(''),
    [busy, setBusy] = useState(false)
  const load = async (remote: boolean) => {
    if (busy) return
    setBusy(true)
    try {
      const path = await command<string | null>('cache_media', { kind, url: remote ? url : undefined })
      if (path) {
        update(g, { [kind]: path })
        if (kind === 'music') settings({ ambient: true })
        if (kind === 'trailer') settings({ previews: true })
        edit('')
        toast('Guardado en la caché local')
      }
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="box">
      <h3>
        <Music2 />
        Multimedia del juego
      </h3>
      <Choices
        items={['music', 'hero', 'trailer'] as const}
        labels={['Música', 'Fondo', 'Tráiler']}
        value={kind}
        change={change}
      />
      <p>
        {stats(g)[kind]?.split(/[/\\]/).at(-1) || 'Sin archivo personalizado'} ·{' '}
        {kind === 'music'
          ? 'MP3, M4A, OGG, WAV o FLAC'
          : kind === 'hero'
            ? 'JPG, PNG o WebP'
            : 'MP4 o WebM'}
      </p>
      <Field
        value={url}
        label="Enlace multimedia"
        max={2048}
        onChange={edit}
        placeholder="Enlace HTTPS directo"
      />
      <div className="choices">
        <Button onClick={() => load(false)}>Archivo local</Button>
        <Button onClick={() => load(true)}>{busy ? 'Guardando…' : 'Descargar'}</Button>
        {stats(g)[kind] && <Button onClick={() => update(g, { [kind]: '' })}>Quitar</Button>}
      </div>
    </section>
  )
}
