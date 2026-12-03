import { describe, expect, it, vi } from 'vitest'
import { CoalescingLruCache } from '../supabase/functions/album-manifest/cache'

describe('CoalescingLruCache for album-manifest', () => {
  it('coalesces 200 concurrent requests for the same album into 1 loader invocation', async () => {
    const cache = new CoalescingLruCache<{ code: string; url: string }>({
      defaultTtlMs: 300_000,
    })

    let loadCount = 0
    const loader = vi.fn(async () => {
      loadCount += 1
      await new Promise((resolve) => setTimeout(resolve, 25))
      return {
        value: { code: '0585727bd47c', url: `https://r2.example/signed-${loadCount}` },
        cacheable: true,
      }
    })

    const results = await Promise.all(
      Array.from({ length: 200 }, () => cache.getOrLoad('0585727bd47c', loader)),
    )

    expect(loader).toHaveBeenCalledTimes(1)
    expect(results.filter((r) => r.source === 'miss')).toHaveLength(1)
    expect(results.filter((r) => r.source === 'coalesced')).toHaveLength(199)
    expect(new Set(results.map((r) => r.value.url)).size).toBe(1)

    const followUp = await cache.getOrLoad('0585727bd47c', loader)
    expect(followUp.source).toBe('hit')
    expect(loader).toHaveBeenCalledTimes(1)
  })

  it('respects album expiresAt cap and reloads after expiry', async () => {
    let now = 1_000_000
    const cache = new CoalescingLruCache<string>({
      defaultTtlMs: 300_000,
      now: () => now,
    })

    let calls = 0
    const loader = async () => {
      calls += 1
      return { value: `v${calls}`, expiresAtMs: now + 5_000 }
    }

    const first = await cache.getOrLoad('abc123', loader)
    expect(first).toEqual({ value: 'v1', source: 'miss' })

    now += 4_000
    const second = await cache.getOrLoad('abc123', loader)
    expect(second).toEqual({ value: 'v1', source: 'hit' })

    now += 2_000
    const third = await cache.getOrLoad('abc123', loader)
    expect(third).toEqual({ value: 'v2', source: 'miss' })
  })

  it('does not cache non-cacheable results or rejected promises', async () => {
    const cache = new CoalescingLruCache<{ status: number }>()
    const notFoundLoader = vi.fn(async () => ({ value: { status: 404 }, cacheable: false }))

    await cache.getOrLoad('missing', notFoundLoader)
    await cache.getOrLoad('missing', notFoundLoader)
    expect(notFoundLoader).toHaveBeenCalledTimes(2)
    expect(cache.size).toBe(0)

    const failingLoader = vi.fn(async () => {
      throw new Error('DB down')
    })
    await expect(cache.getOrLoad('boom', failingLoader)).rejects.toThrow('DB down')
    await expect(cache.getOrLoad('boom', failingLoader)).rejects.toThrow('DB down')
    expect(failingLoader).toHaveBeenCalledTimes(2)
  })

  it('evicts least-recently-used entries when exceeding maxEntries', async () => {
    const cache = new CoalescingLruCache<string>({ maxEntries: 2 })
    await cache.getOrLoad('a', async () => ({ value: 'A' }))
    await cache.getOrLoad('b', async () => ({ value: 'B' }))
    // Touch 'a' so 'b' becomes LRU
    expect((await cache.getOrLoad('a', async () => ({ value: 'A2' }))).source).toBe('hit')
    await cache.getOrLoad('c', async () => ({ value: 'C' }))
    expect(cache.size).toBe(2)
    expect((await cache.getOrLoad('a', async () => ({ value: 'A3' }))).source).toBe('hit')
    expect((await cache.getOrLoad('b', async () => ({ value: 'B2' }))).source).toBe('miss')
  })
})
