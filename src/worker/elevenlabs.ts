import type { TtsRequest, Voice } from '../core/types'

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

export async function fetchTts(apiKey: string, req: TtsRequest): Promise<ArrayBuffer> {
  const url = `${BASE}/v1/text-to-speech/${req.voiceId}`
  for (let attempt = 0; attempt < MAX_TRIES; attempt++) {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'xi-api-key': apiKey, 'content-type': 'application/json', accept: 'audio/mpeg' },
      body: JSON.stringify({ text: req.text, model_id: req.modelId }),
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
