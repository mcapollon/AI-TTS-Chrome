# PDF Reading — Design

**Date:** 2026-07-12
**Status:** Approved (design), pending implementation plan

## Problem

The extension cannot read PDFs. It extracts text by injecting a content script
into the page DOM and running Readability (`src/content/articleExtract.ts`). When
Chrome opens a PDF, it renders it in its built-in PDFium viewer — the tab has no
article DOM (just an `<embed>`), and Chrome blocks content-script injection into
that viewer. So `extractArticleText()` returns nothing. The popup already lists
PDFs as unsupported (`src/popup/popup.ts`).

Goal: read PDFs opened online in a tab, **and** any PDF the user has on disk.

## Decisions (from brainstorming)

1. **Dedicated reader page** — a standalone extension page does the parsing,
   playback, and reading-along highlight. Chrome's PDF viewer DOM is off-limits,
   so we render our own text surface instead.
2. **Sources:** online PDF tabs (auto-detected via the popup) **+** a file
   picker / drag-drop in the reader page for any local PDF. **No** `file://`
   tab auto-detection (would force the user to enable "Allow access to file
   URLs"; the file picker covers local files without it).
3. **Online bytes via `activeTab`** — no new broad host permission. When the
   user clicks "Read this PDF", the existing `activeTab` grant lets the service
   worker fetch the current tab's PDF bytes. `<all_urls>` is deliberately
   avoided (privacy weight + Web Store review friction).
4. **PDF.js (`pdfjs-dist`)** for extraction — the only robust option for
   real-world PDFs. ~1MB added to the bundle, accepted.

## Architecture

Parsing happens in the **reader page** (a stable, long-lived extension page), not
the service worker (MV3 workers are ephemeral and can be killed mid-parse).

```
Online:  popup (.pdf tab) → worker fetchPdf [activeTab] → open reader tab w/ bytes
                                                              │
Local:   reader drop/pick File ──────────────────────────────┤
                                                              ▼
                                                   pdfText.ts (PDF.js)
                                                              │ paragraphs
                                                     segment() → sentences
                                                              ▼
                                Player  ⇄  worker(tts)  ⇄  ElevenLabs → audio
                                       │ onSentence(i)
                                       ▼
                              highlight span[i] + scrollIntoView
```

Reused unchanged: `Player` (`src/content/player.ts`), `PlayBar`
(`src/content/playbar.ts`), `segment` (`src/core/segment.ts`), the TTS worker
and audio cache. These are already UI-agnostic.

## Components

### New

**`src/core/pdfText.ts`** — PDF bytes → plain text.
- `extractPdfText(bytes: ArrayBuffer): Promise<string>`
- Loads the document via PDF.js; per page calls `getTextContent()`.
- Assembles `TextItem`s into paragraphs: order items on a line by x; insert a
  paragraph break on large vertical gaps / `hasEOL`; join hyphenated
  line-break fragments (`foo-\nbar` → `foobar`); collapse redundant whitespace.
- The pure assembly logic (items → text) is separated from the PDF.js load call
  so it can be unit-tested without a real PDF.
- Configures `GlobalWorkerOptions.workerSrc` to the bundled PDF.js worker asset.

**`src/reader/reader.html`** + **`src/reader/reader.ts`** — the reader page.
- Empty state: drop-zone + "Browse…" file input. Accepts a dragged/picked PDF.
- If opened with online bytes (see message flow), skips the empty state and
  starts on those bytes.
- Renders extracted text as a column of `<span>` per sentence (index = sentence
  index). Highlighting = toggle a class on `span[i]` + `scrollIntoView`.
- Instantiates `Player` with `onSentence(i)` → highlight; mounts `PlayBar`.
- Reads settings (`getSettings`); shows the same "set API key / pick a voice"
  guards the content script uses.

### Changed

**`src/manifest.ts`**
- Add the reader page. Opened via `chrome.tabs.create({ url:
  chrome.runtime.getURL('src/reader/reader.html') })` — an extension's own page,
  so no `web_accessible_resources` needed for the page itself.
- Ensure the PDF.js worker file is bundled (Vite/crxjs asset). Loaded by the
  reader page (same-origin extension context).
- No new broad permissions — `activeTab` + `scripting` already present.

**`src/core/types.ts`** — extend the worker protocol:
- Request: `{ type: 'fetchPdf'; url: string }`
- Response: `{ type: 'fetchPdf'; ok: true; bytes: string }` (base64, same reason
  as audio: `chrome.runtime` JSON-serialization would drop an ArrayBuffer).

**`src/worker/index.ts`** — handle `fetchPdf`: `fetch(url)` → arrayBuffer →
base64. Note: `fetchPdf` must NOT hit the `NO_API_KEY` guard (it needs no key).

**`src/popup/popup.ts`** + **`src/popup/popup.html`**
- Detect the active tab is a PDF (URL path ends in `.pdf`, case-insensitive,
  query/hash stripped). On a PDF tab, show **"Read this PDF"**.
- "Read this PDF" → `ask({ type: 'fetchPdf', url })` → open the reader tab and
  hand it the bytes.
- Add an always-available **"Open PDF reader"** entry for the file-picker path.

### Handing bytes to the reader

The worker fetches while `activeTab` is valid; the reader (a separate tab) then
needs those bytes. Constraint: fetch inside the `activeTab` window, and don't put
a megabyte in a URL. Concrete mechanism:

1. Worker fetches the PDF, base64-encodes it, stores it in
   `chrome.storage.session` under a one-shot token key, returns the token.
2. Popup opens `reader.html?src=<token>`.
3. Reader reads `chrome.storage.session[token]`, deletes the key, decodes, parses.

`chrome.storage.session` (in-memory, cleared on browser close) is chosen over an
in-worker map because the MV3 worker can be evicted between the fetch and the
reader's read. Its default quota is ~10MB; if a fetched PDF exceeds that, the
store fails and the popup shows the same "download it and drop it into the
reader" fallback as a failed fetch. (Object URLs are unavailable in service
workers, so the blob-URL route is out.)

