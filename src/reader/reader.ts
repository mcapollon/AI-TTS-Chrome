// src/reader/reader.ts
import '../fonts/fonts.css'
import { extractPdfText, PdfPasswordError, PdfNoTextError } from '../core/pdfText'
import { segment } from '../core/segment'
import { Player } from '../content/player'
import { PlayBar } from '../content/playbar'
import { getSettings } from '../shared/settings'

const dropEl = document.getElementById('drop') as HTMLElement
const fileEl = document.getElementById('file') as HTMLInputElement
const browseEl = document.getElementById('browse') as HTMLButtonElement
const statusEl = document.getElementById('status') as HTMLElement
const textEl = document.getElementById('text') as HTMLElement

let player: Player | undefined
let bar: PlayBar | undefined
let spans: HTMLElement[] = []
let started = false

const setStatus = (m: string): void => { statusEl.textContent = m }
const reportErr = (e: unknown): void => setStatus(`Could not read this PDF: ${(e as Error).message}`)

function base64ToBytes(b64: string): ArrayBuffer {
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out.buffer
}

function clearHl(): void { for (const el of spans) el.classList.remove('active') }

function highlight(i: number): void {
  clearHl()
  const el = spans[i]
  if (el) { el.classList.add('active'); el.scrollIntoView({ block: 'center', behavior: 'smooth' }) }
}

function teardown(): void {
  player?.dispose(); player = undefined
  bar?.remove(); bar = undefined
  clearHl(); spans = []; started = false
  textEl.textContent = ''
  dropEl.style.display = ''
}

function renderSentences(sentences: string[]): void {
  textEl.textContent = ''
  spans = sentences.map(s => {
    const el = document.createElement('span')
    el.className = 'sent'
    el.textContent = s + ' '
    textEl.appendChild(el)
    return el
  })
}

async function start(bytes: ArrayBuffer): Promise<void> {
  teardown()
  setStatus('Extracting text…')
  let text: string
  try {
    text = await extractPdfText(bytes)
  } catch (e) {
    if (e instanceof PdfPasswordError) return setStatus('This PDF is password-protected.')
    if (e instanceof PdfNoTextError) return setStatus('No selectable text found (looks like a scanned image).')
    return setStatus(`Could not read this PDF: ${(e as Error).message}`)
  }

  const settings = await getSettings()
  if (!settings.apiKey) return setStatus('Set your ElevenLabs API key in the extension options.')
  if (!settings.voiceId) return setStatus('Pick a voice in the extension options.')

  const sentences = segment(text).map(s => s.text)
  if (!sentences.length) return setStatus('No readable text found.')

  renderSentences(sentences)
  dropEl.style.display = 'none'
  setStatus('Ready — press ⏯ to start.')

  player = new Player(sentences, settings.voiceId, settings.modelId, {
    onSentence: (i) => highlight(i),
    onError: (msg) => setStatus(msg === 'NO_API_KEY' ? 'Set your API key in options.' : `TTS error: ${msg}`),
    onEnd: () => { clearHl(); started = false },
    onState: (s) => bar?.setState(s),
  })
  player.setSpeed(settings.speed)

  bar = new PlayBar({
    onPlayPause: () => {
      // First press starts playback (satisfies the browser autoplay gesture rule).
      if (!started) { started = true; setStatus(''); void player!.start(0); return }
      // Ask the player, not a local flag: it can stop itself (error, autoplay block).
      player!.isPlaying() ? player!.pause() : player!.resume()
    },
    onSkip: (d) => { if (started) player!.skip(d) },
    onSpeed: (r) => player!.setSpeed(r),
    onClose: () => teardown(),
  }, settings.speed)
  bar.mount()
  bar.setState('paused')
}

async function loadFromFile(file: File): Promise<void> {
  const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')
  if (!isPdf) return setStatus('That is not a PDF file.')
  await start(await file.arrayBuffer())
}

async function loadFromToken(token: string): Promise<void> {
  const key = `pdf:${token}`
  const got = await chrome.storage.session.get(key)
  await chrome.storage.session.remove(key)
  const b64 = got[key] as string | undefined
  if (!b64) return setStatus('Could not load the PDF — download it and drop it here.')
  await start(base64ToBytes(b64))
}

browseEl.addEventListener('click', () => fileEl.click())
dropEl.addEventListener('click', (e) => { if (e.target !== browseEl) fileEl.click() })
fileEl.addEventListener('change', () => { const f = fileEl.files?.[0]; if (f) void loadFromFile(f).catch(reportErr) })
dropEl.addEventListener('dragover', (e) => { e.preventDefault(); dropEl.classList.add('over') })
dropEl.addEventListener('dragleave', () => dropEl.classList.remove('over'))
dropEl.addEventListener('drop', (e) => {
  e.preventDefault(); dropEl.classList.remove('over')
  const f = e.dataTransfer?.files?.[0]
  if (f) void loadFromFile(f).catch(reportErr)
})

const srcToken = new URLSearchParams(location.search).get('src')
if (srcToken) void loadFromToken(srcToken).catch(reportErr)
