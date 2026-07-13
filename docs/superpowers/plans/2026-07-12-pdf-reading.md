# PDF Reading Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let the extension read PDFs — online PDFs (opened via the popup) and any local PDF (file picker / drag-drop) — in a dedicated reader page.

**Architecture:** A new extension **reader page** parses the PDF with PDF.js (in-page, since Chrome's PDF viewer DOM is off-limits and MV3 service workers are ephemeral), assembles paragraph text, feeds it through the existing `segment()` → `Player` → TTS-worker → ElevenLabs pipeline, and highlights the active sentence. Online PDF bytes are fetched by the service worker under the existing `activeTab` grant and handed to the reader via a `chrome.storage.session` token — no new broad permissions.

**Tech Stack:** TypeScript, Vite + `@crxjs/vite-plugin`, `pdfjs-dist`, Vitest (jsdom), Chrome MV3.

**Spec:** `docs/superpowers/specs/2026-07-12-pdf-reading-design.md`

---

## File Structure

**Create:**
- `src/core/pdfAssemble.ts` — pure heuristic: positioned text chunks → paragraph text. Fully unit-tested.
- `src/core/pdfText.ts` — `extractPdfText(bytes)`: PDF.js load + per-page `getTextContent()` → `pdfAssemble`. Thin I/O wrapper (imports the PDF.js worker via `?url`, so it is NOT imported by unit tests).
- `src/popup/pdfTab.ts` — `isPdfUrl(url)` pure helper. Unit-tested.
- `src/reader/reader.html` — reader page markup + styles.
- `src/reader/reader.ts` — reader page logic.
- `tests/core/pdfAssemble.test.ts`, `tests/popup/pdfTab.test.ts`.

**Modify:**
- `package.json` — add `pdfjs-dist`.
- `src/core/types.ts` — add `fetchPdf` request/response to the worker protocol.
- `src/worker/index.ts` — handle `fetchPdf` (fetch bytes → base64 → session token).
- `vite.config.ts` — register `src/reader/reader.html` as a build input.
- `src/popup/popup.html` + `src/popup/popup.ts` — "Read this PDF" (PDF tabs) + "Open PDF reader" (always).

**Not modified:** `manifest.ts` (no new permissions; reader is our own page opened via `chrome.runtime.getURL`). `Player`, `PlayBar`, `segment` reused unchanged.

---

### Task 1: Add PDF.js dependency

**Files:**
- Modify: `package.json`

- [ ] **Step 1: Install pdfjs-dist**

Run: `npm install pdfjs-dist`
Expected: `pdfjs-dist` appears under `dependencies` in `package.json`; `npm` exits 0.

- [ ] **Step 2: Confirm the worker build filename**

Run: `ls node_modules/pdfjs-dist/build/`
Expected: a `pdf.mjs` and a `pdf.worker.min.mjs` (or `pdf.worker.mjs`). Note the exact worker filename — Task 3 imports it. If it is `pdf.worker.mjs` (no `.min`), use that path in Task 3 instead.

- [ ] **Step 3: Commit**

```bash
git add package.json package-lock.json
git commit -m "chore: add pdfjs-dist for PDF text extraction"
```

---

### Task 2: PDF text assembly (pure heuristic)

**Files:**
- Create: `src/core/pdfAssemble.ts`
- Test: `tests/core/pdfAssemble.test.ts`

- [ ] **Step 1: Write the failing tests**

```typescript
// tests/core/pdfAssemble.test.ts
import { describe, it, expect } from 'vitest'
import { assembleText, type TextChunk } from '../../src/core/pdfAssemble'

const c = (str: string, y: number, hasEOL: boolean): TextChunk => ({ str, y, hasEOL })

describe('assembleText', () => {
  it('joins a hyphenated line break into one word', () => {
    expect(assembleText([c('exam-', 100, true), c('ple', 88, false)])).toBe('example')
  })

  it('turns a soft line wrap (small gap) into a single space', () => {
    expect(assembleText([c('foo', 100, true), c('bar', 90, false)])).toBe('foo bar')
  })

  it('turns a large vertical gap into a paragraph break', () => {
    expect(assembleText([c('foo', 100, true), c('bar', 78, false)])).toBe('foo\n\nbar')
  })

  it('concatenates same-line runs without inserting spaces mid-word', () => {
    expect(assembleText([c('hel', 100, false), c('lo', 100, false)])).toBe('hello')
  })

  it('collapses redundant whitespace', () => {
    expect(assembleText([c('foo   ', 100, false), c('bar', 100, false)])).toBe('foo bar')
  })

  it('returns empty string for no chunks', () => {
    expect(assembleText([])).toBe('')
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/core/pdfAssemble.test.ts`
Expected: FAIL — cannot resolve `../../src/core/pdfAssemble`.

- [ ] **Step 3: Write the implementation**

```typescript
// src/core/pdfAssemble.ts

/** A single positioned text run from one PDF page, in reading order.
 *  `y` is the PDF-space vertical position (transform[5]); it increases upward,
 *  so a line lower on the page has a smaller y. */
export interface TextChunk {
  str: string
  y: number
  hasEOL: boolean
}

/** Above this downward gap (in PDF units) between two lines, treat the break as
 *  a paragraph boundary rather than a soft wrap. */
const PARA_GAP = 14

/** Join one page's positioned text chunks (in reading order) into paragraph
 *  text. Heuristics: hyphenated line breaks rejoin into one word; a soft wrap
 *  becomes a space; a large vertical gap becomes a blank line; same-line runs
 *  concatenate directly (PDF.js already emits explicit space runs). */
export function assembleText(chunks: TextChunk[]): string {
  let out = ''
  for (let i = 0; i < chunks.length; i++) {
    const cur = chunks[i]
    out += cur.str
    const next = chunks[i + 1]
    if (!next) break
    if (cur.hasEOL) {
      if (/[A-Za-z]-$/.test(cur.str)) {
        out = out.slice(0, -1) // drop hyphen, join with no separator
        continue
      }
      out += cur.y - next.y > PARA_GAP ? '\n\n' : ' '
    }
    // non-EOL: same visual line, concatenate directly
  }
  return out.replace(/[ \t]{2,}/g, ' ').replace(/\n{3,}/g, '\n\n').trim()
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/core/pdfAssemble.test.ts`
Expected: PASS (6 passed).

- [ ] **Step 5: Commit**

```bash
git add src/core/pdfAssemble.ts tests/core/pdfAssemble.test.ts
git commit -m "feat: PDF text assembly heuristic (chunks -> paragraphs)"
```

---

### Task 3: PDF extraction wrapper (PDF.js)

**Files:**
- Create: `src/core/pdfText.ts`

No unit test: this is a thin wrapper over PDF.js I/O and pulls in the worker asset via `?url` (which Vitest cannot resolve). The testable logic lives in `pdfAssemble.ts`. Verified end-to-end in Task 6.

- [ ] **Step 1: Write the implementation**

```typescript
// src/core/pdfText.ts
import * as pdfjs from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { assembleText, type TextChunk } from './pdfAssemble'

// PDF.js runs its parser in a Web Worker loaded from this extension's own origin
// (same-origin; no web_accessible_resources needed). The `?url` import makes Vite
// emit the worker as a build asset and hands back its URL.
pdfjs.GlobalWorkerOptions.workerSrc = workerUrl

/** Thrown when the PDF is encrypted / password-protected. */
export class PdfPasswordError extends Error {}
/** Thrown when the PDF has no extractable text (e.g. a scanned image). */
export class PdfNoTextError extends Error {}

/** Extract plain paragraph text from PDF bytes. */
export async function extractPdfText(bytes: ArrayBuffer): Promise<string> {
  let doc
  try {
    doc = await pdfjs.getDocument({ data: new Uint8Array(bytes) }).promise
  } catch (e) {
    if ((e as { name?: string }).name === 'PasswordException') throw new PdfPasswordError()
    throw e
  }

  const pages: string[] = []
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p)
    const content = await page.getTextContent()
    const chunks: TextChunk[] = []
    for (const item of content.items) {
      if (!('str' in item)) continue // skip TextMarkedContent markers
      chunks.push({ str: item.str, y: item.transform[5], hasEOL: item.hasEOL })
    }
    pages.push(assembleText(chunks))
  }

  const text = pages.join('\n\n').trim()
  if (!text) throw new PdfNoTextError()
  return text
}
```

- [ ] **Step 2: Typecheck**

Run: `npx tsc --noEmit`
Expected: no errors from `src/core/pdfText.ts`. (If `pdf.worker.min.mjs` was not the filename found in Task 1 Step 2, correct the import path now.)

- [ ] **Step 3: Commit**

```bash
git add src/core/pdfText.ts
git commit -m "feat: extractPdfText via PDF.js (password/no-text errors)"
```

---

### Task 4: PDF-tab URL detection helper

**Files:**
- Create: `src/popup/pdfTab.ts`
- Test: `tests/popup/pdfTab.test.ts`

- [ ] **Step 1: Write the failing tests**

```typescript
// tests/popup/pdfTab.test.ts
import { describe, it, expect } from 'vitest'
import { isPdfUrl } from '../../src/popup/pdfTab'

describe('isPdfUrl', () => {
  it('matches a plain .pdf URL', () => {
    expect(isPdfUrl('https://example.com/paper.pdf')).toBe(true)
  })
  it('matches case-insensitively and ignores the query string', () => {
    expect(isPdfUrl('https://example.com/A.PDF?download=1')).toBe(true)
  })
  it('matches when a hash follows the path', () => {
    expect(isPdfUrl('https://example.com/doc.pdf#page=3')).toBe(true)
  })
  it('rejects a non-PDF page', () => {
    expect(isPdfUrl('https://example.com/article.html')).toBe(false)
  })
  it('rejects a chrome:// page', () => {
    expect(isPdfUrl('chrome://settings')).toBe(false)
  })
  it('rejects a non-URL string', () => {
    expect(isPdfUrl('not a url')).toBe(false)
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/popup/pdfTab.test.ts`
Expected: FAIL — cannot resolve `../../src/popup/pdfTab`.

- [ ] **Step 3: Write the implementation**

```typescript
// src/popup/pdfTab.ts

/** True when the URL's path ends in `.pdf` (case-insensitive), ignoring any
 *  query string or hash. Used to offer "Read this PDF" on PDF tabs. */
export function isPdfUrl(url: string): boolean {
  try {
    return /\.pdf$/i.test(new URL(url).pathname)
  } catch {
    return false
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/popup/pdfTab.test.ts`
Expected: PASS (6 passed).

- [ ] **Step 5: Commit**

```bash
git add src/popup/pdfTab.ts tests/popup/pdfTab.test.ts
git commit -m "feat: isPdfUrl helper for PDF-tab detection"
```

---

### Task 5: Worker `fetchPdf` handler + protocol types

**Files:**
- Modify: `src/core/types.ts`
- Modify: `src/worker/index.ts`

- [ ] **Step 1: Add the protocol variants to `types.ts`**

In `src/core/types.ts`, add `fetchPdf` to both unions.

In `WorkerRequest` (after the `addSharedVoice` line):
```typescript
  | { type: 'addSharedVoice'; ownerId: string; voiceId: string; name: string }
  | { type: 'fetchPdf'; url: string }
```

In `WorkerResponse` (after the `addSharedVoice` line):
```typescript
  | { type: 'addSharedVoice'; ok: true; voiceId: string }
  // token keys base64 PDF bytes stashed in chrome.storage.session for the reader
  | { type: 'fetchPdf'; ok: true; token: string }
```

- [ ] **Step 2: Let `fetchPdf` bypass the API-key guard**

In `src/worker/index.ts`, change the guard on line 25 so `fetchPdf` (which needs no API key) is exempt:
```typescript
  if (!settings.apiKey && msg.type !== 'cacheStats' && msg.type !== 'cacheClear' && msg.type !== 'fetchPdf') {
    return { type: 'error', ok: false, error: 'NO_API_KEY' }
  }
```

- [ ] **Step 3: Add the `fetchPdf` case**

In `src/worker/index.ts`, add a case inside the `switch (msg.type)` block (e.g. after the `addSharedVoice` case). It reuses the existing `toBase64` helper:
```typescript
      case 'fetchPdf': {
        const resp = await fetch(msg.url)
        if (!resp.ok) throw new Error(`Fetch failed (HTTP ${resp.status})`)
        const b64 = toBase64(await resp.arrayBuffer())
        const token = crypto.randomUUID()
        await chrome.storage.session.set({ [`pdf:${token}`]: b64 })
        return { type: 'fetchPdf', ok: true, token }
      }
```

- [ ] **Step 4: Typecheck**

Run: `npx tsc --noEmit`
Expected: no errors. (The `switch` is now exhaustive over the extended union.)

- [ ] **Step 5: Commit**

```bash
git add src/core/types.ts src/worker/index.ts
git commit -m "feat: worker fetchPdf handler (activeTab fetch -> session token)"
```

---

### Task 6: Reader page

**Files:**
- Modify: `vite.config.ts`
- Create: `src/reader/reader.html`
- Create: `src/reader/reader.ts`

- [ ] **Step 1: Register the reader page as a build input**

Replace `vite.config.ts` with:
```typescript
import { defineConfig } from 'vite'
import { crx } from '@crxjs/vite-plugin'
import manifest from './src/manifest'

export default defineConfig({
  plugins: [crx({ manifest })],
  build: {
    rollupOptions: {
      // Extra HTML entry point (not referenced from the manifest). crxjs merges
      // this with its own inputs and emits it at dist/src/reader/reader.html.
      input: { reader: 'src/reader/reader.html' },
    },
  },
})
```

- [ ] **Step 2: Create `src/reader/reader.html`**

```html
<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>Natural TTS — PDF Reader</title>
    <style>
      :root {
        --bg: #15110d; --surface: #211b15; --line: rgba(255,240,220,.09);
        --text: #f3ece1; --muted: #a89c8a; --amber: #ffb454; --amber-ink: #1a1206;
      }
      * { box-sizing: border-box; }
      body {
        margin: 0; padding: 0; color: var(--text); background: var(--bg);
        font-family: "Hanken Grotesk", system-ui, sans-serif; font-size: 18px; line-height: 1.7;
      }
      .wrap { max-width: 720px; margin: 0 auto; padding: 48px 24px 140px; }
      h1 { font-family: "Fraunces", Georgia, serif; font-size: 22px; font-weight: 600; margin: 0 0 24px; }
      #drop {
        border: 2px dashed var(--line); border-radius: 14px; padding: 48px 24px;
        text-align: center; color: var(--muted); cursor: pointer; transition: border-color .15s ease;
      }
      #drop:hover, #drop.over { border-color: var(--amber); color: var(--text); }
      #drop button {
        margin-top: 14px; padding: 10px 16px; font: inherit; font-weight: 600; cursor: pointer;
        color: var(--amber-ink); background: var(--amber); border: none; border-radius: 10px;
      }
      #status { color: var(--muted); margin: 16px 0; min-height: 1.4em; }
      #text { white-space: pre-wrap; }
      .sent { border-radius: 4px; padding: 0 1px; }
      .sent.active { background: var(--amber); color: var(--amber-ink); }
      @media (prefers-color-scheme: light) {
        :root { --bg: #fbf7f0; --surface: #fff; --line: rgba(0,0,0,.12); --text: #201a12; --muted: #6b6155; }
      }
    </style>
  </head>
  <body>
    <div class="wrap">
      <h1>Natural TTS — PDF Reader</h1>
      <div id="drop">
        Drop a PDF here
        <input id="file" type="file" accept="application/pdf,.pdf" hidden />
        <div><button id="browse" type="button">Browse…</button></div>
      </div>
      <p id="status"></p>
      <div id="text"></div>
    </div>
    <script type="module" src="./reader.ts"></script>
  </body>
</html>
```

- [ ] **Step 3: Create `src/reader/reader.ts`**

```typescript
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
let paused = false
let started = false

const setStatus = (m: string): void => { statusEl.textContent = m }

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
  clearHl(); spans = []; paused = false; started = false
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
  setStatus('Ready — press ▶ to start.')

  player = new Player(sentences, settings.voiceId, settings.modelId, {
    onSentence: (i) => highlight(i),
    onError: (msg) => setStatus(msg === 'NO_API_KEY' ? 'Set your API key in options.' : `TTS error: ${msg}`),
    onEnd: () => { clearHl(); started = false; paused = false }, // reset so ▶ can replay
  })
  player.setSpeed(settings.speed)

  bar = new PlayBar({
    onPlayPause: () => {
      // First press starts playback (satisfies the browser autoplay gesture rule).
      if (!started) { started = true; setStatus(''); void player!.start(0); return }
      paused ? player!.resume() : player!.pause()
      paused = !paused
    },
    onSkip: (d) => { if (started) player!.skip(d) },
    onSpeed: (r) => player!.setSpeed(r),
    onClose: () => teardown(),
  })
  bar.mount()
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
fileEl.addEventListener('change', () => { const f = fileEl.files?.[0]; if (f) void loadFromFile(f) })
dropEl.addEventListener('dragover', (e) => { e.preventDefault(); dropEl.classList.add('over') })
dropEl.addEventListener('dragleave', () => dropEl.classList.remove('over'))
dropEl.addEventListener('drop', (e) => {
  e.preventDefault(); dropEl.classList.remove('over')
  const f = e.dataTransfer?.files?.[0]
  if (f) void loadFromFile(f)
})

const srcToken = new URLSearchParams(location.search).get('src')
if (srcToken) void loadFromToken(srcToken)
```

- [ ] **Step 4: Typecheck**

Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 5: Build and verify the reader page is emitted**

Run: `npm run build`
Expected: build succeeds; `dist/src/reader/reader.html` exists.
Run: `ls dist/src/reader/`
Expected: `reader.html` present. (If crxjs emitted it at a different path, note the actual path — Task 7 `openReader()` must point at it.)

- [ ] **Step 6: Manual verification (drag-drop path)**

1. `chrome://extensions` → enable Developer mode → "Load unpacked" → select `dist/`.
2. Ensure an API key + voice are set in the extension Options (needed for audio).
3. Open the reader directly: from the extension's service-worker console or a new tab, navigate to `chrome-extension://<id>/src/reader/reader.html`.
4. Drag a text-based PDF onto the drop zone (or use Browse…).
5. Expected: extracted text renders; status shows "Ready — press ▶ to start."; pressing ▶ on the play bar reads aloud and highlights each sentence, scrolling to it.
6. Try a scanned/image-only PDF → status: "No selectable text found (looks like a scanned image)." Try a password-protected PDF → "This PDF is password-protected."

- [ ] **Step 7: Commit**

```bash
git add vite.config.ts src/reader/reader.html src/reader/reader.ts
git commit -m "feat: PDF reader page (parse, render, highlight, play)"
```

---

### Task 7: Popup wiring

**Files:**
- Modify: `src/popup/popup.html`
- Modify: `src/popup/popup.ts`

- [ ] **Step 1: Add the two buttons to `popup.html`**

In `src/popup/popup.html`, immediately after the existing `#resume` button (line 183), add:
```html
      <button id="pdf" style="display:none"><span class="ico">📄</span> Read this PDF</button>
      <button id="pdfreader"><span class="ico">📂</span> Open PDF reader</button>
```

- [ ] **Step 2: Wire the buttons in `popup.ts`**

In `src/popup/popup.ts`, add the import at the top (next to the other imports):
```typescript
import { isPdfUrl } from './pdfTab'
```

Then append this block (after the existing `document.getElementById('opts')!...` line, before `initVoices`):
```typescript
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
    const res = await ask({ type: 'fetchPdf', url: tab.url })
    if (res.type === 'fetchPdf' && res.ok) openReader(res.token)
    else alert('[TTS] Could not fetch this PDF automatically — download it and drop it into the reader.')
  })
  document.getElementById('pdfreader')!.addEventListener('click', () => openReader())
}
void initPdf()
```

- [ ] **Step 3: Typecheck**

Run: `npx tsc --noEmit`
Expected: no errors (`ask` already imported in `popup.ts`; `fetchPdf` response is in the union).

- [ ] **Step 4: Build**

Run: `npm run build`
Expected: build succeeds.

- [ ] **Step 5: Manual verification (online PDF path)**

1. Reload the unpacked extension at `chrome://extensions`.
2. Open an online PDF in a tab, e.g. `https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf`.
3. Click the extension icon → the popup shows "📄 Read this PDF".
4. Click it → a reader tab opens, extracts the text, and (after pressing ▶) reads it aloud with highlighting.
5. On a normal web page, "Read this PDF" is hidden; "Open PDF reader" is always present and opens the empty reader with the drop zone.

- [ ] **Step 6: Commit**

```bash
git add src/popup/popup.html src/popup/popup.ts
git commit -m "feat: popup 'Read this PDF' + 'Open PDF reader' entries"
```

---

### Task 8: Full verification

**Files:** none (verification only)

- [ ] **Step 1: Run the whole test suite**

Run: `npm test`
Expected: all suites pass, including `pdfAssemble` and `pdfTab`.

- [ ] **Step 2: Typecheck the whole project**

Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 3: Production build**

Run: `npm run build`
Expected: succeeds; `dist/src/reader/reader.html` and the PDF.js worker asset exist under `dist/`.

- [ ] **Step 4: End-to-end checklist (load unpacked `dist/`)**

Verify each, with an API key + voice configured:
- Online PDF tab → popup "Read this PDF" → reads aloud with highlight. ✅
- Local PDF via drag-drop onto the reader → reads aloud. ✅
- Local PDF via "Browse…" → reads aloud. ✅
- Scanned/image PDF → "No selectable text found…" message. ✅
- Password PDF → "This PDF is password-protected." message. ✅
- Normal web article still reads via the existing "Read this article" flow (no regression). ✅

- [ ] **Step 5: Final commit (if any polish changes were made)**

```bash
git add -A
git commit -m "test: verify PDF reading end-to-end"
```

---

## Self-Review

**Spec coverage:**
- Dedicated reader page → Task 6. ✅
- PDF.js extraction + paragraph assembly → Tasks 1–3. ✅
- Online tab detection + "Read this PDF" → Tasks 4, 7. ✅
- File picker / drag-drop → Task 6. ✅
- `activeTab` worker fetch → session-token handoff → Task 5 (worker) + Task 6 (reader read) + Task 7 (popup). ✅
- No new broad permissions (manifest untouched) → confirmed in File Structure. ✅
- Error handling (password / scanned / fetch-fail / no-key) → Task 6 (`start`, `loadFromToken`) + Task 7 (fetch-fail alert). ✅
- Testing (assembly + tab detection) → Tasks 2, 4. ✅
- v1 limits (no OCR, ~10MB online cap, no file:// auto-detect, no resume) → honored (scanned detected; local file picker any-size; online via activeTab only). ✅

**Type consistency:** `TextChunk { str, y, hasEOL }` defined in `pdfAssemble.ts`, consumed in `pdfText.ts`. `fetchPdf` request `{ url }` / response `{ token }` consistent across `types.ts`, `worker/index.ts`, `popup.ts`, and the reader's `pdf:${token}` session key. `extractPdfText`, `PdfPasswordError`, `PdfNoTextError`, `isPdfUrl`, `openReader` names consistent across tasks. ✅

**Placeholder scan:** No TBD/TODO; every code step shows complete code; every command has an expected result. ✅