## Error handling

- **Encrypted / password PDF** — PDF.js throws `PasswordException`; show
  "This PDF is password-protected" and return to the picker.
- **Scanned / image-only PDF** — extraction yields ~no text; detect empty result
  and show "No selectable text found (looks like a scanned image)."
- **`activeTab` fetch fails** (auth-gated or generated PDF) — show "Couldn't fetch
  this PDF automatically — download it and drop it into the reader."
- **No API key / no voice** — reuse the existing guard messaging.

## Testing (TDD)

- `pdfText.ts` paragraph assembly: feed a fixture list of text items (with
  positions / EOL flags / a hyphen break) → assert the joined paragraph text.
  Keeps the PDF.js load out of the unit under test.
- Popup PDF-detection helper: URL variants (`a.pdf`, `a.PDF?x=1`, `a.pdf#p2`,
  `a.html`) → boolean.
- `segment()` already covered.

## Non-goals / v1 limits

- No OCR — scanned image PDFs are out of scope (detected and reported).
- Multi-column / complex-layout PDFs may mis-order text (best-effort heuristic).
- No `file://`-tab auto-detection (file picker covers local files instead).
- Online PDFs are capped by the `chrome.storage.session` quota. Because bytes are
  base64-encoded before storage (~33% inflation), the effective online ceiling is
  ~7.5MB of PDF; larger ones fall back to the file picker (any-size local PDFs
  work there).
- Online `.pdf` URLs that redirect to a different origin won't auto-fetch — the
  `activeTab` grant only covers the current tab's origin, so these fall back to
  the "download it and drop it in the reader" path.
- No resume-position persistence for PDFs in v1 (article resume is unaffected).
