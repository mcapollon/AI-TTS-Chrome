import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fetchTts, fetchVoices } from '../../src/worker/elevenlabs'

beforeEach(() => { vi.restoreAllMocks() })

describe('fetchTts', () => {
  it('posts to the voice endpoint and returns audio bytes', async () => {
    const buf = new Uint8Array([1, 2, 3]).buffer
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(buf, { status: 200 }),
    )
    const out = await fetchTts('KEY', { voiceId: 'V', modelId: 'eleven_turbo_v2_5', text: 'hi' })
    expect(new Uint8Array(out)).toEqual(new Uint8Array([1, 2, 3]))
    const url = spy.mock.calls[0][0] as string
    expect(url).toContain('/v1/text-to-speech/V')
  })

  it('retries on 429 then succeeds', async () => {
    const buf = new Uint8Array([9]).buffer
    const spy = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response('rate', { status: 429, headers: { 'retry-after': '0' } }))
      .mockResolvedValueOnce(new Response(buf, { status: 200 }))
    const out = await fetchTts('KEY', { voiceId: 'V', modelId: 'eleven_turbo_v2_5', text: 'hi' })
    expect(new Uint8Array(out)).toEqual(new Uint8Array([9]))
    expect(spy).toHaveBeenCalledTimes(2)
  })

  it('throws with status code on persistent failure', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('bad', { status: 401 }))
    await expect(fetchTts('KEY', { voiceId: 'V', modelId: 'eleven_turbo_v2_5', text: 'hi' }))
      .rejects.toMatchObject({ code: 401 })
  })
})

describe('fetchVoices', () => {
  it('maps the voices payload', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(
      JSON.stringify({ voices: [{ voice_id: 'a', name: 'Aria' }] }), { status: 200 }))
    const out = await fetchVoices('KEY')
    expect(out).toEqual([{ voiceId: 'a', name: 'Aria' }])
  })
})
