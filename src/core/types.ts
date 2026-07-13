export interface Sentence {
  index: number
  text: string
}

export type ModelId = 'eleven_turbo_v2_5' | 'eleven_multilingual_v2' | 'eleven_v3'

export type NarrationPreset = 'natural' | 'expressive' | 'steady'

export interface VoiceSettings {
  stability: number
  similarityBoost: number
  style: number
  useSpeakerBoost: boolean
}

export interface SharedVoice {
  voiceId: string
  publicOwnerId: string
  name: string
  description: string
  previewUrl: string
  category: string
  gender: string
  age: string
  accent: string
  useCase: string
}

export interface SharedVoiceFilters {
  search?: string
  category?: string
  gender?: string
  age?: string
  accent?: string
  language?: string
  useCases?: string[]
  sort?: string
  page?: number
  pageSize?: number
}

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
  | { type: 'sharedVoices'; filters: SharedVoiceFilters }
  | { type: 'addSharedVoice'; ownerId: string; voiceId: string; name: string }
  | { type: 'fetchPdf'; url: string }

export type WorkerResponse =
  // audio is base64-encoded mp3: chrome.runtime messaging JSON-serializes the
  // payload, which would silently turn an ArrayBuffer into {}. A string survives.
  | { type: 'tts'; ok: true; audio: string }
  | { type: 'voices'; ok: true; voices: Voice[] }
  | { type: 'cacheStats'; ok: true; bytes: number; count: number }
  | { type: 'cacheClear'; ok: true }
  | { type: 'sharedVoices'; ok: true; voices: SharedVoice[] }
  | { type: 'addSharedVoice'; ok: true; voiceId: string }
  // token keys base64 PDF bytes stashed in chrome.storage.session for the reader
  | { type: 'fetchPdf'; ok: true; token: string }
  | { type: 'error'; ok: false; error: string; code?: number }
