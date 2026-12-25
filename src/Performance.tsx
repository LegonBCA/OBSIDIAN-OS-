import { useEffect, useState } from 'react'
import { Activity, ChevronDown, Check, SlidersHorizontal } from 'lucide-react'
import { Button, Choices, Range } from './components'
import { DisplayPicker } from './Windows'
import { attempt, Game, hub, library, stats, update, toast } from './store'
import { native, command } from './platformBridge'
export function Performance({ game }: { game: Game }) {
  const [open, show] = useState(false)
  const [draft, edit] = useState(
    stats(game).performance ?? { plan: 'Actual', volume: 100, display: '', controller: '' },
  )
  const profiles = library().filter((g) => stats(g).profile && g.id !== game.id)
  return (
    <div className="performance">
      <Button onClick={() => show(!open)}>
        <SlidersHorizontal />
        Perfil de rendimiento <ChevronDown />
      </Button>
      {open && (
        <div className="box">
          <p>Se aplica al iniciar {game.name}. Al terminar se recupera la configuración anterior.</p>
          <h3>Plan de energía</h3>
          <Choices
            items={['Actual', 'Equilibrado', 'Alto rendimiento', 'Ahorro']}
            value={draft.plan}
            change={(plan) => edit({ ...draft, plan })}
          />
          <Range
            label="Límite de volumen"
            value={draft.volume}
            onChange={(volume) => edit({ ...draft, volume })}
          />
          <DisplayPicker
            value={draft.display || 'current'}
            change={(display) => edit({ ...draft, display })}
          />
          <button aria-pressed={draft.display === ''} onClick={() => edit({ ...draft, display: '' })}>
            Usar pantalla actual
          </button>
          <h3>Controles del menú en partida</h3>
          <Choices
            items={['', 'default', ...profiles.map((g) => g.id)]}
            labels={['De este juego', 'Estándar', ...profiles.map((g) => g.name)]}
            value={draft.controller}
            change={(controller) => edit({ ...draft, controller })}
          />
          <Button
            kind="primary"
            onClick={() => {
              update(game, { performance: draft })
              show(false)
              toast('Perfil de rendimiento guardado')
            }}
          >
            <Check />
            Guardar rendimiento
          </Button>
        </div>
      )}
    </div>
  )
}
const memory = (bytes: number) => (bytes / 1073741824).toFixed(1) + ' GiB'
export function MetricsPanel({ compact = false }: { compact?: boolean }) {
  const cards = hub((s) => s.metrics?.gpu)
  const [available, change] = useState<boolean>()
  const verify = async () => {
    const status = await command<boolean>('presentmon_status')
    change(status)
    return status
  }
  useEffect(() => {
    if (native && !compact) void attempt(verify)
  }, [compact])
  if (!native) return null
  return (
    <article className="box">
      <h3>
        <Activity />
        Gráficos
      </h3>
      {cards?.length ? (
        cards.map((gpu, i) => (
          <div className="gpu" key={i}>
            <b>{gpu.name}</b>
            <p className="mono">
              {gpu.load != null && 'GPU ' + gpu.load + ' % · '}
              {gpu.temperature != null && gpu.temperature.toFixed(0) + ' °C · '}VRAM{' '}
              {gpu.used != null && memory(gpu.used) + ' / '}
              {memory(gpu.vram)}
            </p>
            {gpu.used != null && gpu.vram > 0 && (
              <div className="track">
                <i style={{ width: Math.min(100, (100 * gpu.used) / gpu.vram) + '%' }} />
              </div>
            )}
          </div>
        ))
      ) : (
        <p>Sin adaptador gráfico detectado</p>
      )}
      {!compact && (
        <>
          <p>
            PresentMon ·{' '}
            {available === undefined
              ? 'Verificando…'
              : available
                ? 'Disponible'
                : 'No detectado. Añade PresentMon.exe a resources/bin o al PATH y reinicia la aplicación.'}
          </p>
          <Button
            onClick={async () =>
              toast((await verify()) ? 'PresentMon disponible' : 'No se encontró PresentMon.exe')
            }
          >
            Verificar PresentMon
          </Button>
        </>
      )}
    </article>
  )
}
