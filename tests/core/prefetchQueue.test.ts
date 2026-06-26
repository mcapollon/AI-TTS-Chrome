import { describe, it, expect } from 'vitest'
import { PrefetchQueue } from '../../src/core/prefetchQueue'

describe('PrefetchQueue', () => {
  it('targets current + next k indexes', () => {
    const q = new PrefetchQueue({ total: 10, lookahead: 3 })
    q.setCurrent(0)
    expect(q.pending()).toEqual([0, 1, 2, 3])
  })

  it('does not re-request already-fetched indexes', () => {
    const q = new PrefetchQueue({ total: 10, lookahead: 3 })
    q.setCurrent(0)
    q.markDone(0); q.markDone(1)
    expect(q.pending()).toEqual([2, 3])
  })

  it('advances window as current moves', () => {
    const q = new PrefetchQueue({ total: 10, lookahead: 2 })
    q.setCurrent(0); [0,1,2].forEach(i => q.markDone(i))
    q.setCurrent(2)
    expect(q.pending()).toEqual([3, 4])
  })

  it('clamps at the end', () => {
    const q = new PrefetchQueue({ total: 3, lookahead: 3 })
    q.setCurrent(2)
    expect(q.pending()).toEqual([2])
  })

  it('retries a failed index', () => {
    const q = new PrefetchQueue({ total: 5, lookahead: 1 })
    q.setCurrent(0)
    q.markDone(0)
    q.markFailed(1)
    expect(q.pending()).toContain(1)
  })
})
