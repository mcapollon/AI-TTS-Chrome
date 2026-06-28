import { describe, it, expect } from 'vitest'
import { cacheKey } from '../../src/core/cacheKey'

describe('cacheKey', () => {
  it('is deterministic for same inputs', async () => {
    const a = await cacheKey('voiceA', 'eleven_multilingual_v2', 's1', 'hello')
    const b = await cacheKey('voiceA', 'eleven_multilingual_v2', 's1', 'hello')
    expect(a).toBe(b)
  })

  it('differs when voice differs', async () => {
    const a = await cacheKey('voiceA', 'eleven_multilingual_v2', 's1', 'hello')
    const b = await cacheKey('voiceB', 'eleven_multilingual_v2', 's1', 'hello')
    expect(a).not.toBe(b)
  })

  it('differs when settings hash differs', async () => {
    const a = await cacheKey('voiceA', 'eleven_multilingual_v2', 's1', 'hello')
    const b = await cacheKey('voiceA', 'eleven_multilingual_v2', 's2', 'hello')
    expect(a).not.toBe(b)
  })

  it('differs when text differs', async () => {
    const a = await cacheKey('voiceA', 'eleven_multilingual_v2', 's1', 'hello')
    const b = await cacheKey('voiceA', 'eleven_multilingual_v2', 's1', 'world')
    expect(a).not.toBe(b)
  })

  it('returns 64-char hex', async () => {
    const a = await cacheKey('v', 'eleven_multilingual_v2', 's', 't')
    expect(a).toMatch(/^[0-9a-f]{64}$/)
  })
})
