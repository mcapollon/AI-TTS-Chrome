# Natural TTS Reader (Chrome extension)

Reads any webpage aloud with natural ElevenLabs voices. Built for long-form / spiritual book reading (including Sanskrit-translated-to-English texts with diacritics).

## Install (dev)
1. `npm install`
2. `npm run build`
3. Chrome → `chrome://extensions` → enable Developer mode → **Load unpacked** → select the `dist/` folder.
4. Open the extension **Options**, paste your ElevenLabs API key, pick a voice, **Save**.

## Use
- **Selection:** highlight text → click the floating **▶ Read** button.
- **Article:** popup → **Read this article** (auto-detects the main body, skips nav/ads).
- **Click-to-start:** popup → **Click a paragraph to start** → click where to begin; reads to end of page.
- **Resume:** popup → **Resume where I left off** (position remembered per URL).
- Floating bar: play/pause, skip ±sentence, speed (0.75x–2x).

## How it works
- **Content script** owns the page: selection/click detection, playback, sentence highlight (CSS Custom Highlight API), auto-scroll, position tracking.
- **Service worker** calls ElevenLabs and caches audio in IndexedDB (LRU, 500 MB default). Re-reading a passage is free + instant.
- **Prefetch:** the next 3 sentences are fetched ahead so playback never stutters; old buffers are revoked to keep memory flat over a whole book.
- Default model `eleven_turbo_v2_5` (natural, low latency, cheaper); switch to `eleven_multilingual_v2` for max quality in Options.

## Dev
- `npm run dev` — Vite with HMR.
- `npm test` — Vitest unit tests (segmentation, cache key, prefetch queue, audio cache + LRU, ElevenLabs client, position store).
- `npm run build` — production bundle to `dist/`.

## Privacy
Your API key is stored locally (`chrome.storage.local`) and only ever sent to `api.elevenlabs.io`. No backend, no telemetry. Cached audio lives in IndexedDB on your machine; clear it any time from Options.
