import { listen } from '@tauri-apps/api/event'
import { useEffect, useState } from 'react'
import { FileUp, RefreshCw } from 'lucide-react'
import { Button, Field } from './components'
import {
  Achievement,
  Game,
  attempt,
  data,
  hub,
  library,
  log,
  settings,
  stats,
  toast,
  update,
} from './store'
import { command, native } from './platformBridge'
import { haptic } from './Windows'
export function unlocked(name: string) {
  log('Logro desbloqueado · ' + name)
  haptic()
}
async function sync(g: Game, source: 'file' | 'local' | 'web', quiet = false) {
  const player = data().player
  const items = await command<Achievement[]>('import_achievements', {
    source,
    steam: g.steam || '',
    account: data().settings.steamId,
  })
  if (player !== data().player || !items.length) return
  const previous = stats(g).ach ?? [],
    ach = [...previous],
    awards: string[] = []
  let changed = false
  for (const item of items) {
    const index = ach.findIndex((a) => a.key === item.key || (!a.key && a.name === item.name))
    if (index < 0) {
      if (item.done && previous.some((a) => a.key) && source === 'local') awards.push(item.name)
      ach.push(item)
      changed = true
      continue
    }
    const old = ach[index]
    if (!old.done && item.done) awards.push(item.name)
    const next = { ...item, done: old.done || item.done }
    if (next.key !== old.key || next.name !== old.name || next.done !== old.done) {
      ach[index] = next
      changed = true
    }
  }
  if (changed) update(g, { ach })
  for (const name of awards) unlocked(name)
  if (!quiet && !awards.length)
    toast(items.filter((a) => a.done).length + ' de ' + items.length + ' conseguidos · ' + g.name)
}
export function useAchievementSync() {
  const session = hub((s) => s.activeGameProcess?.id)
  const player = hub((s) => s.data.player)
  const current = hub((s) => s.data.selected)
  useEffect(() => {
    if (!native) return
    const game = library().find((g) => g.id === (session || current)) ?? library()[0]
    if (!game?.steam) return
    let busy = false
    const refresh = async () => {
      if (busy) return
      busy = true
      try {
        await sync(game, 'local', true)
      } catch {
        /* Some games do not have a Steam stats cache yet. */
      } finally {
        busy = false
      }
    }
    const start = setTimeout(refresh, session ? 0 : 1100)
    const off = session ? listen('game-heartbeat', () => void refresh()) : undefined
    return () => {
      clearTimeout(start)
      void off?.then((end) => end())
    }
  }, [player, session, current])
}
export function ImportAwards({ game }: { game: Game }) {
  if (!native) return null
  return (
    <div className="row">
      <Button onClick={() => sync(game, 'file')}>
        <FileUp />
        Importar JSON
      </Button>
      {game.steam && (
        <>
          <Button onClick={() => sync(game, 'local')}>
            <RefreshCw />
            Leer caché Steam
          </Button>
          {data().settings.steamId && (
            <Button onClick={() => sync(game, 'web')}>Sincronizar por API</Button>
          )}
        </>
      )}
    </div>
  )
}
export function SteamPreferences() {
  const steamId = hub((s) => s.data.settings.steamId)
  const [secret, change] = useState(''),
    [saved, setSaved] = useState(false)
  useEffect(() => {
    void attempt(async () => setSaved(await command('steam_key')))
  }, [])
  async function save(value: string) {
    setSaved(await command('steam_key', { value }))
    change('')
    toast(value ? 'Clave de Steam guardada en Windows' : 'Clave eliminada')
  }
  return (
    <article className="box">
      <h2>Logros de Steam</h2>
      <p>
        Sin SteamID64 se lee la última caché local de cada juego. La consulta web se ejecuta desde Logros
        con tu SteamID64 y una clave opcional para este usuario de Windows.
      </p>
      <Field
        label="SteamID64"
        placeholder="SteamID64"
        max={17}
        value={steamId}
        onChange={(v) => settings({ steamId: v.replace(/\D/g, '') })}
      />
      <div className="field">
        <input
          type="password"
          aria-label="Clave de Steam"
          autoComplete="off"
          value={secret}
          onChange={(e) => change(e.target.value)}
          placeholder={saved ? 'Clave guardada en Windows' : 'Clave opcional de Steam Web API'}
        />
      </div>
      <Button
        onClick={() => (secret.trim() ? save(secret.trim()) : toast('Introduce la clave primero'))}
      >
        Guardar clave
      </Button>
      {saved && <Button onClick={() => save('')}>Quitar clave</Button>}
    </article>
  )
}
