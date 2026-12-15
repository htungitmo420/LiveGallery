export const ANALYTICS_EVENT_TYPES = [
  'album_publish',
  'booth_download',
  'album_open',
  'photo_download',
  'save_all',
  'story_export',
  'decor_export',
  'diy_export',
] as const

export type AnalyticsEventType = (typeof ANALYTICS_EVENT_TYPES)[number]
export type AnalyticsSourceApp = 'booth' | 'gallery'
export type AnalyticsRange = '1d' | '7d' | '30d' | 'all'

export interface ValidatedAnalyticsEvent {
  event_type: AnalyticsEventType
  source_app: AnalyticsSourceApp
  share_code: string | null
  frame_id: string | null
  frame_name: string | null
  layout_id: string | null
  filter_id: string | null
  locale: 'vi' | 'en' | 'ru' | null
}

const EVENT_TYPE_SET = new Set<string>(ANALYTICS_EVENT_TYPES)
const SHARE_CODE_PATTERN = /^[a-z0-9_-]{6,64}$/i
const ID_SAFE_PATTERN = /^[a-z0-9_.:-]{1,120}$/i
const LOCALE_SET = new Set<string>(['vi', 'en', 'ru'])

function sanitizeText(raw: unknown, maxLen: number): string | null {
  if (typeof raw !== 'string') return null
  let cleaned = ''
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i)
    if (code >= 0x20 && code !== 0x7f) {
      cleaned += raw[i]
    }
  }
  const trimmed = cleaned.trim().slice(0, maxLen)
  return trimmed ? trimmed : null
}

function sanitizeIdentifier(raw: unknown, maxLen: number): string | null {
  const cleaned = sanitizeText(raw, maxLen)
  if (!cleaned) return null
  return ID_SAFE_PATTERN.test(cleaned) ? cleaned : null
}

export function parseAnalyticsRange(raw: string | null): { range: AnalyticsRange; days: number } {
  const normalized = (raw ?? '').trim().toLowerCase()
  if (normalized === '1d' || normalized === '24h') return { range: '1d', days: 1 }
  if (normalized === '7d') return { range: '7d', days: 7 }
  if (normalized === 'all') return { range: 'all', days: 0 }
  return { range: '30d', days: 30 }
}

export function validateAnalyticsPayload(
  raw: unknown,
): { ok: true; row: ValidatedAnalyticsEvent } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Payload phải là JSON object.' }
  }

  const body = raw as Record<string, unknown>
  const eventType = typeof body.eventType === 'string' ? body.eventType.trim() : ''
  if (!EVENT_TYPE_SET.has(eventType)) {
    return { ok: false, error: 'Loại sự kiện không hợp lệ.' }
  }

  const sourceApp = typeof body.sourceApp === 'string' ? body.sourceApp.trim() : ''
  if (sourceApp !== 'booth' && sourceApp !== 'gallery') {
    return { ok: false, error: 'Nguồn ứng dụng không hợp lệ.' }
  }

  const rawShareCode = sanitizeText(body.shareCode, 64)
  const shareCode = rawShareCode && SHARE_CODE_PATTERN.test(rawShareCode)
    ? rawShareCode.toLowerCase()
    : null

  const rawLocale = typeof body.locale === 'string' ? body.locale.trim().toLowerCase() : ''
  const locale = LOCALE_SET.has(rawLocale) ? (rawLocale as 'vi' | 'en' | 'ru') : null

  return {
    ok: true,
    row: {
      event_type: eventType as AnalyticsEventType,
      source_app: sourceApp,
      share_code: shareCode,
      frame_id: sanitizeIdentifier(body.frameId, 120),
      frame_name: sanitizeText(body.frameName, 120),
      layout_id: sanitizeIdentifier(body.layoutId, 32),
      filter_id: sanitizeIdentifier(body.filterId, 32),
      locale,
    },
  }
}

export function constantTimeStringEqual(a: string, b: string): boolean {
  const encoder = new TextEncoder()
  const aBytes = encoder.encode(a)
  const bBytes = encoder.encode(b)
  if (aBytes.length !== bBytes.length) return false
  let diff = 0
  for (let i = 0; i < aBytes.length; i += 1) {
    diff |= aBytes[i] ^ bBytes[i]
  }
  return diff === 0
}
