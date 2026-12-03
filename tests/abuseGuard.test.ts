import { describe, expect, it } from 'vitest'
import {
  ABUSE_POINTS,
  AbuseGuard,
  FreshBypassGuard,
  NegativeCache,
  formatBlockMessage,
} from '../supabase/functions/_shared/abuse-guard'

describe('AbuseGuard escalation, decay, and memory bounds', () => {
  it('escalates blocks strictly: Strike 1 = 60s, Strike 2 = 5 min (300s), Strike 3+ = 1 hour (3600s)', () => {
    let now = 1_700_000_000_000
    const guard = new AbuseGuard({ now: () => now })
    const attacker = 'bot-ip-hash-1'

    // 4 invalid publish requests = 12 points (< 15), not blocked yet
    for (let i = 0; i < 4; i += 1) {
      const r = guard.recordViolation(attacker, ABUSE_POINTS.INVALID_PUBLISH_REQUEST)
      expect(r.blocked).toBe(false)
      expect(r.strikes).toBe(0)
    }

    // 5th invalid request reaches 15 -> Strike 1: 60s block
    const strike1 = guard.recordViolation(attacker, ABUSE_POINTS.INVALID_PUBLISH_REQUEST)
    expect(strike1.blocked).toBe(true)
    expect(strike1.triggeredBlock).toBe(true)
    expect(strike1.strikes).toBe(1)
    expect(strike1.retryAfterSeconds).toBe(60)
    expect(formatBlockMessage(strike1.retryAfterSeconds)).toContain('1 phút')

    // Still blocked 30s later
    now += 30_000
    const midBlock = guard.check(attacker)
    expect(midBlock.blocked).toBe(true)
    expect(midBlock.retryAfterSeconds).toBe(30)

    // Unblocked after 60s
    now += 30_000
    expect(guard.check(attacker).blocked).toBe(false)

    // Bot returns and spams again -> Strike 2: 5 minutes (300s)
    let strike2 = guard.recordViolation(attacker, ABUSE_POINTS.INVALID_PUBLISH_REQUEST)
    for (let i = 0; i < 4; i += 1) {
      strike2 = guard.recordViolation(attacker, ABUSE_POINTS.INVALID_PUBLISH_REQUEST)
    }
    expect(strike2.blocked).toBe(true)
    expect(strike2.strikes).toBe(2)
    expect(strike2.retryAfterSeconds).toBe(300)
    expect(formatBlockMessage(strike2.retryAfterSeconds)).toContain('5 phút')

    // Unblocked after 5 minutes
    now += 300_000
    expect(guard.check(attacker).blocked).toBe(false)

    // Bot returns a 3rd time -> Strike 3: 1 hour (3600s)
    let strike3 = guard.recordViolation(attacker, ABUSE_POINTS.INVALID_PUBLISH_REQUEST)
    for (let i = 0; i < 4; i += 1) {
      strike3 = guard.recordViolation(attacker, ABUSE_POINTS.INVALID_PUBLISH_REQUEST)
    }
    expect(strike3.blocked).toBe(true)
    expect(strike3.strikes).toBe(3)
    expect(strike3.retryAfterSeconds).toBe(3600)
    expect(formatBlockMessage(strike3.retryAfterSeconds)).toContain('1 giờ')

    // Strike 4 stays capped at 1 hour
    now += 3600_000
    let strike4 = guard.recordViolation(attacker, ABUSE_POINTS.INVALID_PUBLISH_REQUEST)
    for (let i = 0; i < 4; i += 1) {
      strike4 = guard.recordViolation(attacker, ABUSE_POINTS.INVALID_PUBLISH_REQUEST)
    }
    expect(strike4.strikes).toBe(4)
    expect(strike4.retryAfterSeconds).toBe(3600)
  })

  it('decays occasional human typos to 0 and resets strikes after 2 clean hours', () => {
    let now = 1_700_000_000_000
    const guard = new AbuseGuard({ now: () => now })
    const guestWifi = 'venue-wifi-shared-ip'

    // Guest mistypes 3 album codes (+6 points)
    for (let i = 0; i < 3; i += 1) {
      expect(guard.recordViolation(guestWifi, ABUSE_POINTS.MANIFEST_NOT_FOUND_OR_INVALID).blocked).toBe(false)
    }
    expect(guard.check(guestWifi).score).toBe(6)

    // 2 minutes later (120s * 0.05 pts/s = 6 pts decayed) -> score back to 0!
    now += 120_000
    expect(guard.check(guestWifi).score).toBe(0)

    // Even if a strike happened once, 2 clean hours after block ends resets strikes to 0
    for (let i = 0; i < 5; i += 1) {
      guard.recordViolation(guestWifi, ABUSE_POINTS.INVALID_PUBLISH_REQUEST)
    }
    expect(guard.check(guestWifi).strikes).toBe(1)

    now += 60_000 + 2 * 60 * 60 * 1000 // block ended + 2 hours clean
    const recovered = guard.check(guestWifi)
    expect(recovered.blocked).toBe(false)
    expect(recovered.strikes).toBe(0)
  })

  it('allows 100 sequential QRs + 5 concurrent kiosks on the same IP with zero false positives', () => {
    let now = 1_700_000_000_000
    const guard = new AbuseGuard({ now: () => now })
    const boothIp = 'event-booth-ip'

    // 100 sequential QRs over 1 hour (36s apart), each completing in 2.5s
    for (let i = 1; i <= 100; i += 1) {
      expect(guard.check(boothIp).blocked).toBe(false)
      const initRes = guard.recordDraftInit(boothIp, `album-${i}`)
      expect(initRes.blocked).toBe(false)
      expect(initRes.score).toBe(0)
      now += 2_500
      guard.markDraftSettled(boothIp, `album-${i}`)
      now += 33_500
    }

    // 5 concurrent kiosks on the same Wi-Fi clicking Create QR at the exact same second
    for (let k = 1; k <= 5; k += 1) {
      const initRes = guard.recordDraftInit(boothIp, `burst-${k}`)
      expect(initRes.blocked).toBe(false)
      expect(initRes.score).toBe(0)
    }
    now += 3_000
    for (let k = 1; k <= 5; k += 1) {
      guard.markDraftSettled(boothIp, `burst-${k}`)
    }
    expect(guard.check(boothIp).score).toBe(0)
    expect(guard.check(boothIp).blocked).toBe(false)
  })

  it('catches and blocks ghost-draft init spam on album-publish', () => {
    let now = 1_700_000_000_000
    const guard = new AbuseGuard({ now: () => now })
    const spammer = 'ghost-init-bot'

    let allowedBeforeBlock = 0
    let blockedCount = 0

    // Bot sends 100 init requests in rapid succession without ever completing or aborting
    for (let i = 1; i <= 100; i += 1) {
      now += 100
      if (guard.check(spammer).blocked) {
        blockedCount += 1
        continue
      }
      const res = guard.recordDraftInit(spammer, `ghost-${i}`)
      if (res.blocked) {
        blockedCount += 1
      } else {
        allowedBeforeBlock += 1
      }
    }

    // Only 6 grace + 3 penalized drafts pass before score hits 16 >= 15 -> 90%+ blocked!
    // 90 subsequent iterations * 100ms = 9s elapsed during the 60s block -> 51s remaining.
    expect(allowedBeforeBlock).toBeLessThanOrEqual(10)
    expect(blockedCount).toBeGreaterThanOrEqual(90)
    expect(guard.check(spammer).strikes).toBe(1)
    expect(guard.check(spammer).retryAfterSeconds).toBe(51)
  })

  it('blocks 99%+ of 1,000 random 404 scan requests while keeping 200 shared-Wi-Fi real guests unblocked', () => {
    let now = 1_700_000_000_000
    const guard = new AbuseGuard({ now: () => now })
    const negCache = new NegativeCache({ ttlMs: 30_000, maxEntries: 250, now: () => now })

    // 1. 200 legitimate guests on shared event Wi-Fi opening valid albums (plus 3 random typos)
    const venueIp = 'venue-200-guests-ip'
    let venueBlocked = 0
    for (let g = 0; g < 200; g += 1) {
      if (guard.check(venueIp).blocked) venueBlocked += 1
      if (g === 40 || g === 110 || g === 170) {
        guard.recordViolation(venueIp, ABUSE_POINTS.MANIFEST_NOT_FOUND_OR_INVALID)
      }
      now += 50
    }
    expect(venueBlocked).toBe(0)
    expect(guard.check(venueIp).blocked).toBe(false)

    // 2. Bot spraying 1,000 random 404 codes in 10 seconds
    const botIp = 'scanner-bot-ip'
    let dbQueriesHit = 0
    let botBlocked = 0

    for (let i = 0; i < 1000; i += 1) {
      now += 10
      if (guard.check(botIp).blocked) {
        botBlocked += 1
        continue
      }
      const code = `rand_${i % 200}`
      if (!negCache.has(code)) {
        dbQueriesHit += 1
        negCache.set(code)
      }
      const penalty = guard.recordViolation(botIp, ABUSE_POINTS.MANIFEST_NOT_FOUND_OR_INVALID)
      if (penalty.blocked) botBlocked += 1
    }

    // Score threshold 15 at +2 per 404 => bot hits 16 on request #8; 992/1000 requests never touch DB!
    expect(dbQueriesHit).toBe(8)
    expect(botBlocked).toBe(993)
    expect(guard.check(botIp).strikes).toBe(1)
  })

  it('throttles &fresh=1 cache-busting attacks and protects DB with 30s cooldown', () => {
    let now = 1_700_000_000_000
    const guard = new AbuseGuard({ now: () => now })
    const freshGuard = new FreshBypassGuard({ cooldownMs: 30_000, now: () => now })
    const attacker = 'fresh-buster-ip'
    const albumCode = '0585727bd47c'

    let dbRefreshes = 0
    let blockedRequests = 0

    for (let i = 0; i < 500; i += 1) {
      now += 20
      if (guard.check(attacker).blocked) {
        blockedRequests += 1
        continue
      }
      if (freshGuard.allow(albumCode)) {
        dbRefreshes += 1
      } else {
        const res = guard.recordViolation(attacker, ABUSE_POINTS.FRESH_CACHE_ABUSE)
        if (res.blocked) blockedRequests += 1
      }
    }

    // Only 1 DB refresh allowed in 10s window; abusive retries hit Strike 1 -> 494/500 (98.8%) blocked!
    expect(dbRefreshes).toBe(1)
    expect(blockedRequests).toBe(494)
    expect(guard.check(attacker).strikes).toBe(1)
  })

  it('bounds memory strictly under distributed 5,000-IP flood', () => {
    const guard = new AbuseGuard({ maxTrackedClients: 2000 })
    const negCache = new NegativeCache({ maxEntries: 250 })

    for (let i = 0; i < 5000; i += 1) {
      guard.recordViolation(`ip-${i}`, ABUSE_POINTS.MANIFEST_NOT_FOUND_OR_INVALID)
      negCache.set(`missing-${i}`)
    }

    expect(guard.size).toBe(2000)
    expect(negCache.size).toBe(250)
  })
})
