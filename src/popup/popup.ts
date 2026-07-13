import '../fonts/fonts.css'
import { getSettings, setSettings } from '../shared/settings'
import { ask } from '../shared/messaging'
import { isPdfUrl } from './pdfTab'

/** Make sure the content script is live in this tab. Pings first; if nothing
 *  answers (tab opened before install, or static injection failed), inject the
 *  self-contained content.js on demand. Returns false on a truly blocked page. */
async function ensureContentScript(tabId: number, url?: string): Promise<boolean> {
  try {
    await chrome.tabs.sendMessage(tabId, { type: 'ping' })
    return true // already there
  } catch {
    // not present — inject it
  }
  try {
    await chrome.scripting.executeScript({ target: { tabId }, files: ['content.js'] })
    return true
  } catch (e) {
    alert(
      `[TTS] Can't run on this page.\n\n${(e as Error).message}\n\nTab: ${url ?? ''}\n\n` +
      `Restricted pages (chrome://, the Chrome Web Store, the new-tab page, PDFs, ` +
      `and some file:// pages) don't allow extensions. Try a normal website.`,
    )
    return false
  }
}

async function send(type: string): Promise<void> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  if (!tab?.id) { alert('[TTS] No active tab found.'); return }
  if (!(await ensureContentScript(tab.id, tab.url))) return
  try {
    await chrome.tabs.sendMessage(tab.id, { type })
    window.close()
  } catch (e) {
    alert(`[TTS] Reached the page but the command failed: ${(e as Error).message}`)
  }
}

document.getElementById('article')!.addEventListener('click', () => send('read-article'))
document.getElementById('click')!.addEventListener('click', () => send('read-from-click'))
document.getElementById('resume')!.addEventListener('click', () => send('resume'))
document.getElementById('opts')!.addEventListener('click', () => chrome.runtime.openOptionsPage())

function openReader(token?: string): void {
  const base = chrome.runtime.getURL('src/reader/reader.html')
  void chrome.tabs.create({ url: token ? `${base}?src=${encodeURIComponent(token)}` : base })
  window.close()
}

async function initPdf(): Promise<void> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  const pdfBtn = document.getElementById('pdf') as HTMLElement
  if (tab?.url && isPdfUrl(tab.url)) pdfBtn.style.display = ''

  pdfBtn.addEventListener('click', async () => {
    if (!tab?.url) return
    const fail = () => alert('[TTS] Could not fetch this PDF automatically — download it and drop it into the reader.')
    try {
      const res = await ask({ type: 'fetchPdf', url: tab.url })
      if (res.type === 'fetchPdf' && res.ok) openReader(res.token)
      else fail()
    } catch {
      fail()
    }
  })
  document.getElementById('pdfreader')!.addEventListener('click', () => openReader())
}
void initPdf()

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
