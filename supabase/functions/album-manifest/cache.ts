export type CacheLookupSource = 'hit' | 'coalesced' | 'miss'

export interface CacheLoadResult<T> {
  value: T
  cacheable?: boolean
  expiresAtMs?: number | null
}

export interface CacheResolveResult<T> {
  value: T
  source: CacheLookupSource
}

interface CacheEntry<T> {
  value: T
  expiresAt: number
}

export class CoalescingLruCache<T> {
  private readonly entries = new Map<string, CacheEntry<T>>()
  private readonly inFlight = new Map<string, Promise<CacheLoadResult<T>>>()
  private readonly maxEntries: number
  private readonly defaultTtlMs: number
  private readonly now: () => number

  constructor(options?: {
    maxEntries?: number
    defaultTtlMs?: number
    now?: () => number
  }) {
    this.maxEntries = Math.max(1, options?.maxEntries ?? 250)
    this.defaultTtlMs = Math.max(1_000, options?.defaultTtlMs ?? 5 * 60 * 1000)
    this.now = options?.now ?? (() => Date.now())
  }

  get size(): number {
    return this.entries.size
  }

  clear(): void {
    this.entries.clear()
    this.inFlight.clear()
  }

  private readFresh(key: string): T | undefined {
    const entry = this.entries.get(key)
    if (!entry) return undefined
    if (entry.expiresAt <= this.now()) {
      this.entries.delete(key)
      return undefined
    }
    // Refresh LRU recency order.
    this.entries.delete(key)
    this.entries.set(key, entry)
    return entry.value
  }

  private write(key: string, value: T, expiresAtMs?: number | null): void {
    const now = this.now()
    const defaultExpiry = now + this.defaultTtlMs
    const expiresAt = typeof expiresAtMs === 'number' && Number.isFinite(expiresAtMs)
      ? Math.min(defaultExpiry, expiresAtMs)
      : defaultExpiry
    if (expiresAt <= now) return

    if (this.entries.has(key)) {
      this.entries.delete(key)
    }
    this.entries.set(key, { value, expiresAt })

    while (this.entries.size > this.maxEntries) {
      const oldestKey = this.entries.keys().next().value
      if (oldestKey === undefined) break
      this.entries.delete(oldestKey)
    }
  }

  async getOrLoad(
    key: string,
    loader: () => Promise<CacheLoadResult<T>>,
    options?: { bypassCache?: boolean },
  ): Promise<CacheResolveResult<T>> {
    if (!options?.bypassCache) {
      const cached = this.readFresh(key)
      if (cached !== undefined) {
        return { value: cached, source: 'hit' }
      }
      const pending = this.inFlight.get(key)
      if (pending) {
        const result = await pending
        return { value: result.value, source: 'coalesced' }
      }
    }

    const task = loader()
    if (!options?.bypassCache) {
      this.inFlight.set(key, task)
    }

    try {
      const result = await task
      if (result.cacheable !== false) {
        this.write(key, result.value, result.expiresAtMs)
      }
      return { value: result.value, source: 'miss' }
    } finally {
      if (this.inFlight.get(key) === task) {
        this.inFlight.delete(key)
      }
    }
  }
}
