import { getSettings, setSettings } from '../shared/settings'
import { ask } from '../shared/messaging'
import type { ModelId, NarrationPreset, SharedVoice } from '../core/types'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T

async function load(): Promise<void> {
  const s = await getSettings()
  $<HTMLInputElement>('key').value = s.apiKey
  $<HTMLSelectElement>('model').value = s.modelId
  $<HTMLSelectElement>('preset').value = s.narrationPreset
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

// --- Voice Library browser ---
async function browse(): Promise<void> {
  const box = $('vlResults'); box.textContent = 'Searching…'
  const res = await ask({ type: 'sharedVoices', filters: {
    search: $<HTMLInputElement>('vlSearch').value.trim() || undefined,
    gender: $<HTMLSelectElement>('vlGender').value || undefined,
    category: $<HTMLSelectElement>('vlCategory').value || undefined,
    useCases: $<HTMLSelectElement>('vlUseCase').value ? [$<HTMLSelectElement>('vlUseCase').value] : undefined,
    sort: 'trending', pageSize: 30,
  } })
  if (res.type !== 'sharedVoices' || !res.ok) { box.textContent = 'Search failed (check API key).'; return }
  box.innerHTML = ''
  if (!res.voices.length) { box.textContent = 'No matches — try different filters.'; return }
  for (const v of res.voices) box.appendChild(renderSharedVoice(v))
}

function renderSharedVoice(v: SharedVoice): HTMLElement {
  const row = document.createElement('div')
  row.style.cssText = 'border-top:1px solid #ddd;padding:8px 0;display:flex;gap:8px;align-items:center'
  const meta = document.createElement('div')
  meta.style.flex = '1'
  meta.innerHTML = `<strong>${v.name}</strong> <small>${v.gender} ${v.age} ${v.accent}</small><br><small>${v.description}</small>`
  const preview = document.createElement('button')
  preview.textContent = '▶ Preview'
  preview.addEventListener('click', () => playPreview(v.previewUrl, preview))
  const add = document.createElement('button')
  add.textContent = 'Add'
  add.addEventListener('click', () => void addVoice(v, add))
  row.append(meta, preview, add)
  return row
}

let previewAudio: HTMLAudioElement | undefined
function playPreview(url: string, btn: HTMLButtonElement): void {
  if (!url) { btn.textContent = 'no preview'; return }
  previewAudio?.pause()
  previewAudio = new Audio(url)
  previewAudio.onerror = () => { btn.textContent = 'preview unavailable' }
  void previewAudio.play()
}

async function addVoice(v: SharedVoice, btn: HTMLButtonElement): Promise<void> {
  btn.disabled = true; btn.textContent = 'Adding…'
  const res = await ask({ type: 'addSharedVoice', ownerId: v.publicOwnerId, voiceId: v.voiceId, name: v.name })
  if (res.type === 'addSharedVoice' && res.ok) {
    await setSettings({ voiceId: res.voiceId })
    btn.textContent = 'Added ✓'
    const s = await getSettings()
    await renderVoices(s.favorites, s.voiceId)
  } else {
    btn.disabled = false; btn.textContent = 'Add'
    const msg = res.type === 'error' ? res.error : 'failed'
    alert(`Could not add voice: ${msg}\n\nFree accounts cap custom voices — remove one at elevenlabs.io and retry.`)
  }
}

$('vlGo').addEventListener('click', () => void browse())
$('preset').addEventListener('change', () => void setSettings({ narrationPreset: $<HTMLSelectElement>('preset').value as NarrationPreset }))

$('clearCache').addEventListener('click', async () => {
  await ask({ type: 'cacheClear' }); await renderCache()
})

$('save').addEventListener('click', async () => {
  await setSettings({
    apiKey: $<HTMLInputElement>('key').value.trim(),
    modelId: $<HTMLSelectElement>('model').value as ModelId,
    narrationPreset: $<HTMLSelectElement>('preset').value as NarrationPreset,
    speed: Number($<HTMLInputElement>('speed').value),
  })
  $('saved').textContent = 'Saved ✓'
  const s = await getSettings()
  await renderVoices(s.favorites, s.voiceId)
})

void load()
