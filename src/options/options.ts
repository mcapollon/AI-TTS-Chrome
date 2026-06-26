import { getSettings, setSettings } from '../shared/settings'
import { ask } from '../shared/messaging'
import type { ModelId } from '../core/types'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T

async function load(): Promise<void> {
  const s = await getSettings()
  $<HTMLInputElement>('key').value = s.apiKey
  $<HTMLSelectElement>('model').value = s.modelId
  $<HTMLInputElement>('speed').value = String(s.speed)
  await renderVoices(s.favorites, s.voiceId)
  await renderCache()
}

async function renderVoices(favorites: string[], active: string): Promise<void> {
  const box = $('voices'); box.innerHTML = ''
  const s = await getSettings()
  if (!s.apiKey) { box.textContent = 'Enter API key and Save to load voices.'; return }
  const res = await ask({ type: 'voices' })
  if (res.type !== 'voices' || !res.ok) { box.textContent = 'Could not load voices.'; return }
  for (const v of res.voices) {
    const row = document.createElement('label')
    const star = document.createElement('input')
    star.type = 'checkbox'; star.checked = favorites.includes(v.voiceId)
    star.addEventListener('change', () => toggleFav(v.voiceId, star.checked))
    const pick = document.createElement('input')
    pick.type = 'radio'; pick.name = 'voice'; pick.checked = v.voiceId === active
    pick.addEventListener('change', () => void setSettings({ voiceId: v.voiceId }))
    row.append(pick, document.createTextNode(' ' + v.name + '  '), star, document.createTextNode(' ★'))
    box.appendChild(row)
  }
}

async function toggleFav(id: string, on: boolean): Promise<void> {
  const s = await getSettings()
  const favorites = on ? [...new Set([...s.favorites, id])] : s.favorites.filter(x => x !== id)
  await setSettings({ favorites })
}

async function renderCache(): Promise<void> {
  const res = await ask({ type: 'cacheStats' })
  if (res.type === 'cacheStats' && res.ok) {
    $('cacheStats').textContent = `${(res.bytes / 1048576).toFixed(1)} MB, ${res.count} clips`
  }
}

$('clearCache').addEventListener('click', async () => {
  await ask({ type: 'cacheClear' }); await renderCache()
})

$('save').addEventListener('click', async () => {
  await setSettings({
    apiKey: $<HTMLInputElement>('key').value.trim(),
    modelId: $<HTMLSelectElement>('model').value as ModelId,
    speed: Number($<HTMLInputElement>('speed').value),
  })
  $('saved').textContent = 'Saved ✓'
  const s = await getSettings()
  await renderVoices(s.favorites, s.voiceId)
})

void load()
