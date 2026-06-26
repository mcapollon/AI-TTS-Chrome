import type { ModelId } from '../core/types'

export interface Settings {
  apiKey: string
  voiceId: string
  modelId: ModelId
  speed: number
  favorites: string[]
  cacheCapBytes: number
}

const DEFAULTS: Settings = {
  apiKey: '',
  voiceId: '',
  modelId: 'eleven_turbo_v2_5',
  speed: 1,
  favorites: [],
  cacheCapBytes: 500 * 1024 * 1024,
}

export async function getSettings(): Promise<Settings> {
  const got = await chrome.storage.local.get('settings')
  return { ...DEFAULTS, ...(got.settings as Partial<Settings> | undefined) }
}

export async function setSettings(patch: Partial<Settings>): Promise<Settings> {
  const next = { ...(await getSettings()), ...patch }
  await chrome.storage.local.set({ settings: next })
  return next
}
