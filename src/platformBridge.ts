import { invoke, convertFileSrc } from '@tauri-apps/api/core'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { open } from '@tauri-apps/plugin-shell'
export const native = !!(window as Window & { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__
export const desktopOnly = 'Esta función necesita OBSIDIAN OS para Windows.'
export const localSrc = (path: string) => (native ? convertFileSrc(path) : '')
export async function command<T = void>(name: string, args?: Record<string, unknown>): Promise<T> {
  if (!native) throw new Error(desktopOnly)
  return invoke<T>(name, args)
}
export async function external(url: string) {
  const parsed = new URL(url)
  if (parsed.protocol !== 'https:' && !/^steam:\/\/rungameid\/\d+$/.test(url))
    throw new Error('Enlace no válido')
  if (native) await open(url)
  else if (parsed.protocol === 'steam:') location.href = url
  else window.open(url, '_blank', 'noopener,noreferrer')
}
export async function fullScreen() {
  if (native) {
    const win = getCurrentWindow()
    await win.setFullscreen(!(await win.isFullscreen()))
  } else if (document.fullscreenElement) await document.exitFullscreen()
  else await document.documentElement.requestFullscreen()
}
const previewKey = 'obsidian-v1'
let extraFiles: Record<string, unknown> = {}
export function previewDocument(value: unknown) {
  return {
    format: 'obsidian/3',
    created: Date.now(),
    files: { 'library.json': { manual: [], profiles: {} }, ...extraFiles, 'state.json': value },
  }
}
export async function loadData<T>(): Promise<T | null> {
  if (native) return command('load_state')
  const stored = JSON.parse(localStorage.getItem(previewKey) || 'null')
  // Accept the original unwrapped browser save and preserve native sidecars on round trips.
  if (stored?.format !== 'obsidian/3') return stored
  const { 'state.json': state, ...rest } = stored.files
  extraFiles = rest
  return state
}
export async function storeData(value: unknown) {
  if (native) return command('save_state', { value })
  localStorage.setItem(previewKey, JSON.stringify(previewDocument(value)))
}
export function restorePreview(doc: unknown) {
  const before = localStorage.getItem(previewKey)
  if (before !== null) localStorage.setItem('obsidian-pre-import', before)
  localStorage.setItem(previewKey, JSON.stringify(doc))
}
export async function inFront(on: boolean) {
  if (!native) return
  const win = getCurrentWindow()
  await win.setAlwaysOnTop(on)

  if (on) {
    await win.unminimize()
    await win.show()
    await win.setFocus()
  }
}
