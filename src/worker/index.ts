import { AudioCache } from './audioCache'
import { fetchTts, fetchVoices, TtsError } from './elevenlabs'
import { cacheKey } from '../core/cacheKey'
import { getSettings } from '../shared/settings'
import type { WorkerRequest, WorkerResponse } from '../core/types'

const cache = new AudioCache()
const ready = cache.open()

async function handle(msg: WorkerRequest): Promise<WorkerResponse> {
  await ready
  const settings = await getSettings()
  if (!settings.apiKey && msg.type !== 'cacheStats' && msg.type !== 'cacheClear') {
    return { type: 'error', ok: false, error: 'NO_API_KEY' }
  }
  try {
    switch (msg.type) {
      case 'tts': {
        const key = await cacheKey(msg.req.voiceId, msg.req.modelId, msg.req.text)
        let blob = await cache.get(key)
        if (!blob) {
          const buf = await fetchTts(settings.apiKey, msg.req)
          blob = new Blob([buf], { type: 'audio/mpeg' })
          await cache.put(key, blob)
          await cache.evictToFit(settings.cacheCapBytes)
        }
        return { type: 'tts', ok: true, audio: await blob.arrayBuffer() }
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
