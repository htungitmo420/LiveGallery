export const ABUSE_POINTS = {
  INVALID_PUBLISH_REQUEST: 3,
  GHOST_DRAFT: 4,
  MANIFEST_NOT_FOUND_OR_INVALID: 2,
  FRESH_CACHE_ABUSE: 3,
} as const

export const DEFAULT_BLOCK_DURATIONS_MS = [
  60 * 1000, // Strike 1: 1 minute
  5 * 60 * 1000, // Strike 2: 5 minutes
  60 * 60 * 1000, // Strike 3+: 1 hour
] as const

export interface AbuseGuardOptions {
  threshold?: number
  blockDurationsMs?: readonly number[]
  scoreDecayPerSecond?: number
  strikeResetAfterCleanMs?: number
  maxTrackedClients?: number
  staleDraftMs?: number
  draftRetentionMs?: number
  maxConcurrentGraceDrafts?: number
  now?: () => number
}

export interface AbuseCheckResult {
  blocked: boolean
  retryAfterSeconds: number
  strikes: number
  score: number
}

export interface AbuseRecordResult extends AbuseCheckResult {
  triggeredBlock: boolean
}

interface PendingDraftEntry {
  createdAt: number
  penalizedAsStale: boolean
}

interface ClientAbuseState {
  score: number
  lastUpdatedAt: number
  strikes: number
  blockedUntil: number
  lastBlockEndedAt: number
  pendingDrafts: Map<string, PendingDraftEntry>
}

export class AbuseGuard {
  private readonly threshold: number
  private readonly blockDurationsMs: readonly number[]
  private readonly scoreDecayPerSecond: number
  private readonly strikeResetAfterCleanMs: number
  private readonly maxTrackedClients: number
  private readonly staleDraftMs: number
  private readonly draftRetentionMs: number
  private readonly maxConcurrentGraceDrafts: number
  private readonly nowFn: () => number
  private readonly clients = new Map<string, ClientAbuseState>()

  constructor(options: AbuseGuardOptions = {}) {
    this.threshold = Math.max(1, options.threshold ?? 15)
    this.blockDurationsMs = options.blockDurationsMs && options.blockDurationsMs.length > 0
      ? options.blockDurationsMs
      : DEFAULT_BLOCK_DURATIONS_MS
    this.scoreDecayPerSecond = Math.max(0, options.scoreDecayPerSecond ?? 1 / 20)
    this.strikeResetAfterCleanMs = Math.max(60_000, options.strikeResetAfterCleanMs ?? 2 * 60 * 60 * 1000)
    this.maxTrackedClients = Math.max(16, options.maxTrackedClients ?? 2000)
    this.staleDraftMs = Math.max(5_000, options.staleDraftMs ?? 45_000)
    this.draftRetentionMs = Math.max(this.staleDraftMs, options.draftRetentionMs ?? 10 * 60 * 1000)
    this.maxConcurrentGraceDrafts = Math.max(1, options.maxConcurrentGraceDrafts ?? 6)
    this.nowFn = options.now ?? (() => Date.now())
  }

  get size(): number {
    return this.clients.size
  }

  clear(): void {
    this.clients.clear()
  }

  private getOrCreate(clientKey: string, now: number): ClientAbuseState {
    const existing = this.clients.get(clientKey)
    if (existing) {
      this.clients.delete(clientKey)
      this.clients.set(clientKey, existing)
      this.applyDecay(existing, now)
      return existing
    }

    if (this.clients.size >= this.maxTrackedClients) {
      const oldestKey = this.clients.keys().next().value
      if (oldestKey !== undefined) {
        this.clients.delete(oldestKey)
      }
    }

    const fresh: ClientAbuseState = {
      score: 0,
      lastUpdatedAt: now,
      strikes: 0,
      blockedUntil: 0,
      lastBlockEndedAt: 0,
      pendingDrafts: new Map(),
    }
    this.clients.set(clientKey, fresh)
    return fresh
  }

