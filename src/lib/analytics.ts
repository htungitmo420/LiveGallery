import type { BeforeSendEvent } from '@vercel/analytics'
import type { Locale } from '../i18n/types'
import { getManifestEndpoint } from './gallery/client'

const ALBUM_PATH_PATTERN = /^\/i\/[^/]+\/?$/i

/**
 * Redacts private album share codes (/i/<shareCode>) before sending pageviews
 * to Vercel Analytics so guest album URLs never leak into analytics dashboards.
 */
export function redactAnalyticsEvent(event: BeforeSendEvent): BeforeSendEvent {
  try {
    const parsed = new URL(event.url)
    if (ALBUM_PATH_PATTERN.test(parsed.pathname)) {
      parsed.pathname = '/i/[album]'
      parsed.search = ''
      parsed.hash = ''
      return { ...event, url: parsed.toString() }
    }
    return event
  } catch {
    return event
  }
}

export type GalleryAnalyticsEventType =
  | 'album_open'
  | 'photo_download'
  | 'save_all'
  | 'story_export'
  | 'decor_export'
  | 'diy_export'

export type AnalyticsRange = '1d' | '7d' | '30d' | 'all'

export interface TrackGalleryEventPayload {
  eventType: GalleryAnalyticsEventType
  shareCode?: string
  frameId?: string
  frameName?: string
  layoutId?: string
  filterId?: string
  locale?: Locale
}

export interface AnalyticsOverview {
  publishedAlbums: number
  activeAlbums: number
  totalAssets: number
  activeStorageBytes: number
  albumPublishes: number
  boothDownloads: number
  albumOpens: number
  photoDownloads: number
  saveAllCount: number
  storyExports: number
  decorExports: number
  diyExports: number
}

export interface AnalyticsFrameRank {
  frameId: string
  frameName: string
  category: string
  layoutId: string
  count: number
}

export interface AnalyticsBreakdownItem {
  id: string
  count: number
}

export interface AnalyticsTimelinePoint {
  bucket: string
  albums: number
  opens: number
  downloads: number
  stories: number
}

export interface EventAnalyticsSummary {
  range: AnalyticsRange
  windowDays: number | null
  generatedAt: string
  authProtected: boolean
  overview: AnalyticsOverview
  topFrames: AnalyticsFrameRank[]
  layouts: AnalyticsBreakdownItem[]
  filters: AnalyticsBreakdownItem[]
  locales: AnalyticsBreakdownItem[]
  timeline: AnalyticsTimelinePoint[]
}

export interface DerivedAnalyticsMetrics {
  totalRolls: number
  totalGalleryDownloads: number
  downloadRatePct: number | null
  storyRatePct: number | null
  opensPerAlbum: number | null
}

export class AnalyticsAuthError extends Error {
  readonly authRequired = true
  constructor(message: string) {
    super(message)
    this.name = 'AnalyticsAuthError'
  }
}

const OPEN_TRACK_PREFIX = 'livegallery-tracked-open:'

export function getAnalyticsEndpoint(): string {
  const explicit = import.meta.env.VITE_ANALYTICS_API_URL?.trim()
  if (explicit) return explicit.replace(/\/$/, '')

  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim()
  if (supabaseUrl) {
    return `${supabaseUrl.replace(/\/$/, '')}/functions/v1/event-analytics`
  }

  const manifestUrl = getManifestEndpoint()
  if (manifestUrl) {
    try {
      const origin = new URL(manifestUrl).origin
      return `${origin}/functions/v1/event-analytics`
    } catch {
      return ''
    }
  }

  return ''
}

export function trackGalleryEvent(payload: TrackGalleryEventPayload): void {
  const endpoint = getAnalyticsEndpoint()
  if (!endpoint || typeof fetch !== 'function') return

  const body = JSON.stringify({
    sourceApp: 'gallery',
    ...payload,
  })

  void fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
    keepalive: true,
  }).catch(() => undefined)
}

