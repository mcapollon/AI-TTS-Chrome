# Natural-Sounding AI TTS Chrome Extension — Design

**Date:** 2026-06-26
**Status:** Approved design, pre-implementation

## Goal

A Chrome (MV3) extension that reads any text on any webpage aloud with the most
natural voice possible. Primary use: reading long-form books, especially
spiritual / Sanskrit-translated-to-English texts. Must be fast and reliable.

## Key Decisions

| Decision | Choice | Rationale |
|----------|--------|-----------|
| TTS engine | ElevenLabs | Best-in-class natural, human-like voices for long-form reading. |
| API key | User-supplied, stored locally | No backend to run; key in `chrome.storage.local`, only ever sent to `api.elevenlabs.io`. |
| Default model | `eleven_turbo_v2_5` | Natural + low latency + ~half cost of multilingual v2 for heavy reading. Switchable to `eleven_multilingual_v2` for max quality. |
| Audio strategy | Non-streaming per-sentence fetch + aggressive prefetch | Low perceived latency *and* simple, reliable caching. Streaming rejected (harder, flakier, marginal gain). |
| Stack | TypeScript + Vite + `@crxjs/vite-plugin` | Modern MV3 tooling, HMR, easy unit testing of core logic. |
| Reading modes | Selection, full-article, click-to-start (all three) | Maximum flexibility for book reading. |
| Caching | IndexedDB audio blobs, LRU | Re-reading a chapter is free + instant; survives restart. |

## Reading Modes

1. **Select + play** — highlight text → floating play button or hotkey → reads selection.
2. **Read whole article** — one click reads main body, auto-detecting/skipping nav/ads (Readability).
3. **Click-to-start** — click any paragraph → reads from there to end of page, continuous.

All three: sentence highlight as it reads, auto-scroll to follow.

## Features (v1)

- Play / pause, adjustable speed 0.5x–2x, skip forward/back by sentence.
- Resume where left off (position memory per URL).
- Voice picker + favorites (calm/warm voices for spiritual reading).
- Pre-fetch next chunk(s) so playback never stutters.

## Architecture (Chrome MV3)

Work is split across MV3 contexts:

| Part | Responsibility |
|------|----------------|
| `manifest.json` | MV3. Permissions: `storage`, `contextMenus`, `activeTab`, `scripting`. Host permission: `https://api.elevenlabs.io/*`. |
| Content script | Owns the page: selection detection, floating play bar UI, click-to-start, article extraction (Readability), sentence highlighting (CSS Custom Highlight API), auto-scroll, **audio playback**, position tracking. |
| Service worker | ElevenLabs fetch, IndexedDB audio cache, prefetch jobs, retry/backoff on 429/5xx. Short jobs only (worker is ephemeral). |
| Popup | Quick controls: play/pause, speed, active voice pick, link to options. |
| Options page | API key entry, voice favorites, default model, cache size cap + clear. |

**Context-boundary rules:**
- Service workers are killed after ~30s idle → the **content script drives playback and holds playback state**; the worker only does short fetch-and-cache jobs.
- Highlighting uses the **CSS Custom Highlight API** (`Range` + `::highlight()`), so page DOM is never mutated (no broken book-site layouts).

## Core Data Flow

```
select / click
  → content: split text into sentences (Intl.Segmenter, handles ā/ṛ/ṃ)
  → content asks worker for sentence audio
  → worker: check IndexedDB (key = sha256(voice|model|text))
       hit  → return blob
       miss → call ElevenLabs TTS → store blob → return
  → content: play blob, highlight sentence, auto-scroll
  → near end of sentence → request prefetch of next 2–3
  → save position to chrome.storage.local[url]
```

## Core Logic (pure, unit-tested)

- `segment(text)` — `Intl.Segmenter('en', {granularity:'sentence'})`. Merges tiny
  fragments (verse numbers, "1.", "Oṁ") into neighbors to avoid choppy playback.
- `cacheKey(voice, model, text)` — `sha256` hex.
- `PrefetchQueue` — tracks playing index, ensures next *k* (default 3) sentences are
  fetched + cached ahead. State machine.
- `positionStore` — read/write `chrome.storage.local[url] = {sentenceIndex, scrollY, ts}`.
- `lruEvict` — evict least-recently-used cache entries past size cap.

## Caching (IndexedDB, in worker)

- Record: `{ key, blob, bytes, createdAt, lastUsed }`.
- Lookup before every fetch. LRU eviction past cap (default 500 MB, configurable).
- Persists across browser restarts.

## Playback (content script)

- One `HTMLAudioElement` fed blob URLs in sequence. `onended` → advance index,
  highlight next, trigger prefetch.
- Speed via `playbackRate` (0.5–2x). Skip ±sentence = jump index. Pause/resume.
- Highlight = `Range` over current sentence + `CSS.highlights`; `scrollIntoView`
  when current sentence is off-view.

## Reliability

- Worker retries 429/5xx with exponential backoff (3 tries), respects `Retry-After`.
- Invalid/missing key → content shows inline prompt → options page.
- Offline + not cached → pause, toast "offline, can't fetch".
- Prefetch failures silent-retry; never block the current sentence.
- Worker death mid-job → content re-requests on next sentence (idempotent via cache).

## Position Memory

`chrome.storage.local[url] = {sentenceIndex, scrollY, ts}`. On revisit, floating bar
offers "Resume where you left off."

## Voices

- Options fetches user's ElevenLabs voices (`GET /v1/voices`); star favorites.
- Popup selects active voice.
- Suggested default: a warm/calm voice for spiritual texts.

## Testing

- **Vitest** for pure logic: `segment`, `cacheKey`, `PrefetchQueue`, `positionStore`,
  `lruEvict`. DOM and ElevenLabs API mocked.
- Manual test matrix: highlight + scroll + all 3 reading modes on real book sites.

## Out of Scope (v1 — YAGNI)

- Custom Sanskrit pronunciation dictionary (future; rely on model's diacritic handling for now).
- Multi-language UI, mobile, audio export/download.

## Security / Privacy

- API key in `chrome.storage.local`, never transmitted anywhere except `api.elevenlabs.io`.
- No third-party backend; no telemetry.
- Host permission scoped to ElevenLabs only.