  private applyDecay(state: ClientAbuseState, now: number): void {
    if (now <= state.lastUpdatedAt) return

    if (state.blockedUntil > 0 && now >= state.blockedUntil) {
      state.lastBlockEndedAt = state.blockedUntil
      state.blockedUntil = 0
    }

    // Only decay score while not actively blocked.
    if (state.blockedUntil === 0 && state.score > 0 && this.scoreDecayPerSecond > 0) {
      const decayStart = Math.max(state.lastUpdatedAt, state.lastBlockEndedAt)
      const elapsedSec = Math.max(0, (now - decayStart) / 1000)
      state.score = Math.max(0, state.score - elapsedSec * this.scoreDecayPerSecond)
    }

    // Reset strike history after a long clean window following the last block.
    if (
      state.blockedUntil === 0
      && state.strikes > 0
      && state.lastBlockEndedAt > 0
      && now - state.lastBlockEndedAt >= this.strikeResetAfterCleanMs
      && state.score === 0
    ) {
      state.strikes = 0
      state.lastBlockEndedAt = 0
    }

    state.lastUpdatedAt = now
  }

  check(clientKey: string): AbuseCheckResult {
    const now = this.nowFn()
    const existing = this.clients.get(clientKey)
    if (!existing) {
      return { blocked: false, retryAfterSeconds: 0, strikes: 0, score: 0 }
    }
    this.applyDecay(existing, now)
    if (existing.blockedUntil > now) {
      return {
        blocked: true,
        retryAfterSeconds: Math.max(1, Math.ceil((existing.blockedUntil - now) / 1000)),
        strikes: existing.strikes,
        score: Number(existing.score.toFixed(2)),
      }
    }
    return {
      blocked: false,
      retryAfterSeconds: 0,
      strikes: existing.strikes,
      score: Number(existing.score.toFixed(2)),
    }
  }

  recordViolation(clientKey: string, points: number): AbuseRecordResult {
    const now = this.nowFn()
    const state = this.getOrCreate(clientKey, now)

    if (state.blockedUntil > now) {
      return {
        blocked: true,
        triggeredBlock: false,
        retryAfterSeconds: Math.max(1, Math.ceil((state.blockedUntil - now) / 1000)),
        strikes: state.strikes,
        score: Number(state.score.toFixed(2)),
      }
    }

    if (points > 0) {
      state.score += points
    }

    if (state.score >= this.threshold) {
      state.strikes += 1
      const tierIndex = Math.min(state.strikes - 1, this.blockDurationsMs.length - 1)
      const durationMs = this.blockDurationsMs[tierIndex]
      state.blockedUntil = now + durationMs
      state.score = 0
      state.lastUpdatedAt = now
      return {
        blocked: true,
        triggeredBlock: true,
        retryAfterSeconds: Math.max(1, Math.ceil(durationMs / 1000)),
        strikes: state.strikes,
        score: 0,
      }
    }

    state.lastUpdatedAt = now
    return {
      blocked: false,
      triggeredBlock: false,
      retryAfterSeconds: 0,
      strikes: state.strikes,
      score: Number(state.score.toFixed(2)),
    }
  }

  /**
   * Tracks newly created draft albums for a client and penalizes "ghost draft"
   * spam (creating drafts without ever completing/aborting them) while allowing
   * legitimate concurrent kiosks/guests on shared Wi-Fi to operate unhindered.
   */
  recordDraftInit(clientKey: string, albumId: string): AbuseRecordResult {
    const now = this.nowFn()
    const state = this.getOrCreate(clientKey, now)

    let penaltyPoints = 0
    for (const [id, entry] of state.pendingDrafts.entries()) {
      if (now - entry.createdAt >= this.draftRetentionMs) {
        state.pendingDrafts.delete(id)
        continue
      }
      if (!entry.penalizedAsStale && now - entry.createdAt >= this.staleDraftMs) {
        entry.penalizedAsStale = true
        penaltyPoints += ABUSE_POINTS.GHOST_DRAFT
      }
    }

    if (state.pendingDrafts.size >= this.maxConcurrentGraceDrafts) {
      penaltyPoints += ABUSE_POINTS.GHOST_DRAFT
    }

    if (state.pendingDrafts.size >= 32) {
      const oldestDraft = state.pendingDrafts.keys().next().value
      if (oldestDraft !== undefined) state.pendingDrafts.delete(oldestDraft)
    }
    state.pendingDrafts.set(albumId, { createdAt: now, penalizedAsStale: false })

    if (penaltyPoints > 0) {
      return this.recordViolation(clientKey, penaltyPoints)
    }

    return {
      blocked: state.blockedUntil > now,
      triggeredBlock: false,
      retryAfterSeconds: state.blockedUntil > now
        ? Math.max(1, Math.ceil((state.blockedUntil - now) / 1000))
        : 0,
      strikes: state.strikes,
      score: Number(state.score.toFixed(2)),
    }
  }

