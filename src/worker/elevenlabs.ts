import type { SharedVoice, SharedVoiceFilters, TtsRequest, Voice, VoiceSettings } from '../core/types'

const BASE = 'https://api.elevenlabs.io'
const MAX_TRIES = 3

export class TtsError extends Error {
  constructor(message: string, public code?: number) { super(message) }
}

function backoff(attempt: number, retryAfter?: string | null): Promise<void> {
  const ra = retryAfter ? Number(retryAfter) * 1000 : NaN
  const ms = Number.isFinite(ra) ? ra : Math.min(2 ** attempt * 250, 4000)
  return new Promise(r => setTimeout(r, ms))
}

export async function fetchTts(
  apiKey: string,
  req: TtsRequest,
  voiceSettings?: VoiceSettings,
): Promise<ArrayBuffer> {
  const url = `${BASE}/v1/text-to-speech/${req.voiceId}`
  const body: Record<string, unknown> = { text: req.text, model_id: req.modelId }
  if (voiceSettings) {
    body.voice_settings = {
      stability: voiceSettings.stability,
      similarity_boost: voiceSettings.similarityBoost,
      style: voiceSettings.style,
      use_speaker_boost: voiceSettings.useSpeakerBoost,
    }
  }
  for (let attempt = 0; attempt < MAX_TRIES; attempt++) {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'xi-api-key': apiKey, 'content-type': 'application/json', accept: 'audio/mpeg' },
      body: JSON.stringify(body),
    })
    if (res.ok) return res.arrayBuffer()
    if ((res.status === 429 || res.status >= 500) && attempt < MAX_TRIES - 1) {
      await backoff(attempt, res.headers.get('retry-after'))
      continue
    }
    throw new TtsError(`ElevenLabs TTS failed: ${res.status}`, res.status)
  }
  throw new TtsError('ElevenLabs TTS failed: retries exhausted')
}

export async function fetchVoices(apiKey: string): Promise<Voice[]> {
  const res = await fetch(`${BASE}/v1/voices`, { headers: { 'xi-api-key': apiKey } })
  if (!res.ok) throw new TtsError(`ElevenLabs voices failed: ${res.status}`, res.status)
  const data = await res.json() as { voices: { voice_id: string; name: string }[] }
  return data.voices.map(v => ({ voiceId: v.voice_id, name: v.name }))
}

export async function fetchSharedVoices(apiKey: string, filters: SharedVoiceFilters): Promise<SharedVoice[]> {
  const p = new URLSearchParams()
  if (filters.search) p.set('search', filters.search)
  if (filters.category) p.set('category', filters.category)
  if (filters.gender) p.set('gender', filters.gender)
  if (filters.age) p.set('age', filters.age)
  if (filters.accent) p.set('accent', filters.accent)
  if (filters.language) p.set('language', filters.language)
  if (filters.useCases) for (const u of filters.useCases) p.append('use_cases', u)
  if (filters.sort) p.set('sort', filters.sort)
  p.set('page', String(filters.page ?? 0))
  p.set('page_size', String(filters.pageSize ?? 30))

  const res = await fetch(`${BASE}/v1/shared-voices?${p.toString()}`, {
    headers: { 'xi-api-key': apiKey },
  })
  if (!res.ok) throw new TtsError(`ElevenLabs shared-voices failed: ${res.status}`, res.status)
  const data = await res.json() as {
    voices: Array<{
      voice_id: string; public_owner_id: string; name: string; description?: string
      preview_url?: string; category?: string; gender?: string; age?: string
      accent?: string; use_case?: string; language?: string
    }>
  }
  return data.voices.map(v => ({
    voiceId: v.voice_id,
    publicOwnerId: v.public_owner_id,
    name: v.name,
    description: v.description ?? '',
    previewUrl: v.preview_url ?? '',
    category: v.category ?? '',
    gender: v.gender ?? '',
    age: v.age ?? '',
    accent: v.accent ?? '',
    useCase: v.use_case ?? '',
  }))
}

export async function addSharedVoice(
  apiKey: string, ownerId: string, voiceId: string, name: string,
): Promise<string> {
  const res = await fetch(`${BASE}/v1/voices/add/${ownerId}/${voiceId}`, {
    method: 'POST',
    headers: { 'xi-api-key': apiKey, 'content-type': 'application/json' },
    body: JSON.stringify({ new_name: name }),
  })
  if (!res.ok) {
    // Surface ElevenLabs' real message (e.g. missing_permissions, voice limit).
    const detail = await res.text().catch(() => '')
    throw new TtsError(`ElevenLabs add-voice failed: ${res.status} ${detail}`.trim(), res.status)
  }
  const data = await res.json() as { voice_id: string }
  return data.voice_id
}
