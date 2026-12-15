import { describe, expect, it } from 'vitest'
import {
  buildAnalyticsCsv,
  buildAnalyticsRecapText,
  computeAnalyticsMetrics,
  formatStorageBytes,
  type EventAnalyticsSummary,
} from '../src/lib/analytics'
import {
  constantTimeStringEqual,
  parseAnalyticsRange,
  validateAnalyticsPayload,
} from '../supabase/functions/event-analytics/validation'

describe('event-analytics Edge Function validation', () => {
  it('accepts valid booth and gallery event payloads and normalizes fields', () => {
    const result = validateAnalyticsPayload({
      eventType: 'album_publish',
      sourceApp: 'booth',
      shareCode: '  AbC_12345  ',
      frameId: '20-10-floral-01',
      frameName: '  Hoa 20/10\u0007  ',
      layoutId: 'strip4',
      filterId: 'vintage',
      locale: 'VI',
    })

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.row).toEqual({
        event_type: 'album_publish',
        source_app: 'booth',
        share_code: 'abc_12345',
        frame_id: '20-10-floral-01',
        frame_name: 'Hoa 20/10',
        layout_id: 'strip4',
        filter_id: 'vintage',
        locale: 'vi',
      })
    }
  })

  it('rejects unknown event types, invalid source apps, and non-object bodies', () => {
    expect(validateAnalyticsPayload(null).ok).toBe(false)
    expect(validateAnalyticsPayload([]).ok).toBe(false)
    expect(validateAnalyticsPayload({ eventType: 'drop_table', sourceApp: 'gallery' }).ok).toBe(false)
    expect(validateAnalyticsPayload({ eventType: 'album_open', sourceApp: 'unknown' }).ok).toBe(false)
  })

  it('strips invalid identifiers and unsafe share codes instead of failing valid events', () => {
    const result = validateAnalyticsPayload({
      eventType: 'photo_download',
      sourceApp: 'gallery',
      shareCode: 'bad code!',
      frameId: '../../etc/passwd',
      locale: 'fr',
    })

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.row.share_code).toBeNull()
      expect(result.row.frame_id).toBeNull()
      expect(result.row.locale).toBeNull()
    }
  })

  it('parses range query parameters safely', () => {
    expect(parseAnalyticsRange('1d')).toEqual({ range: '1d', days: 1 })
    expect(parseAnalyticsRange('24h')).toEqual({ range: '1d', days: 1 })
    expect(parseAnalyticsRange('7d')).toEqual({ range: '7d', days: 7 })
    expect(parseAnalyticsRange('all')).toEqual({ range: 'all', days: 0 })
    expect(parseAnalyticsRange('invalid')).toEqual({ range: '30d', days: 30 })
  })

  it('compares passcodes in constant time', () => {
    expect(constantTimeStringEqual('itmo-2026', 'itmo-2026')).toBe(true)
    expect(constantTimeStringEqual('itmo-2026', 'itmo-2025')).toBe(false)
    expect(constantTimeStringEqual('short', 'longer')).toBe(false)
  })
})

describe('analytics summary metrics and export helpers', () => {
  const sampleSummary: EventAnalyticsSummary = {
    range: '30d',
    windowDays: 30,
    generatedAt: '2026-12-15T12:00:00.000Z',
    authProtected: false,
    overview: {
      publishedAlbums: 40,
      activeAlbums: 38,
      totalAssets: 240,
      activeStorageBytes: 512 * 1024 * 1024,
      albumPublishes: 40,
      boothDownloads: 10,
      albumOpens: 120,
      photoDownloads: 60,
      saveAllCount: 24,
      storyExports: 18,
      decorExports: 6,
      diyExports: 14,
    },
    topFrames: [
      {
        frameId: '20-10-rose',
        frameName: 'Hoa Hồng 20/10',
        category: '20-10',
        layoutId: 'strip4',
        count: 25,
      },
    ],
    layouts: [{ id: 'strip4', count: 35 }],
    filters: [{ id: 'vintage', count: 20 }],
    locales: [{ id: 'vi', count: 95 }],
    timeline: [
      { bucket: '2026-12-15', albums: 12, opens: 40, downloads: 30, stories: 7 },
    ],
  }

  it('computes download rate, story rate, and opens per album', () => {
    const metrics = computeAnalyticsMetrics(sampleSummary.overview)
    expect(metrics.totalRolls).toBe(50)
    expect(metrics.totalGalleryDownloads).toBe(90)
    expect(metrics.downloadRatePct).toBe(75)
    expect(metrics.storyRatePct).toBe(15)
    expect(metrics.opensPerAlbum).toBe(3)
  })

  it('handles zero opens gracefully without NaN', () => {
    const metrics = computeAnalyticsMetrics({
      ...sampleSummary.overview,
      publishedAlbums: 0,
      albumOpens: 0,
    })
    expect(metrics.downloadRatePct).toBeNull()
    expect(metrics.storyRatePct).toBeNull()
    expect(metrics.opensPerAlbum).toBeNull()
  })

  it('formats storage bytes and builds recap text & CSV', () => {
    expect(formatStorageBytes(0)).toBe('0 MB')
    expect(formatStorageBytes(512 * 1024 * 1024)).toBe('512 MB')
    expect(formatStorageBytes(1.5 * 1024 * 1024 * 1024)).toBe('1.50 GB')

    const recap = buildAnalyticsRecapText(sampleSummary, '30 ngày')
    expect(recap).toContain('Cuộn phim QR đã tạo: 40')
    expect(recap).toContain('75% tỷ lệ tải')
    expect(recap).toContain('Hoa Hồng 20/10 (25 lượt)')

    const csv = buildAnalyticsCsv(sampleSummary)
    expect(csv.startsWith('\uFEFFSection,Key,Value')).toBe(true)
    expect(csv).toContain('TopFrames,Hoa Hồng 20/10,25')
    expect(csv).toContain('Timeline,2026-12-15,12,40,30,7')
  })
})
