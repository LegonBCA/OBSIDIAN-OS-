import type { CSSProperties } from 'react'
export type Theme = {
  name: string
  base: string
  surface: string
  accent: string
  glow: number
  opacity: number
  animation: 'Desactivado' | 'Sutil' | 'Intenso'
  blur: number
  radius: number
}
function preset(
  name: string,
  base: string,
  surface: string,
  accent: string,
  glow = 46,
  opacity = 78,
  animation: Theme['animation'] = 'Sutil',
  blur = 22,
  radius = 100,
): Theme {
  return { name, base, surface, accent, glow, opacity, animation, blur, radius }
}
export const presets = [
  preset('Obsidian Violet', '#050507', '#111019', '#9c5cff'),
  preset('PlayStation Midnight', '#020c23', '#0d2347', '#419bff', 55, 72, 'Sutil', 28, 115),
  preset('Xbox Stealth', '#030d08', '#0c2017', '#50e675', 38, 86, 'Sutil', 16, 70),
  preset('Cyber Crimson', '#0e0207', '#260811', '#ff3758', 70, 75, 'Intenso', 20, 45),
  preset('Nordic Frost', '#151e2d', '#34495e', '#bceaff', 28, 67, 'Sutil', 32, 128),
  preset('OLED Pure Black', '#000000', '#000000', '#e5e7eb', 0, 100, 'Desactivado', 0, 80),
]
export function validTheme(t: Theme) {
  return (
    !!t &&
    typeof t.name === 'string' &&
    t.name.trim().length > 0 &&
    t.name.length <= 38 &&
    [t.accent, t.surface, t.base].every((v) => /^#[0-9a-f]{6}$/i.test(v)) &&
    [t.glow, t.opacity, t.blur, t.radius].every(Number.isFinite) &&
    t.glow >= 0 &&
    t.glow <= 100 &&
    t.opacity >= 20 &&
    t.opacity <= 100 &&
    t.blur >= 0 &&
    t.blur <= 48 &&
    t.radius >= 20 &&
    t.radius <= 160 &&
    ['Desactivado', 'Sutil', 'Intenso'].includes(t.animation)
  )
}
export function themeOf(s: { theme: string; look?: Theme; customThemes?: Theme[] }) {
  if (s.look && validTheme(s.look)) return s.look
  return (
    [...presets, ...(s.customThemes ?? [])].find((t) => t.name === s.theme) ??
    presets[s.theme === 'Deep Midnight' ? 1 : s.theme === 'Stealth Mono' ? 5 : 0]
  )
}
export function variables(t: Theme): CSSProperties {
  const rgb = [1, 3, 5]
    .map((i) => parseInt(t.accent.slice(i, i + 2), 16) / 255)
    .map((n) => (n <= 0.04045 ? n / 12.92 : Math.pow((n + 0.055) / 1.055, 2.4)))
  const light = rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722
  return {
    '--bg-base': t.base,
    '--surface-glass': 'color-mix(in srgb, ' + t.surface + ' ' + t.opacity + '%, transparent)',
    '--accent-primary': t.accent,
    '--accent-glow': 'color-mix(in srgb, ' + t.accent + ' ' + t.glow + '%, transparent)',
    '--border-subtle': 'color-mix(in srgb, ' + t.accent + ' 13%, #ffffff16)',
    '--blur-strength': t.blur + 'px',
    '--radius-scale': t.radius / 100,
    '--tone': t.surface,
    '--ink': light > 0.3 ? '#060709' : '#fff',
    '--bg': 'var(--bg-base)',
    '--panel': 'var(--surface-glass)',
    '--accent': 'var(--accent-primary)',
    '--focus':
      light < 0.18 ? 'color-mix(in srgb, var(--accent-primary) 52%, white)' : 'var(--accent-primary)',
    '--border': '1px solid var(--border-subtle)',
    '--glow': '0 0 ' + (14 + t.glow * 0.27) + 'px var(--accent-glow)',
  } as CSSProperties
}
