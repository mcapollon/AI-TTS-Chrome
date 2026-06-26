import { getSettings, setSettings } from '../shared/settings'
import { ask } from '../shared/messaging'

async function send(type: string): Promise<void> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  if (!tab?.id) { alert('[TTS] No active tab found.'); return }
  try {
    await chrome.tabs.sendMessage(tab.id, { type })
    window.close()
  } catch (e) {
    // Most common cause: no content script in this tab (restricted page, or the
    // page was open before the extension loaded). Surface it instead of dying silently.
    alert(
      `[TTS] Couldn't reach the page.\n\n${(e as Error).message}\n\nTab: ${tab.url}\n\n` +
      `If this is a chrome:// page, the Chrome Web Store, or a PDF, the extension ` +
      `can't run there. Otherwise reload the page and try again.`,
    )
  }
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
