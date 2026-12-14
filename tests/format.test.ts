import { describe, expect, it } from 'vitest'
import {
  ALBUM_RETENTION_DAYS,
  formatShortExpiryDate,
  getAlbumRetentionInfo,
} from '../src/lib/format'

describe('album 30-day retention helpers', () => {
  it('uses explicit expiresAt when provided and flags expiring soon within 7 days', () => {
    const nowMs = Date.parse('2026-12-20T00:00:00.000Z')

    const fresh = getAlbumRetentionInfo(
      '2026-12-14T12:00:00.000Z',
      '2027-01-13T12:00:00.000Z',
      nowMs,
    )
    expect(fresh).not.toBeNull()
    expect(fresh?.daysLeft).toBe(25)
    expect(fresh?.isExpiringSoon).toBe(false)

    const expiringSoon = getAlbumRetentionInfo(
      '2026-11-24T00:00:00.000Z',
      '2026-12-24T00:00:00.000Z',
      nowMs,
    )
    expect(expiringSoon).not.toBeNull()
    expect(expiringSoon?.daysLeft).toBe(4)
    expect(expiringSoon?.isExpiringSoon).toBe(true)
  })

  it('falls back to createdAt + 30 days when expiresAt is null', () => {
    const createdAt = '2026-12-14T00:00:00.000Z'
    const nowMs = Date.parse('2026-12-14T00:00:00.000Z')

    const info = getAlbumRetentionInfo(createdAt, null, nowMs)
    expect(info).not.toBeNull()
    expect(info?.daysLeft).toBe(ALBUM_RETENTION_DAYS)
    expect(info?.isExpiringSoon).toBe(false)
    expect(info?.expiresAt.toISOString()).toBe('2027-01-13T00:00:00.000Z')
  })

  it('clamps past expiry to 0 days left and returns null for invalid dates', () => {
    const nowMs = Date.parse('2027-02-01T00:00:00.000Z')
    const expired = getAlbumRetentionInfo('2026-12-01T00:00:00.000Z', '2026-12-31T00:00:00.000Z', nowMs)
    expect(expired?.daysLeft).toBe(0)
    expect(expired?.isExpiringSoon).toBe(true)

    expect(getAlbumRetentionInfo('not-a-date', null, nowMs)).toBeNull()
  })

  it('formats short expiry dates per locale in Asia/Ho_Chi_Minh timezone', () => {
    const iso = '2027-01-13T05:00:00.000Z'
    expect(formatShortExpiryDate(iso, 'vi')).toBe('13/01')
    expect(formatShortExpiryDate(iso, 'en')).toBe('Jan 13')
    expect(formatShortExpiryDate(iso, 'ru')).toBe('13.01')
    expect(formatShortExpiryDate('invalid', 'vi')).toBe('')
  })
})