  markDraftSettled(clientKey: string, albumId: string): void {
    const existing = this.clients.get(clientKey)
    if (!existing) return
    existing.pendingDrafts.delete(albumId)
  }
}

export class FreshBypassGuard {
  private readonly cooldownMs: number
  private readonly maxEntries: number
  private readonly nowFn: () => number
  private readonly lastFreshByKey = new Map<string, number>()

  constructor(options: { cooldownMs?: number; maxEntries?: number; now?: () => number } = {}) {
    this.cooldownMs = Math.max(1000, options.cooldownMs ?? 30_000)
    this.maxEntries = Math.max(16, options.maxEntries ?? 500)
    this.nowFn = options.now ?? (() => Date.now())
  }

  allow(key: string): boolean {
    const now = this.nowFn()
    const previous = this.lastFreshByKey.get(key)
    if (previous !== undefined && now - previous < this.cooldownMs) {
      return false
    }
    if (this.lastFreshByKey.has(key)) {
      this.lastFreshByKey.delete(key)
    } else if (this.lastFreshByKey.size >= this.maxEntries) {
      const oldestKey = this.lastFreshByKey.keys().next().value
      if (oldestKey !== undefined) this.lastFreshByKey.delete(oldestKey)
    }
    this.lastFreshByKey.set(key, now)
    return true
  }

  clear(): void {
    this.lastFreshByKey.clear()
  }
}

export class NegativeCache {
  private readonly ttlMs: number
  private readonly maxEntries: number
  private readonly nowFn: () => number
  private readonly entries = new Map<string, number>()

  constructor(options: { ttlMs?: number; maxEntries?: number; now?: () => number } = {}) {
    this.ttlMs = Math.max(1000, options.ttlMs ?? 30_000)
    this.maxEntries = Math.max(16, options.maxEntries ?? 250)
    this.nowFn = options.now ?? (() => Date.now())
  }

  get size(): number {
    return this.entries.size
  }

  has(key: string): boolean {
    const expiresAt = this.entries.get(key)
    if (expiresAt === undefined) return false
    if (expiresAt <= this.nowFn()) {
      this.entries.delete(key)
      return false
    }
    // Refresh LRU order.
    this.entries.delete(key)
    this.entries.set(key, expiresAt)
    return true
  }

  set(key: string): void {
    const expiresAt = this.nowFn() + this.ttlMs
    if (this.entries.has(key)) {
      this.entries.delete(key)
    } else if (this.entries.size >= this.maxEntries) {
      const oldestKey = this.entries.keys().next().value
      if (oldestKey !== undefined) this.entries.delete(oldestKey)
    }
    this.entries.set(key, expiresAt)
  }

  delete(key: string): void {
    this.entries.delete(key)
  }

  clear(): void {
    this.entries.clear()
  }
}

export function formatBlockMessage(retryAfterSeconds: number): string {
  if (retryAfterSeconds >= 3600) {
    const hours = Math.ceil(retryAfterSeconds / 3600)
    return `Phát hiện quá nhiều yêu cầu bất thường. Vui lòng thử lại sau ${hours} giờ.`
  }
  if (retryAfterSeconds >= 60) {
    const minutes = Math.ceil(retryAfterSeconds / 60)
    return `Phát hiện quá nhiều yêu cầu bất thường. Vui lòng thử lại sau ${minutes} phút.`
  }
  return `Phát hiện quá nhiều yêu cầu bất thường. Vui lòng thử lại sau ${Math.max(1, retryAfterSeconds)} giây.`
}
