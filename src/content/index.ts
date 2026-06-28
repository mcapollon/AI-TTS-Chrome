import { segment } from '../core/segment'
import { Player } from './player'
import { PlayBar } from './playbar'
import { highlightRange, clearHighlight } from './highlight'
import { extractArticleText, collectTextNodes, rangeForText } from './articleExtract'
import { savePosition, loadPosition } from '../core/positionStore'
import { getSettings } from '../shared/settings'

declare global {
  interface Window { __ttsReaderLoaded?: boolean }
}

let player: Player | undefined
let bar: PlayBar | undefined
let paused = false

async function startReading(text: string, from = 0): Promise<void> {
  const sentences = segment(text).map(s => s.text)
  console.log('[TTS] startReading: extracted', text.length, 'chars,', sentences.length, 'sentences')
  if (!sentences.length) {
    alert('[TTS] No readable text found on this page.')
    return
  }
  const settings = await getSettings()
  console.log('[TTS] apiKey set?', !!settings.apiKey, '| voiceId:', settings.voiceId || '(none)')
  if (!settings.apiKey) { alert('Set your ElevenLabs API key in the extension options.'); return }
  if (!settings.voiceId) { alert('[TTS] No voice selected. Open Options and pick a voice.'); return }

  const chunks = collectTextNodes(document.body)
  teardown()
  player = new Player(sentences, settings.voiceId, settings.modelId, {
    onSentence: (i) => {
      const r = rangeForText(chunks, sentences[i])
      if (r) { highlightRange(r); r.startContainer.parentElement?.scrollIntoView({ block: 'center', behavior: 'smooth' }) }
      void savePosition(location.href, { sentenceIndex: i, scrollY: scrollY, ts: Date.now() })
    },
    onError: (msg) => alert(msg === 'NO_API_KEY' ? 'Set your ElevenLabs API key in options.' : `TTS error: ${msg}`),
    onEnd: () => clearHighlight(),
  })
  player.setSpeed(settings.speed)
  bar = new PlayBar({
    onPlayPause: () => { paused ? player!.resume() : player!.pause(); paused = !paused },
    onSkip: (d) => player!.skip(d),
    onSpeed: (r) => player!.setSpeed(r),
    onClose: () => teardown(),
  })
  bar.mount()
  await player.start(from)
}

function teardown(): void {
  player?.dispose(); player = undefined
  bar?.remove(); bar = undefined
  clearHighlight(); paused = false
}

let selBtn: HTMLButtonElement | undefined
function showSelectionButton(text: string): void {
  selBtn?.remove()
  selBtn = document.createElement('button')
  selBtn.textContent = '▶ Read'
  selBtn.style.cssText =
    'position:fixed;z-index:2147483647;bottom:80px;right:20px;padding:8px 14px;border-radius:8px;' +
    'border:none;background:#4f46e5;color:#fff;font:14px system-ui;cursor:pointer'
  const btn = selBtn
  btn.onclick = () => { btn.remove(); void startReading(text) }
  document.body.appendChild(btn)
  // Capture this specific button so a later selection's timer can't remove it.
  setTimeout(() => btn.remove(), 6000)
}

/** Register page-level listeners. Guarded so a programmatic re-injection
 *  (popup fallback) can't attach duplicate handlers. */
function init(): void {
  console.log('[TTS] content script loaded on', location.href)

  // Mode 1: selection → floating button
  document.addEventListener('mouseup', () => {
    const sel = window.getSelection()?.toString().trim()
    if (sel && sel.length > 1) showSelectionButton(sel)
  })

  // Mode 2 + 3 (+ ping): messages from popup
  chrome.runtime.onMessage.addListener((msg: { type: string }, _sender, sendResponse) => {
    if (msg.type === 'ping') { sendResponse({ pong: true }); return }
    console.log('[TTS] message received:', msg.type)
    if (msg.type === 'read-article') void startReading(extractArticleText())
    if (msg.type === 'read-from-click') enableClickToStart()
    if (msg.type === 'resume') void resumeReading()
  })
}

if (!window.__ttsReaderLoaded) {
  window.__ttsReaderLoaded = true
  init()
}

// Mode 3: click-to-start
function enableClickToStart(): void {
  const handler = (e: MouseEvent) => {
    const el = e.target as HTMLElement
    const text = el.innerText?.trim()
    if (text) { document.removeEventListener('click', handler, true); void startReading(getTextFromHere(el)) }
  }
  document.addEventListener('click', handler, true)
}

function getTextFromHere(el: HTMLElement): string {
  // Read from clicked element to end of its scrolling container / body.
  const all = collectTextNodes(document.body)
  const startIdx = all.findIndex(c => el.contains(c.node))
  return all.slice(Math.max(0, startIdx)).map(c => c.text).join(' ')
}

async function resumeReading(): Promise<void> {
  const pos = await loadPosition(location.href)
  if (!pos) { void startReading(extractArticleText()); return }
  await startReading(extractArticleText(), pos.sentenceIndex)
}
