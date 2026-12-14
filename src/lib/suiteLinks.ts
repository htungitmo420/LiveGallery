import type { ThemeMode } from '../hooks/useTheme'
import type { Locale } from '../i18n/types'

export type SuiteAppId = 'booth' | 'gallery'

export const DEFAULT_BOOTH_APP_URL = 'https://photobooth-itmo.vercel.app'
export const SUITE_TRANSITION_MS = 230

export interface SuiteLinkOptions {
  locale: Locale
  theme: ThemeMode
  from?: SuiteAppId
  baseUrl?: string
}

const preconnectedOrigins = new Set<string>()

export function buildBoothAppUrl({ locale, theme, from, baseUrl }: SuiteLinkOptions): string {
  const rawBase = (baseUrl ?? import.meta.env.VITE_BOOTH_APP_URL ?? DEFAULT_BOOTH_APP_URL).trim()
  const normalizedBase = rawBase || DEFAULT_BOOTH_APP_URL

  try {
    const parsed = new URL(normalizedBase)
    if (locale !== 'vi') {
      parsed.searchParams.set('lang', locale)
    } else {
      parsed.searchParams.delete('lang')
    }
    if (theme !== 'winter') {
      parsed.searchParams.set('theme', theme)
    } else {
      parsed.searchParams.delete('theme')
    }
    if (from) {
      parsed.searchParams.set('from', from)
    } else {
      parsed.searchParams.delete('from')
    }
    return parsed.toString()
  } catch {
    return DEFAULT_BOOTH_APP_URL
  }
}

export function preconnectSuiteOrigin(url: string): void {
  if (typeof document === 'undefined') return
  try {
    const { origin } = new URL(url)
    if (!origin || preconnectedOrigins.has(origin)) return
    preconnectedOrigins.add(origin)

    const dns = document.createElement('link')
    dns.rel = 'dns-prefetch'
    dns.href = origin
    document.head.appendChild(dns)

    const preconnect = document.createElement('link')
    preconnect.rel = 'preconnect'
    preconnect.href = origin
    preconnect.crossOrigin = 'anonymous'
    document.head.appendChild(preconnect)
  } catch {
    /* Ignore invalid URL. */
  }
}

export function consumeSuiteArrival(expectedFrom: SuiteAppId): boolean {
  if (typeof window === 'undefined') return false
  try {
    const parsed = new URL(window.location.href)
    if (parsed.searchParams.get('from') !== expectedFrom) return false
    parsed.searchParams.delete('from')
    const cleanUrl = `${parsed.pathname}${parsed.search}${parsed.hash}`
    window.history.replaceState(window.history.state, '', cleanUrl)
    return true
  } catch {
    return false
  }
}

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export function isModifiedClick(event: {
  metaKey: boolean
  ctrlKey: boolean
  shiftKey: boolean
  altKey: boolean
  button: number
}): boolean {
  return event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0
}
