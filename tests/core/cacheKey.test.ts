import { describe, it, expect } from 'vitest'
import { cacheKey } from '../../src/core/cacheKey'

describe('cacheKey', () => {
  it('is deterministic for same inputs', async () => {
    const a = await cacheKey('voiceA', 'eleven_turbo_v2_5', 'hello')
    const b = await cacheKey('voiceA', 'eleven_turbo_v2_5', 'hello')
    expect(a).toBe(b)
  })

  it('differs when voice differs', async () => {
    const a = await cacheKey('voiceA', 'eleven_turbo_v2_5', 'hello')
    const b = await cacheKey('voiceB', 'eleven_turbo_v2_5', 'hello')
    expect(a).not.toBe(b)
  })

  it('differs when text differs', async () => {
    const a = await cacheKey('voiceA', 'eleven_turbo_v2_5', 'hello')
    const b = await cacheKey('voiceA', 'eleven_turbo_v2_5', 'world')
    expect(a).not.toBe(b)
  })

  it('returns 64-char hex', async () => {
    const a = await cacheKey('v', 'eleven_turbo_v2_5', 't')
    expect(a).toMatch(/^[0-9a-f]{64}$/)
  })
})
