import { describe, it, expect, beforeEach } from 'vitest'
import 'fake-indexeddb/auto'
import { AudioCache } from '../../src/worker/audioCache'

const blob = (s: string) => new Blob([s], { type: 'audio/mpeg' })

describe('AudioCache', () => {
  let cache: AudioCache
  beforeEach(async () => {
    cache = new AudioCache('test-db-' + Math.random())
    await cache.open()
  })

  it('returns undefined on miss', async () => {
    expect(await cache.get('nope')).toBeUndefined()
  })

  it('stores and retrieves a blob', async () => {
    await cache.put('k1', blob('aaa'))
    const got = await cache.get('k1')
    expect(got).toBeInstanceOf(Blob)
    expect(await got!.text()).toBe('aaa')
  })

  it('reports stats', async () => {
    await cache.put('k1', blob('aaa'))
    await cache.put('k2', blob('bbbbb'))
    const s = await cache.stats()
    expect(s.count).toBe(2)
    expect(s.bytes).toBe(8)
  })

  it('evicts least-recently-used past the cap', async () => {
    await cache.put('k1', blob('aaaaa')) // 5 bytes
    await cache.get('k1')                 // touch k1 (now MRU)
    await cache.put('k2', blob('bbbbb')) // 5 bytes
    await cache.evictToFit(6)             // cap 6 -> must drop oldest
    const s = await cache.stats()
    expect(s.bytes).toBeLessThanOrEqual(6)
  })

  it('clears everything', async () => {
    await cache.put('k1', blob('a'))
    await cache.clear()
    expect((await cache.stats()).count).toBe(0)
  })
})
