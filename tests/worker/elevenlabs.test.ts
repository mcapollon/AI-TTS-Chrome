import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fetchTts, fetchVoices } from '../../src/worker/elevenlabs'
import { fetchSharedVoices } from '../../src/worker/elevenlabs'
import { addSharedVoice } from '../../src/worker/elevenlabs'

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

describe('fetchTts voice_settings', () => {
  it('includes voice_settings in the body when provided', async () => {
    const buf = new Uint8Array([1]).buffer
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(buf, { status: 200 }))
    await fetchTts('KEY',
      { voiceId: 'V', modelId: 'eleven_multilingual_v2', text: 'hi' },
      { stability: 0.45, similarityBoost: 0.75, style: 0.30, useSpeakerBoost: true },
    )
    const body = JSON.parse((spy.mock.calls[0][1] as RequestInit).body as string)
    expect(body.voice_settings).toEqual({
      stability: 0.45, similarity_boost: 0.75, style: 0.30, use_speaker_boost: true,
    })
    expect(body.model_id).toBe('eleven_multilingual_v2')
  })

  it('omits voice_settings when not provided', async () => {
    const buf = new Uint8Array([1]).buffer
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(buf, { status: 200 }))
    await fetchTts('KEY', { voiceId: 'V', modelId: 'eleven_turbo_v2_5', text: 'hi' })
    const body = JSON.parse((spy.mock.calls[0][1] as RequestInit).body as string)
    expect(body.voice_settings).toBeUndefined()
  })
})

describe('fetchSharedVoices', () => {
  it('builds the query and maps results', async () => {
    const payload = { voices: [{
      voice_id: 'v1', public_owner_id: 'o1', name: 'Deep Narrator',
      description: 'warm', preview_url: 'http://x/p.mp3', category: 'professional',
      gender: 'male', age: 'old', accent: 'american', use_case: 'narrative_story',
      language: 'en',
    }] }
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify(payload), { status: 200 }))
    const out = await fetchSharedVoices('KEY', {
      search: 'narrator', gender: 'male', useCases: ['narrative_story'],
      category: 'professional', sort: 'trending', page: 0, pageSize: 30,
    })
    const url = spy.mock.calls[0][0] as string
    expect(url).toContain('/v1/shared-voices?')
    expect(url).toContain('search=narrator')
    expect(url).toContain('gender=male')
    expect(url).toContain('use_cases=narrative_story')
    expect(url).toContain('category=professional')
    expect(url).toContain('sort=trending')
    expect(url).toContain('page_size=30')
    expect(out).toEqual([{
      voiceId: 'v1', publicOwnerId: 'o1', name: 'Deep Narrator', description: 'warm',
      previewUrl: 'http://x/p.mp3', category: 'professional', gender: 'male',
      age: 'old', accent: 'american', useCase: 'narrative_story',
    }])
  })

  it('throws with code on failure', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('no', { status: 401 }))
    await expect(fetchSharedVoices('KEY', {})).rejects.toMatchObject({ code: 401 })
  })
})

describe('addSharedVoice', () => {
  it('POSTs to the add path with new_name and returns the new voice_id', async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ voice_id: 'new123' }), { status: 200 }))
    const id = await addSharedVoice('KEY', 'owner1', 'voice1', 'Deep Narrator')
    expect(spy.mock.calls[0][0]).toBe('https://api.elevenlabs.io/v1/voices/add/owner1/voice1')
    const init = spy.mock.calls[0][1] as RequestInit
    expect(init.method).toBe('POST')
    expect(JSON.parse(init.body as string)).toEqual({ new_name: 'Deep Narrator' })
    expect(id).toBe('new123')
  })

  it('throws with code when the voice limit is hit', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('limit', { status: 400 }))
    await expect(addSharedVoice('KEY', 'o', 'v', 'n')).rejects.toMatchObject({ code: 400 })
  })
})
