import { AudioCache } from './audioCache'
import { fetchTts, fetchVoices, TtsError } from './elevenlabs'
import { cacheKey } from '../core/cacheKey'
import { getSettings } from '../shared/settings'
import type { WorkerRequest, WorkerResponse } from '../core/types'

const cache = new AudioCache()
const ready = cache.open()

/** Encode bytes as base64 so the audio survives chrome.runtime JSON messaging.
 *  Chunked to stay under the argument-count limit of String.fromCharCode. */
function toBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf)
  let bin = ''
  const CHUNK = 0x8000
  for (let i = 0; i < bytes.length; i += CHUNK) {
    bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK))
  }
  return btoa(bin)
}

async function handle(msg: WorkerRequest): Promise<WorkerResponse> {
  await ready
  const settings = await getSettings()
  if (!settings.apiKey && msg.type !== 'cacheStats' && msg.type !== 'cacheClear') {
    return { type: 'error', ok: false, error: 'NO_API_KEY' }
  }
  try {
    switch (msg.type) {
      case 'tts': {
        const key = await cacheKey(msg.req.voiceId, msg.req.modelId, '', msg.req.text)
        let blob = await cache.get(key)
        if (!blob) {
          const buf = await fetchTts(settings.apiKey, msg.req)
          blob = new Blob([buf], { type: 'audio/mpeg' })
          await cache.put(key, blob)
          await cache.evictToFit(settings.cacheCapBytes)
        }
        return { type: 'tts', ok: true, audio: toBase64(await blob.arrayBuffer()) }
      }
      case 'voices':
        return { type: 'voices', ok: true, voices: await fetchVoices(settings.apiKey) }
      case 'cacheStats': {
        const s = await cache.stats()
        return { type: 'cacheStats', ok: true, bytes: s.bytes, count: s.count }
      }
      case 'cacheClear':
        await cache.clear()
        return { type: 'cacheClear', ok: true }
      case 'sharedVoices':
        return { type: 'sharedVoices', ok: true, voices: [] }
      case 'addSharedVoice':
        return { type: 'addSharedVoice', ok: true, voiceId: msg.voiceId }
    }
  } catch (e) {
    const code = e instanceof TtsError ? e.code : undefined
    return { type: 'error', ok: false, error: (e as Error).message, code }
  }
}

chrome.runtime.onMessage.addListener((msg: WorkerRequest, _sender, sendResponse) => {
  handle(msg).then(sendResponse)
  return true // async response
})
