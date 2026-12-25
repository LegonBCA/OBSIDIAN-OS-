import { create } from 'zustand'
import { listen } from '@tauri-apps/api/event'
import { command, native } from './platformBridge'
import { type Active, finishSession, inputStore, read, set, fail } from './store'
export type Mode = 'Desktop' | 'Console' | 'Gaming'
export const systemModeStore = create<{ mode: Mode; visible: boolean }>(() => ({
  mode: 'Console',
  visible: true,
}))
export const background = () => {
  const { mode, visible } = systemModeStore.getState()
  return mode === 'Desktop' || (mode === 'Gaming' && !visible)
}
export async function connectModes() {
  if (!native) return
  window.addEventListener('focus', () => {
    if (systemModeStore.getState().mode === 'Gaming') systemModeStore.setState({ visible: true })
  })
  await listen<Mode>('system-mode', ({ payload: mode }) =>
    systemModeStore.setState({ mode, visible: mode === 'Console' }),
  )
  await listen('console-visible', () => {
    systemModeStore.setState({ visible: true })
    inputStore.setState({ last: Date.now() })
    set({ idle: false })
  })
  await listen<string>('system-error', (e) => fail(e.payload))
  await listen<Active>('session-ended', (e) => {
    systemModeStore.setState({ mode: 'Console', visible: true })
    if (read().activeGameProcess?.id === e.payload.id) finishSession(e.payload)
    void command<number>('get_set_audio_volume')
      .then((master) => set({ master }))
      .catch(() => {})
  })
  const state = await command<{ mode: Mode; session: Active | null }>('get_system_mode')
  systemModeStore.setState({ mode: state.mode, visible: state.mode === 'Console' })
  if (state.session) set({ activeGameProcess: state.session })
}
