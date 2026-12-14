import { getIntlLocaleTag, type Locale } from '../i18n/core'

export const ALBUM_RETENTION_DAYS = 30
export const EXPIRING_SOON_THRESHOLD_DAYS = 7
const DAY_MS = 86_400_000

export interface AlbumRetentionInfo {
  expiresAt: Date
  daysLeft: number
  isExpiringSoon: boolean
}

export function padFrame(value: number): string {
  return String(value).padStart(2, '0')
}

export function formatAlbumDate(value: string, locale: Locale = 'vi'): string {
  return new Intl.DateTimeFormat(getIntlLocaleTag(locale), {
    dateStyle: 'long',
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(new Date(value))
}

export function getAlbumRetentionInfo(
  createdAt: string,
  expiresAt: string | null,
  nowMs: number = Date.now(),
): AlbumRetentionInfo | null {
  let targetMs = Number.NaN

  if (expiresAt) {
    targetMs = Date.parse(expiresAt)
  }
  if (Number.isNaN(targetMs) && createdAt) {
    const createdMs = Date.parse(createdAt)
    if (!Number.isNaN(createdMs)) {
      targetMs = createdMs + ALBUM_RETENTION_DAYS * DAY_MS
    }
  }
  if (Number.isNaN(targetMs)) {
    return null
  }

  const daysLeft = Math.max(0, Math.ceil((targetMs - nowMs) / DAY_MS))
  return {
    expiresAt: new Date(targetMs),
    daysLeft,
    isExpiringSoon: daysLeft <= EXPIRING_SOON_THRESHOLD_DAYS,
  }
}

export function formatShortExpiryDate(value: Date | string, locale: Locale = 'vi'): string {
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return ''

  if (locale === 'en') {
    return new Intl.DateTimeFormat(getIntlLocaleTag(locale), {
      month: 'short',
      day: 'numeric',
      timeZone: 'Asia/Ho_Chi_Minh',
    }).format(date)
  }

  const parts = new Intl.DateTimeFormat(getIntlLocaleTag(locale), {
    day: '2-digit',
    month: '2-digit',
    timeZone: 'Asia/Ho_Chi_Minh',
  }).formatToParts(date)
  const day = parts.find((part) => part.type === 'day')?.value
  const month = parts.find((part) => part.type === 'month')?.value
  if (day && month) {
    return locale === 'ru' ? `${day}.${month}` : `${day}/${month}`
  }

  return new Intl.DateTimeFormat(getIntlLocaleTag(locale), {
    day: '2-digit',
    month: '2-digit',
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(date)
}

export function formatRecentOpenedAt(value: string, locale: Locale = 'vi'): string {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat(getIntlLocaleTag(locale), {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(date)
}
