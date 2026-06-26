import type { Position } from './types'

const PREFIX = 'pos:'

export async function savePosition(url: string, pos: Position): Promise<void> {
  await chrome.storage.local.set({ [PREFIX + url]: pos })
}

export async function loadPosition(url: string): Promise<Position | undefined> {
  const key = PREFIX + url
  const got = await chrome.storage.local.get(key)
  return got[key] as Position | undefined
}
