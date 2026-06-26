export interface Sentence {
  index: number
  text: string
}

export type ModelId = 'eleven_turbo_v2_5' | 'eleven_multilingual_v2'

export interface TtsRequest {
  text: string
  voiceId: string
  modelId: ModelId
}

export interface CacheRecord {
  key: string
  blob: Blob
  bytes: number
  createdAt: number
  lastUsed: number
}

export interface Position {
  sentenceIndex: number
  scrollY: number
  ts: number
}

export interface Voice {
  voiceId: string
  name: string
}

// Worker message protocol
export type WorkerRequest =
  | { type: 'tts'; req: TtsRequest }
  | { type: 'voices' }
  | { type: 'cacheStats' }
  | { type: 'cacheClear' }

export type WorkerResponse =
  | { type: 'tts'; ok: true; audio: ArrayBuffer }
  | { type: 'voices'; ok: true; voices: Voice[] }
  | { type: 'cacheStats'; ok: true; bytes: number; count: number }
  | { type: 'cacheClear'; ok: true }
  | { type: 'error'; ok: false; error: string; code?: number }
