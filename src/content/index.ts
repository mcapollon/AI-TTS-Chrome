import { segmentWithOffsets, type SpanSentence } from '../core/segment'
import { Player } from './player'
import { PlayBar } from './playbar'
import { highlightRange, clearHighlight } from './highlight'
import { buildTextMap, findContentRoot, rangeFor, type TextMap } from './articleExtract'
import { savePosition, loadPosition } from '../core/positionStore'
import { getSettings } from '../shared/settings'

declare global {
  interface Window { __ttsReaderAlive?: () => boolean }
}

let player: Player | undefined
let bar: PlayBar | undefined

/** Main article text, mapped to the live DOM. Falls back to the whole body. */
function articleMap(startAt?: Node): TextMap {
  const root = findContentRoot(document)
  const inRoot = !startAt || root.contains(startAt)
  const map = buildTextMap(inRoot ? root : document.body, startAt)
  if (map.text.trim().length >= 40 || root === document.body) return map
  return buildTextMap(document.body, startAt)
}

/** Scroll only when the sentence leaves the comfortable middle of the
 *  viewport — no jitter from re-centering on every sentence. */
function keepInView(r: Range): void {
  const rect = r.getBoundingClientRect()
  if (!rect.height && !rect.width) return
  const vh = innerHeight
  if (rect.top >= vh * 0.12 && rect.bottom <= vh * 0.82) return
  const el = r.startContainer.parentElement
  el?.scrollIntoView({ block: 'center', behavior: 'smooth' })
}

async function startReading(map: TextMap, opts: { from?: number; savePos?: boolean } = {}): Promise<void> {
  const sents: SpanSentence[] = segmentWithOffsets(map.text)
  console.log('[TTS] startReading:', map.text.length, 'chars,', sents.length, 'sentences')
  if (!sents.length) {
    alert('[TTS] No readable text found on this page.')
    return
  }
  const settings = await getSettings()
  if (!settings.apiKey) { alert('Set your ElevenLabs API key in the extension options.'); return }
  if (!settings.voiceId) { alert('[TTS] No voice selected. Open Options and pick a voice.'); return }

  teardown()
  const href = location.href
  player = new Player(sents.map(s => s.text), settings.voiceId, settings.modelId, {
    onSentence: (i) => {
      // Single-page apps (lesson "Next" buttons etc.) swap content without a
      // reload; stop instead of narrating a page that's no longer there.
      if (location.href !== href) { teardown(); return }
      const r = rangeFor(map, sents[i].start, sents[i].end)
      if (r) { highlightRange(r); keepInView(r) } else clearHighlight()
      if (opts.savePos) void savePosition(href, { sentenceIndex: i, scrollY, ts: Date.now() })
    },
    onError: (msg) => alert(msg === 'NO_API_KEY' ? 'Set your ElevenLabs API key in options.' : `TTS error: ${msg}`),
    onEnd: () => clearHighlight(),
    onState: (s) => bar?.setState(s),
  })
  player.setSpeed(settings.speed)
  bar = new PlayBar({
    onPlayPause: () => { if (!player) return; player.isPlaying() ? player.pause() : player.resume() },
    onSkip: (d) => player?.skip(d),
    onSpeed: (r) => player?.setSpeed(r),
    onClose: () => teardown(),
  }, settings.speed)
  bar.mount()
  await player.start(opts.from ?? 0)
}

function teardown(): void {
  player?.dispose(); player = undefined
  bar?.remove(); bar = undefined
  clearHighlight()
}

/* ---------- Mode 1: selection → floating button ---------- */

let selBtn: HTMLButtonElement | undefined
function showSelectionButton(range: Range): void {
  selBtn?.remove()
  const btn = (selBtn = document.createElement('button'))
  btn.setAttribute('data-tts-ui', '')
  btn.textContent = '▶ Read'
  btn.style.cssText =
    'all:initial;position:fixed;z-index:2147483647;bottom:80px;right:20px;padding:8px 14px;border-radius:8px;' +
    'background:#d97706;color:#fff;font:14px system-ui,sans-serif;cursor:pointer;box-shadow:0 2px 8px rgba(0,0,0,.25)'
  btn.onclick = () => {
    btn.remove()
    void startReading(buildTextMap(range.commonAncestorContainer, undefined, range))
  }
  document.documentElement.appendChild(btn)
  // Capture this specific button so a later selection's timer can't remove it.
  setTimeout(() => btn.remove(), 6000)
}

/* ---------- Mode 3: click-to-start ---------- */

let clickHandler: ((e: MouseEvent) => void) | undefined
function enableClickToStart(): void {
  if (clickHandler) document.removeEventListener('click', clickHandler, true)
  const prevCursor = document.documentElement.style.cursor
  document.documentElement.style.cursor = 'crosshair'
  const done = (): void => {
    document.removeEventListener('click', handler, true)
    document.removeEventListener('keydown', onKey, true)
    document.documentElement.style.cursor = prevCursor
    clickHandler = undefined
  }
  const onKey = (e: KeyboardEvent): void => { if (e.key === 'Escape') done() }
  const handler = (e: MouseEvent): void => {
    const el = e.target as Element | null
    if (!el || el.closest('[data-tts-ui]')) return
    // Consume this click so it doesn't also follow a link or toggle a control.
    e.preventDefault(); e.stopPropagation()
    done()
    void startReading(articleMap(el))
  }
  clickHandler = handler
  document.addEventListener('click', handler, true)
  document.addEventListener('keydown', onKey, true)
}

async function resumeReading(): Promise<void> {
  const pos = await loadPosition(location.href)
  await startReading(articleMap(), { from: pos?.sentenceIndex ?? 0, savePos: true })
}

/** Register page-level listeners. Guarded so a programmatic re-injection
 *  (popup fallback) can't attach duplicate handlers. */
function init(): void {
  document.addEventListener('mouseup', (e) => {
    if (!extensionAlive()) { teardown(); return } // orphaned copy: stay silent
    // Ignore clicks on our own UI: rebuilding the button on its own mouseup
    // would detach it before its click event fires.
    if ((e.target as Element | null)?.closest?.('[data-tts-ui]')) return
    const sel = window.getSelection()
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) return
    if (sel.toString().trim().length < 2) return
    showSelectionButton(sel.getRangeAt(0).cloneRange())
  })

  chrome.runtime.onMessage.addListener((msg: { type: string }, _sender, sendResponse) => {
    if (msg.type === 'ping') { sendResponse({ pong: true }); return }
    if (msg.type === 'read-article') void startReading(articleMap(), { savePos: true })
    if (msg.type === 'read-from-click') enableClickToStart()
    if (msg.type === 'resume') void resumeReading()
  })
}

/** False once the extension is reloaded/updated and this copy is orphaned. */
function extensionAlive(): boolean {
  try { return !!chrome.runtime?.id } catch { return false }
}

// After an extension reload, the old (orphaned) copy still shares this
// isolated world, so a plain boolean guard would block the fresh injection
// from attaching listeners. The guard asks the previous copy if it's alive.
if (!window.__ttsReaderAlive?.()) {
  window.__ttsReaderAlive = extensionAlive
  init()
}
