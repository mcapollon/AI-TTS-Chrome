import type { ModelId, NarrationPreset, VoiceSettings } from '../core/types'
import { voiceSettingsForPreset } from '../core/voiceSettings'

export interface Settings {
  apiKey: string
  voiceId: string
  modelId: ModelId
  speed: number
  favorites: string[]
  cacheCapBytes: number
  narrationPreset: NarrationPreset
  voiceSettings: VoiceSettings // derived from narrationPreset on read
}

const DEFAULTS: Settings = {
  apiKey: '',
  voiceId: '',
  modelId: 'eleven_multilingual_v2',
  speed: 1,
  favorites: [],
  cacheCapBytes: 500 * 1024 * 1024,
  narrationPreset: 'natural',
  voiceSettings: voiceSettingsForPreset('natural'),
}

export async function getSettings(): Promise<Settings> {
  const got = await chrome.storage.local.get('settings')
  const merged = { ...DEFAULTS, ...(got.settings as Partial<Settings> | undefined) }
  // narrationPreset is the single source of truth for voiceSettings.
  merged.voiceSettings = voiceSettingsForPreset(merged.narrationPreset)
  return merged
}

export async function setSettings(patch: Partial<Settings>): Promise<Settings> {
  const next = { ...(await getSettings()), ...patch }
  next.voiceSettings = voiceSettingsForPreset(next.narrationPreset)
  await chrome.storage.local.set({ settings: next })
  return next
}