export function trackAlbumOpenOnce(shareCode: string, locale: Locale): void {
  const normalized = shareCode.trim().toLowerCase()
  if (!normalized) return

  const key = `${OPEN_TRACK_PREFIX}${normalized}`
  try {
    if (typeof sessionStorage !== 'undefined') {
      if (sessionStorage.getItem(key) === '1') return
      sessionStorage.setItem(key, '1')
    }
  } catch {
    /* Ignore private-browsing storage limits. */
  }

  trackGalleryEvent({
    eventType: 'album_open',
    shareCode: normalized,
    locale,
  })
}

export async function fetchEventAnalytics({
  range,
  passcode,
  bypassCache = false,
  signal,
}: {
  range: AnalyticsRange
  passcode?: string
  bypassCache?: boolean
  signal?: AbortSignal
}): Promise<EventAnalyticsSummary> {
  const endpoint = getAnalyticsEndpoint()
  if (!endpoint) {
    throw new Error('ITMOment Gallery chưa được kết nối với máy chủ album.')
  }

  const query = new URLSearchParams({ range })
  if (bypassCache) query.set('fresh', '1')

  const headers: Record<string, string> = { Accept: 'application/json' }
  const cleanKey = passcode?.trim()
  if (cleanKey) {
    headers['x-analytics-key'] = cleanKey
  }

  const response = await fetch(`${endpoint}?${query.toString()}`, {
    method: 'GET',
    headers,
    cache: 'no-store',
    signal,
  })

  const payload = (await response.json().catch(() => ({}))) as Partial<EventAnalyticsSummary> & {
    error?: string
    authRequired?: boolean
  }

  if (response.status === 401 || payload.authRequired) {
    throw new AnalyticsAuthError(payload.error || 'Cần mã truy cập để xem bảng thống kê.')
  }

  if (!response.ok || !payload.overview) {
    throw new Error(payload.error || 'Không thể tải số liệu thống kê lúc này.')
  }

  return {
    range: payload.range ?? range,
    windowDays: payload.windowDays ?? null,
    generatedAt: payload.generatedAt ?? new Date().toISOString(),
    authProtected: Boolean(payload.authProtected),
    overview: payload.overview,
    topFrames: Array.isArray(payload.topFrames) ? payload.topFrames : [],
    layouts: Array.isArray(payload.layouts) ? payload.layouts : [],
    filters: Array.isArray(payload.filters) ? payload.filters : [],
    locales: Array.isArray(payload.locales) ? payload.locales : [],
    timeline: Array.isArray(payload.timeline) ? payload.timeline : [],
  }
}

export function computeAnalyticsMetrics(overview: AnalyticsOverview): DerivedAnalyticsMetrics {
  const totalRolls = overview.publishedAlbums + overview.boothDownloads
  const totalGalleryDownloads = overview.photoDownloads + overview.saveAllCount + overview.decorExports
  const downloadRatePct = overview.albumOpens > 0
    ? Math.min(100, Math.round((totalGalleryDownloads / overview.albumOpens) * 1000) / 10)
    : null
  const storyRatePct = overview.albumOpens > 0
    ? Math.min(100, Math.round((overview.storyExports / overview.albumOpens) * 1000) / 10)
    : null
  const opensPerAlbum = overview.publishedAlbums > 0
    ? Math.round((overview.albumOpens / overview.publishedAlbums) * 10) / 10
    : null

  return {
    totalRolls,
    totalGalleryDownloads,
    downloadRatePct,
    storyRatePct,
    opensPerAlbum,
  }
}

export function formatStorageBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB'
  const mb = bytes / (1024 * 1024)
  if (mb < 1024) return `${mb >= 100 ? Math.round(mb) : mb.toFixed(1)} MB`
  return `${(mb / 1024).toFixed(2)} GB`
}

