// Light / dark / follow-system theme. The choice is remembered in localStorage (read by the
// tiny script in index.html before first paint, so there is no flash) and in the app's own
// device settings.
export type ThemePref = 'auto' | 'light' | 'dark'
export const THEME_KEY = 'hh-theme'
export const THEME_COLORS = { light: '#e9f0ee', dark: '#141b1d' } as const

export function isDark(pref: ThemePref): boolean {
  if (pref === 'dark') return true
  if (pref === 'light') return false
  try { return matchMedia('(prefers-color-scheme: dark)').matches } catch { return false }
}

export function applyTheme(pref: ThemePref) {
  const mode = isDark(pref) ? 'dark' : 'light'
  const root = document.documentElement
  root.dataset.theme = mode
  root.style.colorScheme = mode
  root.style.background = THEME_COLORS[mode]
  let m = document.querySelector('meta[name="theme-color"]')
  if (!m) { m = document.createElement('meta'); m.setAttribute('name', 'theme-color'); document.head.appendChild(m) }
  m.removeAttribute('media')
  m.setAttribute('content', THEME_COLORS[mode])
  try { localStorage.setItem(THEME_KEY, pref) } catch { /* private mode: fine */ }
}

export const nextPref = (p: ThemePref): ThemePref => (p === 'auto' ? 'light' : p === 'light' ? 'dark' : 'auto')
export const PREF_LABEL: Record<ThemePref, string> = { auto: 'לפי המכשיר', light: 'בהיר', dark: 'כהה' }
