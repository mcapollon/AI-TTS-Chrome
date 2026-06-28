# Natural Narrator Voices — Design

**Date:** 2026-06-28
**Status:** Approved design, pre-implementation
**Builds on:** the shipped TTS extension (see 2026-06-26 spec).

## Goal

Make the extension sound markedly more natural — "Morgan Freeman / Bible-narrator"
quality — and give the user far more voice choices by browsing the ElevenLabs
Voice Library inside the extension.

The robotic feel has three independent causes; this feature addresses all three:
1. **Model** — currently `eleven_turbo_v2_5` (speed-optimized, flat). Switch default
   to the expressive `eleven_multilingual_v2`; offer `eleven_v3` as an option.
2. **Voice** — add an in-extension Voice Library browser to find rich narrator voices.
3. **Voice settings** — currently none are sent (flat defaults). Send tuned
   `voice_settings` via a "Narration style" preset.

## Key Decisions

| Decision | Choice |
|----------|--------|
| Default model | `eleven_multilingual_v2` (was `eleven_turbo_v2_5`). |
| Extra model option | `eleven_v3` (most expressive); auto-fallback to multilingual_v2 if the account/request rejects it. Turbo stays selectable for speed. |
| Voice discovery | In-extension ElevenLabs Voice Library browser (search + filter + preview + add). |
| Voice settings | "Narration style" preset → `voice_settings`. Three presets: Natural (default), Expressive, Steady. |
| Settings ownership | The **service worker** reads `modelId` + `voiceSettings` from storage and folds them into the TTS request and the cache key. Content script is unchanged except for the new default model. |

## ElevenLabs API (verified 2026-06-28)

**List shared voices** — `GET https://api.elevenlabs.io/v1/shared-voices`
Query params used: `search`, `category` (`professional` | `famous` | `high_quality`),
`gender`, `age`, `accent`, `language`, `use_cases` (array), `sort`
(`trending` | `created_date` | `usage_character_count_1y` | `cloned_by_count`),
`page_size` (max 100), `page` (default 0). Header `xi-api-key`.
Returned voice fields used: `voice_id`, `public_owner_id`, `name`, `description`,
`preview_url`, `category`, `gender`, `age`, `accent`, `use_case`, `language`.

**Add shared voice** — `POST https://api.elevenlabs.io/v1/voices/add/{public_owner_id}/{voice_id}`
JSON body `{ "new_name": string }`. Returns `{ "voice_id": string }`. Header `xi-api-key`.
A free/low tier account caps custom voices; exceeding it returns an error that must
be surfaced clearly.

**Narration-friendly default filters** for the browser: `category=professional`,
`gender=male`, `use_cases=["narrative_story"]`, `sort=trending`. All user-changeable.

## Voice Settings Presets

`voice_settings` sent on every `eleven_multilingual_v2` / turbo TTS call:

| Preset | stability | similarity_boost | style | use_speaker_boost |
|--------|-----------|------------------|-------|-------------------|
| Natural (default) | 0.45 | 0.75 | 0.30 | true |
| Expressive | 0.30 | 0.75 | 0.55 | true |
| Steady | 0.65 | 0.80 | 0.10 | true |

`eleven_v3` ignores some of these; the same object is sent and unsupported fields
are harmless. (No v3-specific tuning in v1 of this feature — YAGNI.)

## Architecture (delta from existing)

```
src/core/types.ts        + SharedVoice, VoiceSettings, NarrationPreset
                         + WorkerRequest:  { type:'sharedVoices'; filters } | { type:'addSharedVoice'; ownerId; voiceId; name }
                         + WorkerResponse: { type:'sharedVoices'; ok; voices } | { type:'addSharedVoice'; ok; voiceId }
src/core/voiceSettings.ts (new)  voiceSettingsForPreset(preset): VoiceSettings  (pure)
src/core/cacheKey.ts     extend signature: cacheKey(voiceId, modelId, settingsHash, text)
src/worker/elevenlabs.ts + fetchSharedVoices(apiKey, filters): SharedVoice[]
                         + addSharedVoice(apiKey, ownerId, voiceId, name): string
                         ~ fetchTts: include voice_settings in body
src/worker/index.ts      ~ tts handler reads settings.voiceSettings + modelId; folds into cacheKey + request
                         + handle 'sharedVoices' and 'addSharedVoice'
src/shared/settings.ts   + narrationPreset: NarrationPreset (default 'natural')
                         ~ default modelId -> 'eleven_multilingual_v2'
src/options/options.html + Voice Library browser section, + Narration style selector, + Model selector option for v3
src/options/options.ts   + browse/search/filter/preview/add logic, + preset + model persistence
```

## Data Flow — browse & add

```
Options: user sets filters + search
  → ask({type:'sharedVoices', filters})
  → worker GET /v1/shared-voices?<params>  → map → SharedVoice[]
  → Options renders list; ▶ Preview plays preview_url in an <audio> (no cost)
  → user clicks Add
  → ask({type:'addSharedVoice', ownerId, voiceId, name})
  → worker POST /v1/voices/add/{ownerId}/{voiceId} {new_name}
       success → returns new voice_id → Options refreshes account voices (ask 'voices'),
                 sets it active (setSettings{voiceId})
       limit error → alert with message + note to remove a voice on elevenlabs.io
```

## Data Flow — TTS (changed)

```
content → ask({type:'tts', req:{text, voiceId, modelId}})   (modelId from settings, now multilingual_v2)
worker tts:
  settings = getSettings()
  vs = settings.voiceSettings
  key = cacheKey(req.voiceId, req.modelId, hash(vs), req.text)
  cache hit → return
  miss → fetchTts(apiKey, req, vs)  // body: { text, model_id, voice_settings: vs }
       → cache.put → return (base64, as today)
```

## Error Handling

- `fetchSharedVoices` / `addSharedVoice` reuse the existing retry/backoff + `TtsError`
  pattern (429/5xx retried; 4xx thrown with code).
- Add-voice limit (422/400) → surfaced verbatim in Options, not swallowed.
- `eleven_v3` selected but rejected by account → worker catches, retries once with
  `eleven_multilingual_v2`, and the response notes the fallback (logged; playback continues).
- Missing API key → existing NO_API_KEY path.
- Preview audio load failure → inline "preview unavailable", non-fatal.

## Testing

TDD, pure logic and client functions unit-tested with mocked `fetch`:
- `voiceSettingsForPreset('natural'|'expressive'|'steady')` → exact objects.
- `cacheKey` extended arity stays deterministic and order-sensitive.
- `fetchSharedVoices` builds correct URL/query and maps fields; `addSharedVoice`
  builds correct path + body and returns `voice_id`; both surface errors with code.
- `fetchTts` includes `voice_settings` in the request body.
Browser/preview DOM and the Options UI are manual-tested.

## Out of Scope (v1 — YAGNI)

- Per-voice advanced sliders (only the 3 presets for now).
- v3-specific audio tags / emotion markup.
- Removing voices from the account (done on elevenlabs.io).
- Voice search history / favorites in the library (account favorites already exist).

## Privacy

Unchanged: API key local, only sent to `api.elevenlabs.io`. Shared-voice browsing and
preview hit ElevenLabs only. No new permissions (the existing host permission covers it).
