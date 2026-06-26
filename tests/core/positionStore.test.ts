import { describe, it, expect, beforeEach } from 'vitest'
import { savePosition, loadPosition } from '../../src/core/positionStore'

beforeEach(() => {
  const mem: Record<string, unknown> = {}
  ;(globalThis as any).chrome = {
    storage: { local: {
      get: (k: string) => Promise.resolve({ [k]: mem[k] }),
      set: (o: Record<string, unknown>) => { Object.assign(mem, o); return Promise.resolve() },
    } },
  }
})

describe('positionStore', () => {
  it('returns undefined when nothing saved', async () => {
    expect(await loadPosition('http://x')).toBeUndefined()
  })

  it('round-trips a position', async () => {
    await savePosition('http://x', { sentenceIndex: 4, scrollY: 200, ts: 1 })
    expect(await loadPosition('http://x')).toEqual({ sentenceIndex: 4, scrollY: 200, ts: 1 })
  })

  it('namespaces by url', async () => {
    await savePosition('http://a', { sentenceIndex: 1, scrollY: 0, ts: 1 })
    expect(await loadPosition('http://b')).toBeUndefined()
  })
})
