import { getSettings, setSettings } from '../shared/settings'
import { ask } from '../shared/messaging'

async function send(type: string): Promise<void> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  if (tab.id) await chrome.tabs.sendMessage(tab.id, { type })
  window.close()
}

document.getElementById('article')!.addEventListener('click', () => send('read-article'))
document.getElementById('click')!.addEventListener('click', () => send('read-from-click'))
document.getElementById('resume')!.addEventListener('click', () => send('resume'))
document.getElementById('opts')!.addEventListener('click', () => chrome.runtime.openOptionsPage())

async function initVoices(): Promise<void> {
  const settings = await getSettings()
  if (!settings.apiKey) { (document.getElementById('nokey') as HTMLElement).style.display = 'block'; return }
  const res = await ask({ type: 'voices' })
  const sel = document.getElementById('voice') as HTMLSelectElement
  if (res.type === 'voices' && res.ok) {
    for (const v of res.voices) {
      const o = document.createElement('option')
      o.value = v.voiceId; o.textContent = v.name
      if (v.voiceId === settings.voiceId) o.selected = true
      sel.appendChild(o)
    }
  }
  sel.addEventListener('change', () => void setSettings({ voiceId: sel.value }))
}
void initVoices()