export function buildAnalyticsRecapText(
  summary: EventAnalyticsSummary,
  rangeLabel: string,
): string {
  const metrics = computeAnalyticsMetrics(summary.overview)
  const topFrame = summary.topFrames[0]
  const lines = [
    `ITMOment · Event Analytics (${rangeLabel})`,
    `- Cuộn phim QR đã tạo: ${summary.overview.publishedAlbums} (Tổng lượt chụp & tải Booth: ${metrics.totalRolls})`,
    `- Lượt mở album (quét QR): ${summary.overview.albumOpens}${metrics.opensPerAlbum !== null ? ` (~${metrics.opensPerAlbum} lượt/album)` : ''}`,
    `- Lượt tải ảnh Gallery: ${metrics.totalGalleryDownloads}${metrics.downloadRatePct !== null ? ` (${metrics.downloadRatePct}% tỷ lệ tải)` : ''} [Tải lẻ: ${summary.overview.photoDownloads}, Tải tất cả: ${summary.overview.saveAllCount}, Trang trí: ${summary.overview.decorExports}]`,
    `- Xuất Story MP4: ${summary.overview.storyExports}${metrics.storyRatePct !== null ? ` (${metrics.storyRatePct}% tỷ lệ xuất Story)` : ''}`,
    `- Tự ghép ảnh DIY: ${summary.overview.diyExports}`,
    `- Dung lượng R2 đang lưu: ${formatStorageBytes(summary.overview.activeStorageBytes)} (${summary.overview.activeAlbums} album đang hoạt động)`,
  ]
  if (topFrame) {
    lines.push(`- Khung ảnh yêu thích nhất: ${topFrame.frameName} (${topFrame.count} lượt)`)
  }
  return lines.join('\n')
}

function escapeCsvCell(value: string | number): string {
  const text = String(value)
  if (/[",\n\r]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`
  }
  return text
}

export function buildAnalyticsCsv(summary: EventAnalyticsSummary): string {
  const metrics = computeAnalyticsMetrics(summary.overview)
  const rows: Array<Array<string | number>> = [
    ['Section', 'Key', 'Value'],
    ['Overview', 'Range', summary.range],
    ['Overview', 'GeneratedAt', summary.generatedAt],
    ['Overview', 'PublishedAlbums', summary.overview.publishedAlbums],
    ['Overview', 'BoothDownloads', summary.overview.boothDownloads],
    ['Overview', 'TotalRolls', metrics.totalRolls],
    ['Overview', 'ActiveAlbums', summary.overview.activeAlbums],
    ['Overview', 'AlbumOpens', summary.overview.albumOpens],
    ['Overview', 'PhotoDownloads', summary.overview.photoDownloads],
    ['Overview', 'SaveAllCount', summary.overview.saveAllCount],
    ['Overview', 'DecorExports', summary.overview.decorExports],
    ['Overview', 'TotalGalleryDownloads', metrics.totalGalleryDownloads],
    ['Overview', 'DownloadRatePct', metrics.downloadRatePct ?? ''],
    ['Overview', 'StoryExports', summary.overview.storyExports],
    ['Overview', 'StoryRatePct', metrics.storyRatePct ?? ''],
    ['Overview', 'DiyExports', summary.overview.diyExports],
    ['Overview', 'ActiveStorageBytes', summary.overview.activeStorageBytes],
    [],
    ['TopFrames', 'FrameName', 'Count'],
    ...summary.topFrames.map((frame) => ['TopFrames', frame.frameName, frame.count]),
    [],
    ['Timeline', 'Bucket', 'Albums', 'Opens', 'Downloads', 'Stories'],
    ...summary.timeline.map((point) => [
      'Timeline',
      point.bucket,
      point.albums,
      point.opens,
      point.downloads,
      point.stories,
    ]),
  ]

  return `\uFEFF${rows.map((row) => row.map(escapeCsvCell).join(',')).join('\r\n')}`
}
