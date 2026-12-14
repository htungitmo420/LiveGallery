import { useCallback, useEffect, useState } from 'react'

export type ThemeMode = 'winter' | 'dark' | 'light'

const THEME_STORAGE_KEY = 'khoanhkhac-theme'
const THEME_CYCLE: readonly ThemeMode[] = ['winter', 'dark', 'light']
const THEME_COLORS: Record<ThemeMode, string> = {
  winter: '#15181e',
  dark: '#11100f',
  light: '#f3efe6',
}

function isThemeMode(value: unknown): value is ThemeMode {
  return value === 'winter' || value === 'dark' || value === 'light'
}

function getInitialTheme(): ThemeMode {
  try {
    const queryTheme = new URLSearchParams(window.location.search).get('theme')
    if (isThemeMode(queryTheme)) return queryTheme
  } catch {
    /* Ignore malformed query string. */
  }
  try {
    const domTheme = document.documentElement.dataset.theme
    if (isThemeMode(domTheme)) return domTheme
    const stored = localStorage.getItem(THEME_STORAGE_KEY)
    if (isThemeMode(stored)) return stored
  } catch {
    /* Storage may be unavailable in restricted contexts. */
  }
  return 'winter'
}

export function useTheme(): [ThemeMode, () => void] {
  const [theme, setTheme] = useState<ThemeMode>(getInitialTheme)

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    const meta = document.querySelector('meta[name="theme-color"]')
    if (meta) meta.setAttribute('content', THEME_COLORS[theme])
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme)
    } catch {
      /* Storage may be unavailable in private browsing. */
    }
  }, [theme])

  const toggle = useCallback(() => {
    setTheme((current) => {
      const idx = THEME_CYCLE.indexOf(current)
      return THEME_CYCLE[(idx + 1) % THEME_CYCLE.length]
    })
  }, [])

  return [theme, toggle]
}
