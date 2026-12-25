import { background, systemModeStore } from './systemModeStore'
import { useEffect } from 'react'
import { listen } from '@tauri-apps/api/event'
import { register, unregister } from '@tauri-apps/plugin-global-shortcut'
import {
  attempt,
  capture,
  read,
  set,
  inputStore,
  data,
  selected,
  stats,
  top,
  go,
  pop,
  push,
  sound,
  toast,
  tabs,
  defaultProfile,
  library,
  fail,
  confirmAction,
  flush,
} from './store'
import { native, command, inFront, fullScreen } from './platformBridge'
export const focusables = () =>
  [
    ...document.querySelectorAll<HTMLElement>(
      'button,summary,a[href],input,textarea,select,[tabindex="0"]',
    ),
  ].filter(
    (el) => !el.closest('[inert], [hidden]') && !el.matches(':disabled') && el.getClientRects().length,
  )
function activity(device: ReturnType<typeof inputStore.getState>['device']) {
  if (device !== inputStore.getState().device)
    document.documentElement.classList.toggle('pad-active', device !== 'kbm')
  inputStore.setState({ device, last: Date.now() })
  if (read().idle) set({ idle: false })
}
export function back() {
  if (top()) {
    const wasGame = ['overlay', 'quick'].includes(top()!.type)
    pop()
    if (wasGame && !top() && read().activeGameProcess) {
      void attempt(async () => {
        systemModeStore.setState({ visible: false })
        await inFront(false)
        await command('return_to_game')
      })
    }
  } else if (read().page !== 'Inicio') go('Inicio')
  else push({ type: 'power' })
}
function move(dx: number, dy: number) {
  const all = focusables(),
    from = document.activeElement as HTMLElement
  if (!all.includes(from)) {
    ;(all.find((e) => e.hasAttribute('data-first')) ?? all[0])?.focus()
    return
  }
  if (from instanceof HTMLInputElement && from.type === 'range' && dx) {
    if (dx > 0) from.stepUp()
    else from.stepDown()
    from.dispatchEvent(new Event('input', { bubbles: true }))
    from.dispatchEvent(new Event('change', { bubbles: true }))
    return
  }
  const a = from.getBoundingClientRect()
  let best: HTMLElement | undefined,
    score = Infinity
  for (const el of all) {
    const b = el.getBoundingClientRect()
    const x = b.left + b.width / 2 - a.left - a.width / 2,
      y = b.top + b.height / 2 - a.top - a.height / 2
    const forward = x * dx + y * dy,
      offset = Math.abs(x * dy - y * dx)
    if (forward < 3) continue
    const overlap = dx
      ? Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)
      : Math.min(a.right, b.right) - Math.max(a.left, b.left)
    const distance = forward + offset * (overlap > 0 ? 0.8 : 4) + (overlap > 0 ? 0 : 120)
    if (distance < score) {
      best = el
      score = distance
    }
  }
  if (best) {
    best.focus({ preventScroll: true })
    best.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    sound('move')
  }
}
function cycle(step: number) {
  if (top()) return
  const i = tabs.indexOf(read().page)
  go(tabs[(Math.max(0, i) + step + tabs.length) % tabs.length])
}
function fast(dir: number) {
  const container =
    document.querySelector<HTMLElement>('[role=dialog]:not([inert]) .scroll') ??
    document.querySelector('main')
  const rail = document.activeElement?.closest('.rail')
  if (rail) {
    for (let i = 0; i < 3; i++) move(dir, 0)
    return
  }
  container?.scrollBy({ top: dir * container.clientHeight * 0.72, behavior: 'smooth' })
}
export function openLayer(type: 'overlay' | 'quick' | 'search') {
  if (document.querySelector('[data-boot]')) {
    window.dispatchEvent(new Event('obsidian-skip'))
    return
  }
  if (top()?.type === type) {
    back()
    return
  }
  if (read().activeGameProcess) {
    if (top() && !['overlay', 'quick'].includes(read().modalStack[0].type)) set({ modalStack: [] })
    systemModeStore.setState({ visible: true })
    void attempt(() => inFront(true))
  }
  push({ type })
}
function padAction(button: number) {
  if (document.querySelector('[data-boot]') && button !== 0) return
  if (button === 2 && ['quick', 'overlay'].includes(top()?.type ?? '')) {
    void attempt(() => capture(true))
    return
  }
  const current = document.activeElement as HTMLElement
  if (button === 1) {
    back()
    return
  }
  if (button === 0) {
    if (!focusables().includes(current)) {
      move(0, 1)
      return
    }
    if (
      (current instanceof HTMLInputElement && !['range', 'color'].includes(current.type)) ||
      current instanceof HTMLTextAreaElement
    )
      push({ type: 'keyboard', target: current })
    else current.click()
    sound('confirm')
    return
  }
  if (top()?.type === 'keyboard') {
    window.dispatchEvent(new CustomEvent('osk', { detail: button }))
    return
  }
  if (button === 3) openLayer('search')
  if (button === 4 || button === 5) cycle(button === 4 ? -1 : 1)
  if (button === 6 || button === 7) fast(button === 6 ? -1 : 1)
  if (button === 8) {
    const g = library().find((g) => g.id === current.dataset.game) ?? selected()
    push({ type: 'options', game: g })
  }
  if (button === 16 || button === 9) openLayer('quick')
}
export function power(action: string, title: string) {
  confirmAction(title, async () => {
    if (action === 'exit' || action === 'shutdown' || action === 'restart') {
      if (read().gallery?.recording)
        await command('start_stop_recording', { start: false, duration: 0, limit: 0 })
      await flush()
    }
    await command('system_power_action', { action })
    set({ modalStack: [] })
  })
}
export function useInputEngine() {
  useEffect(() => {
    let frame = 0,
      previous = new Set<number>(),
      lastDirection = '',
      start = 0,
      repeatAt = 0,
      tick = performance.now(),
      frames = 0
    let padLabels = ''
    const held = new Map<number, Set<number>>()
    const directions = new Map<number, { last: string; start: number; repeat: number }>()
    let blocking = false
    const loop = (now: number) => {
      frame = requestAnimationFrame(loop)
      if (background() || document.hidden || (!document.hasFocus() && read().activeGameProcess)) {
        held.clear()
        directions.clear()
        lastDirection = ''
        return
      }
      frames++
      if (now - tick >= 1000) {
        set({ fps: Math.round((frames * 1000) / (now - tick)) })
        tick = now
        frames = 0
      }
      const raw = Array.from(navigator.getGamepads?.() ?? []).slice(0, 4)
      const pads = raw.filter((p): p is Gamepad => !!p && p.connected !== false)
      const names = raw.map((p) => (p && p.connected !== false ? p.id : ''))
      const labels = names.join('|')
      if (labels !== padLabels) {
        const old = inputStore.getState().pads
        const added = names.some((id, i) => id && old[i] !== id)
        if (added || old.filter(Boolean).length > pads.length) {
          if (!native || !document.hasFocus() || added)
            toast(added ? 'Mando conectado' : 'Mando desconectado')
          if (added)
            requestAnimationFrame(() => {
              const all = focusables()
              if (!all.includes(document.activeElement as HTMLElement))
                (all.find((b) => b.hasAttribute('data-first')) ?? all[0])?.focus()
            })
        }
        inputStore.setState({ pads: names })
        padLabels = labels
        held.clear()
        directions.clear()
      }
      const pressed = pads.some((p) => p.buttons.some((b) => b.pressed))
      if (blocking) {
        blocking = pressed
        return
      }
      if (document.querySelector('[data-boot=intro]') && pressed) {
        blocking = true
        window.dispatchEvent(new Event('obsidian-skip'))
        return
      }
      if (!pads.length || (document.querySelector('[data-pointer=true]') && !top())) return
      const session = read().activeGameProcess
      const game = session ? (library().find((g) => g.id === session.id) ?? selected()) : selected()
      const pick = session ? stats(game).performance?.controller : undefined
      const source = pick ? library().find((g) => g.id === pick) : game
      const profile = source ? (stats(source).profile ?? defaultProfile) : defaultProfile
      for (const pad of pads) {
        const index = pad.index ?? raw.indexOf(pad)
        previous = held.get(index) ?? new Set<number>()
        const saved = directions.get(index)
        lastDirection = saved?.last ?? ''
        start = saved?.start ?? 0
        repeatAt = saved?.repeat ?? 0
        const down = new Set<number>()
        profile.keys.forEach((physical, i) => {
          if (pad.buttons[physical]?.pressed) down.add(i)
        })
        const axis = (v: number) =>
          Math.abs(v) <= profile.dead
            ? 0
            : Math.sign(v) * Math.pow(Math.abs(v), profile.curve) * profile.sensitivity
        let x = Number(down.has(15)) - Number(down.has(14)) || axis(pad.axes[0] || 0)
        let y = Number(down.has(13)) - Number(down.has(12)) || axis(pad.axes[1] || 0)
        if (Math.abs(x) > Math.abs(y)) y = 0
        else x = 0
        const right = pad.axes[3] ?? 0
        const direction = x || y ? [Math.sign(x), Math.sign(y)].join(',') : ''
        if (direction || down.size || Math.abs(right) > profile.right)
          activity(
            /playstation|dualsense|dualshock|054c|wireless controller/i.test(pad.id)
              ? 'playstation'
              : 'xbox',
          )
        if (Math.abs(right) > profile.right)
          (
            document.querySelector('[role=dialog]:not([inert]) .scroll') ??
            document.querySelector('main')
          )?.scrollBy(0, right * profile.sensitivity * 14)
        if (direction && (lastDirection !== direction || now >= repeatAt)) {
          if (direction !== lastDirection) start = now
          move(Math.sign(x), Math.sign(y))
          repeatAt =
            now +
            (start === now
              ? 340
              : Math.max(62, 190 - (now - start) * 0.06) / Math.max(0.65, Math.abs(x || y)))
        }
        lastDirection = direction
        down.forEach((i) => {
          if (!previous.has(i) && !(i === 8 && down.has(9)) && !(i === 9 && down.has(8))) padAction(i)
        })
        held.set(index, down)
        directions.set(index, { last: lastDirection, start, repeat: repeatAt })
      }
    }
    frame = requestAnimationFrame(loop)
    const keyboard = (e: KeyboardEvent) => {
      if (document.querySelector('[data-boot=intro]')) {
        e.preventDefault()
        window.dispatchEvent(new Event('obsidian-skip'))
        return
      }
      if (
        document.querySelector('[data-boot=players]') &&
        !e.key.startsWith('Arrow') &&
        !['Tab', 'Enter', ' '].includes(e.key)
      )
        return
      activity('kbm')
      const key = e.key.toLowerCase()
      const editing =
        (e.target instanceof HTMLInputElement && e.target.type !== 'range') ||
        e.target instanceof HTMLTextAreaElement
      if (e.altKey && key === 'enter') void attempt(fullScreen)
      else if (e.ctrlKey && key === 'k') openLayer('search')
      else if (e.ctrlKey && e.altKey && key === ' ') openLayer('quick')
      else if (e.ctrlKey && key === 'q') openLayer('quick')
      else if (e.shiftKey && key === 'tab') openLayer('overlay')
      else if (key === 'escape') back()
      else if (key === 'tab' && top()) {
        const all = focusables()
        all[(all.indexOf(document.activeElement as HTMLElement) + 1) % all.length]?.focus()
      } else if (!editing && key.startsWith('arrow'))
        move(
          Number(key === 'arrowright') - Number(key === 'arrowleft'),
          Number(key === 'arrowdown') - Number(key === 'arrowup'),
        )
      else return
      e.preventDefault()
    }
    const mouse = (e: Event) => {
      activity('kbm')
      if (e.type === 'pointerdown' && e.target instanceof Element && e.target.closest('button'))
        sound('confirm')
    }
    const focus = (e: FocusEvent) => {
      const el = e.target
      if (
        inputStore.getState().device !== 'kbm' &&
        !(el instanceof HTMLElement && el.dataset.restoring) &&
        !(el instanceof HTMLElement && el.closest('[inert]')) &&
        top()?.type !== 'keyboard' &&
        ((el instanceof HTMLInputElement && !['range', 'color'].includes(el.type)) ||
          el instanceof HTMLTextAreaElement)
      )
        push({ type: 'keyboard', target: el })
    }
    window.addEventListener('keydown', keyboard)
    window.addEventListener('focusin', focus)
    for (const event of ['pointermove', 'pointerdown', 'wheel']) window.addEventListener(event, mouse)
    const timer = setInterval(() => {
      if (background()) return
      const mins = data().settings.idle
      if (mins > 0 && !read().idle && Date.now() - inputStore.getState().last > mins * 60000)
        set({ idle: true })
    }, 1000)
    const off = native
      ? listen('exit-request', () => power('exit', '¿Salir de OBSIDIAN OS?'))
      : undefined
    return () => {
      clearInterval(timer)
      cancelAnimationFrame(frame)
      window.removeEventListener('keydown', keyboard)
      window.removeEventListener('focusin', focus)
      for (const event of ['pointermove', 'pointerdown', 'wheel'])
        window.removeEventListener(event, mouse)
      void off?.then((f) => f())
    }
  }, [])
}
export function bindGlobal() {
  if (!native) return
  let bound = Promise.resolve()
  const update = (on: boolean) => {
    for (const [key, layer] of [
      ['Shift+Tab', 'overlay'],
      ['Control+Alt+O', 'overlay'],
      ['Control+Q', 'quick'],
    ] as const) {
      bound = bound
        .then(async () => {
          if (on)
            await register(key, (e) => {
              if (e.state === 'Pressed') openLayer(layer)
            })
          else await unregister(key)
        })
        .catch(fail)
    }
  }
  return (on: boolean) => update(on)
}
