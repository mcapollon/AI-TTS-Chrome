import { AudioCache } from './audioCache'
import { fetchTts, fetchVoices, fetchSharedVoices, addSharedVoice, TtsError } from './elevenlabs'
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
  if (!settings.apiKey && msg.type !== 'cacheStats' && msg.type !== 'cacheClear' && msg.type !== 'fetchPdf') {
    return { type: 'error', ok: false, error: 'NO_API_KEY' }
  }
  try {
    switch (msg.type) {
      case 'tts': {
        const vs = settings.voiceSettings
        const sh = JSON.stringify(vs)
        const reqKey = await cacheKey(msg.req.voiceId, msg.req.modelId, sh, msg.req.text)
        let blob = await cache.get(reqKey)
        if (!blob) {
          let usedModel = msg.req.modelId
          let buf: ArrayBuffer
          try {
            buf = await fetchTts(settings.apiKey, msg.req, vs)
          } catch (e) {
            // eleven_v3 may be rejected by some accounts; fall back to multilingual_v2.
            if (e instanceof TtsError && (e.code === 400 || e.code === 422) && msg.req.modelId === 'eleven_v3') {
              usedModel = 'eleven_multilingual_v2'
              buf = await fetchTts(settings.apiKey, { ...msg.req, modelId: usedModel }, vs)
            } else {
              throw e
            }
          }
          blob = new Blob([buf], { type: 'audio/mpeg' })
          // Store under the model actually used: if v3 fell back to multilingual_v2,
          // don't poison the v3 key (which would serve stale audio once v3 unlocks).
          const storeKey = usedModel === msg.req.modelId
            ? reqKey
            : await cacheKey(msg.req.voiceId, usedModel, sh, msg.req.text)
          await cache.put(storeKey, blob)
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
        return { type: 'sharedVoices', ok: true, voices: await fetchSharedVoices(settings.apiKey, msg.filters) }
      case 'addSharedVoice':
        return { type: 'addSharedVoice', ok: true, voiceId: await addSharedVoice(settings.apiKey, msg.ownerId, msg.voiceId, msg.name) }
      case 'fetchPdf': {
        // credentials:'include' sends the site's cookies so a PDF behind the
        // user's session (paywalled/auth) still fetches under the activeTab grant.
        const resp = await fetch(msg.url, { credentials: 'include' })
        if (!resp.ok) throw new Error(`Fetch failed (HTTP ${resp.status})`)
        const buf = await resp.arrayBuffer()
        // Auth walls often return 200 + an HTML login page. Real PDFs start with
        // the "%PDF" magic bytes; reject anything else so the popup shows its
        // "download it and drop it in" fallback instead of a confusing reader error.
        const magic = new TextDecoder().decode(new Uint8Array(buf.slice(0, 5)))
        if (!magic.startsWith('%PDF')) throw new Error('That URL did not return a PDF (it may require sign-in).')
        const b64 = toBase64(buf)
        const token = crypto.randomUUID()
        await chrome.storage.session.set({ [`pdf:${token}`]: b64 })
        return { type: 'fetchPdf', ok: true, token }
      }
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
