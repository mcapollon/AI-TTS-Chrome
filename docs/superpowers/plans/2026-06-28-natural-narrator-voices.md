# Natural Narrator Voices Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the extension sound natural (expressive model + tuned voice settings) and let the user browse/add ElevenLabs Voice Library voices in Options.

**Architecture:** Default model flips to `eleven_multilingual_v2` (+ `eleven_v3` option with fallback). The service worker folds a narration-preset `voice_settings` object into every TTS request and the cache key. Two new ElevenLabs client calls (`fetchSharedVoices`, `addSharedVoice`) back a Voice Library browser in the Options page.

**Tech Stack:** TypeScript, Vitest, ElevenLabs REST (`/v1/shared-voices`, `/v1/voices/add/...`, `/v1/text-to-speech` with `voice_settings`).

---

## File Structure

```
src/core/types.ts          MODIFY  extend ModelId; add VoiceSettings, NarrationPreset, SharedVoice, SharedVoiceFilters; new Worker message variants
src/core/voiceSettings.ts  CREATE  voiceSettingsForPreset(preset) — pure
src/core/cacheKey.ts       MODIFY  add settingsHash param (4-arg)
tests/core/cacheKey.test.ts MODIFY adjust calls to new arity
src/worker/elevenlabs.ts   MODIFY  fetchTts gains voice_settings; add fetchSharedVoices, addSharedVoice
tests/worker/elevenlabs.test.ts MODIFY add tests for new behavior
src/shared/settings.ts     MODIFY  add narrationPreset + derived voiceSettings; default model -> multilingual_v2
src/worker/index.ts        MODIFY  tts uses voice_settings + new cacheKey + v3 fallback; handle sharedVoices/addSharedVoice
src/options/options.html   MODIFY  narration-style selector, v3 model option, Voice Library browser section
src/options/options.ts     MODIFY  preset + model persistence, browse/preview/add logic
```

---

## Task 1: Types

**Files:** Modify `src/core/types.ts`

- [ ] **Step 1: Extend `ModelId` and add new types**

Find:
```ts
export type ModelId = 'eleven_turbo_v2_5' | 'eleven_multilingual_v2'
```
Replace with:
```ts
export type ModelId = 'eleven_turbo_v2_5' | 'eleven_multilingual_v2' | 'eleven_v3'

export type NarrationPreset = 'natural' | 'expressive' | 'steady'

export interface VoiceSettings {
  stability: number
  similarityBoost: number
  style: number
  useSpeakerBoost: boolean
}

export interface SharedVoice {
  voiceId: string
  publicOwnerId: string
  name: string
  description: string
  previewUrl: string
  category: string
  gender: string
  age: string
  accent: string
  useCase: string
}

export interface SharedVoiceFilters {
  search?: string
  category?: string
  gender?: string
  age?: string
  accent?: string
  language?: string
  useCases?: string[]
  sort?: string
  page?: number
  pageSize?: number
}
```

- [ ] **Step 2: Add the new worker message variants**

Find the `WorkerRequest` union and add these two members (keep the existing ones):
```ts
  | { type: 'sharedVoices'; filters: SharedVoiceFilters }
  | { type: 'addSharedVoice'; ownerId: string; voiceId: string; name: string }
```
Find the `WorkerResponse` union and add these two members (keep the existing ones):
```ts
  | { type: 'sharedVoices'; ok: true; voices: SharedVoice[] }
  | { type: 'addSharedVoice'; ok: true; voiceId: string }
```

- [ ] **Step 3: Verify**

Run: `npx tsc --noEmit`
Expected: EXIT 0.

- [ ] **Step 4: Commit**

```bash
git add src/core/types.ts
git commit -m "feat: types for voice settings + shared voices"
```

---

## Task 2: Narration preset → voice settings (pure, TDD)

**Files:** Create `src/core/voiceSettings.ts`, Test `tests/core/voiceSettings.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, it, expect } from 'vitest'
import { voiceSettingsForPreset } from '../../src/core/voiceSettings'

describe('voiceSettingsForPreset', () => {
  it('natural preset', () => {
    expect(voiceSettingsForPreset('natural')).toEqual({
      stability: 0.45, similarityBoost: 0.75, style: 0.30, useSpeakerBoost: true,
    })
  })
  it('expressive preset', () => {
    expect(voiceSettingsForPreset('expressive')).toEqual({
      stability: 0.30, similarityBoost: 0.75, style: 0.55, useSpeakerBoost: true,
    })
  })
  it('steady preset', () => {
    expect(voiceSettingsForPreset('steady')).toEqual({
      stability: 0.65, similarityBoost: 0.80, style: 0.10, useSpeakerBoost: true,
    })
  })
  it('falls back to natural for unknown input', () => {
    expect(voiceSettingsForPreset('whatever' as never)).toEqual(
      voiceSettingsForPreset('natural'),
    )
  })
})
```

- [ ] **Step 2: Run → RED**

Run: `npx vitest run tests/core/voiceSettings.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `src/core/voiceSettings.ts`**

```ts
import type { NarrationPreset, VoiceSettings } from './types'

const PRESETS: Record<NarrationPreset, VoiceSettings> = {
  natural: { stability: 0.45, similarityBoost: 0.75, style: 0.30, useSpeakerBoost: true },
  expressive: { stability: 0.30, similarityBoost: 0.75, style: 0.55, useSpeakerBoost: true },
  steady: { stability: 0.65, similarityBoost: 0.80, style: 0.10, useSpeakerBoost: true },
}

export function voiceSettingsForPreset(preset: NarrationPreset): VoiceSettings {
  return PRESETS[preset] ?? PRESETS.natural
}
```

- [ ] **Step 4: Run → GREEN (4 pass)**

Run: `npx vitest run tests/core/voiceSettings.test.ts`

- [ ] **Step 5: Commit**

```bash
git add src/core/voiceSettings.ts tests/core/voiceSettings.test.ts
git commit -m "feat: narration preset to voice settings mapping"
```

---

## Task 3: Extend cache key with settings hash (TDD)

**Files:** Modify `src/core/cacheKey.ts`, Modify `tests/core/cacheKey.test.ts`

The cache key must change when voice settings change, so audio regenerates.

- [ ] **Step 1: Update the existing test file to the new 4-arg signature**

Replace the ENTIRE contents of `tests/core/cacheKey.test.ts` with:
```ts
import { describe, it, expect } from 'vitest'
import { cacheKey } from '../../src/core/cacheKey'

describe('cacheKey', () => {
  it('is deterministic for same inputs', async () => {
    const a = await cacheKey('voiceA', 'eleven_multilingual_v2', 's1', 'hello')
    const b = await cacheKey('voiceA', 'eleven_multilingual_v2', 's1', 'hello')
    expect(a).toBe(b)
  })

  it('differs when voice differs', async () => {
    const a = await cacheKey('voiceA', 'eleven_multilingual_v2', 's1', 'hello')
    const b = await cacheKey('voiceB', 'eleven_multilingual_v2', 's1', 'hello')
    expect(a).not.toBe(b)
  })

  it('differs when settings hash differs', async () => {
    const a = await cacheKey('voiceA', 'eleven_multilingual_v2', 's1', 'hello')
    const b = await cacheKey('voiceA', 'eleven_multilingual_v2', 's2', 'hello')
    expect(a).not.toBe(b)
  })

  it('differs when text differs', async () => {
    const a = await cacheKey('voiceA', 'eleven_multilingual_v2', 's1', 'hello')
    const b = await cacheKey('voiceA', 'eleven_multilingual_v2', 's1', 'world')
    expect(a).not.toBe(b)
  })

  it('returns 64-char hex', async () => {
    const a = await cacheKey('v', 'eleven_multilingual_v2', 's', 't')
    expect(a).toMatch(/^[0-9a-f]{64}$/)
  })
})
```

- [ ] **Step 2: Run → RED**

Run: `npx vitest run tests/core/cacheKey.test.ts`
Expected: FAIL — 4th arg not accepted / wrong hashes (current fn ignores a 4th arg, so the "settings hash differs" case fails).

- [ ] **Step 3: Update `src/core/cacheKey.ts`**

```ts
import type { ModelId } from './types'

export async function cacheKey(
  voiceId: string,
  modelId: ModelId | string,
  settingsHash: string,
  text: string,
): Promise<string> {
  const input = `${voiceId} ${modelId} ${settingsHash} ${text}`
  const bytes = new TextEncoder().encode(input)
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('')
}
```

- [ ] **Step 4: Run → GREEN (5 pass)**

Run: `npx vitest run tests/core/cacheKey.test.ts`

- [ ] **Step 5: Commit**

```bash
git add src/core/cacheKey.ts tests/core/cacheKey.test.ts
git commit -m "feat: include voice-settings hash in cache key"
```

---

## Task 4: TTS sends voice_settings (TDD)

**Files:** Modify `src/worker/elevenlabs.ts`, Modify `tests/worker/elevenlabs.test.ts`

- [ ] **Step 1: Add a test for voice_settings in the request body**

Append this `describe` block to `tests/worker/elevenlabs.test.ts` (keep existing tests):
```ts
describe('fetchTts voice_settings', () => {
  it('includes voice_settings in the body when provided', async () => {
    const buf = new Uint8Array([1]).buffer
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(buf, { status: 200 }))
    await fetchTts('KEY',
      { voiceId: 'V', modelId: 'eleven_multilingual_v2', text: 'hi' },
      { stability: 0.45, similarityBoost: 0.75, style: 0.30, useSpeakerBoost: true },
    )
    const body = JSON.parse((spy.mock.calls[0][1] as RequestInit).body as string)
    expect(body.voice_settings).toEqual({
      stability: 0.45, similarity_boost: 0.75, style: 0.30, use_speaker_boost: true,
    })
    expect(body.model_id).toBe('eleven_multilingual_v2')
  })

  it('omits voice_settings when not provided', async () => {
    const buf = new Uint8Array([1]).buffer
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(buf, { status: 200 }))
    await fetchTts('KEY', { voiceId: 'V', modelId: 'eleven_turbo_v2_5', text: 'hi' })
    const body = JSON.parse((spy.mock.calls[0][1] as RequestInit).body as string)
    expect(body.voice_settings).toBeUndefined()
  })
})
```

- [ ] **Step 2: Run → RED**

Run: `npx vitest run tests/worker/elevenlabs.test.ts`
Expected: FAIL — `fetchTts` doesn't accept a 3rd arg / body has no `voice_settings`.

- [ ] **Step 3: Update `fetchTts` in `src/worker/elevenlabs.ts`**

Change the import line:
```ts
import type { SharedVoice, SharedVoiceFilters, TtsRequest, Voice, VoiceSettings } from '../core/types'
```
Replace the whole `fetchTts` function with:
```ts
export async function fetchTts(
  apiKey: string,
  req: TtsRequest,
  voiceSettings?: VoiceSettings,
): Promise<ArrayBuffer> {
  const url = `${BASE}/v1/text-to-speech/${req.voiceId}`
  const body: Record<string, unknown> = { text: req.text, model_id: req.modelId }
  if (voiceSettings) {
    body.voice_settings = {
      stability: voiceSettings.stability,
      similarity_boost: voiceSettings.similarityBoost,
      style: voiceSettings.style,
      use_speaker_boost: voiceSettings.useSpeakerBoost,
    }
  }
  for (let attempt = 0; attempt < MAX_TRIES; attempt++) {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'xi-api-key': apiKey, 'content-type': 'application/json', accept: 'audio/mpeg' },
      body: JSON.stringify(body),
    })
    if (res.ok) return res.arrayBuffer()
    if ((res.status === 429 || res.status >= 500) && attempt < MAX_TRIES - 1) {
      await backoff(attempt, res.headers.get('retry-after'))
      continue
    }
    throw new TtsError(`ElevenLabs TTS failed: ${res.status}`, res.status)
  }
  throw new TtsError('ElevenLabs TTS failed: retries exhausted')
}
```
(The `SharedVoice`/`SharedVoiceFilters` imports are unused until Task 5; if `tsc` complains about unused imports in the meantime, that's fine because Task 5 immediately follows and they're type-only imports that TS does not error on by default.)

- [ ] **Step 4: Run → GREEN (existing + 2 new pass)**

Run: `npx vitest run tests/worker/elevenlabs.test.ts`

- [ ] **Step 5: Commit**

```bash
git add src/worker/elevenlabs.ts tests/worker/elevenlabs.test.ts
git commit -m "feat: send voice_settings on TTS calls"
```

---

## Task 5: fetchSharedVoices (TDD)

**Files:** Modify `src/worker/elevenlabs.ts`, Modify `tests/worker/elevenlabs.test.ts`

- [ ] **Step 1: Add tests**

Append to `tests/worker/elevenlabs.test.ts`:
```ts
import { fetchSharedVoices } from '../../src/worker/elevenlabs'

describe('fetchSharedVoices', () => {
  it('builds the query and maps results', async () => {
    const payload = { voices: [{
      voice_id: 'v1', public_owner_id: 'o1', name: 'Deep Narrator',
      description: 'warm', preview_url: 'http://x/p.mp3', category: 'professional',
      gender: 'male', age: 'old', accent: 'american', use_case: 'narrative_story',
      language: 'en',
    }] }
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify(payload), { status: 200 }))
    const out = await fetchSharedVoices('KEY', {
      search: 'narrator', gender: 'male', useCases: ['narrative_story'],
      category: 'professional', sort: 'trending', page: 0, pageSize: 30,
    })
    const url = spy.mock.calls[0][0] as string
    expect(url).toContain('/v1/shared-voices?')
    expect(url).toContain('search=narrator')
    expect(url).toContain('gender=male')
    expect(url).toContain('use_cases=narrative_story')
    expect(url).toContain('category=professional')
    expect(url).toContain('sort=trending')
    expect(url).toContain('page_size=30')
    expect(out).toEqual([{
      voiceId: 'v1', publicOwnerId: 'o1', name: 'Deep Narrator', description: 'warm',
      previewUrl: 'http://x/p.mp3', category: 'professional', gender: 'male',
      age: 'old', accent: 'american', useCase: 'narrative_story',
    }])
  })

  it('throws with code on failure', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('no', { status: 401 }))
    await expect(fetchSharedVoices('KEY', {})).rejects.toMatchObject({ code: 401 })
  })
})
```

- [ ] **Step 2: Run → RED**

Run: `npx vitest run tests/worker/elevenlabs.test.ts`
Expected: FAIL — `fetchSharedVoices` not exported.

- [ ] **Step 3: Add `fetchSharedVoices` to `src/worker/elevenlabs.ts`**

```ts
export async function fetchSharedVoices(apiKey: string, filters: SharedVoiceFilters): Promise<SharedVoice[]> {
  const p = new URLSearchParams()
  if (filters.search) p.set('search', filters.search)
  if (filters.category) p.set('category', filters.category)
  if (filters.gender) p.set('gender', filters.gender)
  if (filters.age) p.set('age', filters.age)
  if (filters.accent) p.set('accent', filters.accent)
  if (filters.language) p.set('language', filters.language)
  if (filters.useCases) for (const u of filters.useCases) p.append('use_cases', u)
  if (filters.sort) p.set('sort', filters.sort)
  p.set('page', String(filters.page ?? 0))
  p.set('page_size', String(filters.pageSize ?? 30))

  const res = await fetch(`${BASE}/v1/shared-voices?${p.toString()}`, {
    headers: { 'xi-api-key': apiKey },
  })
  if (!res.ok) throw new TtsError(`ElevenLabs shared-voices failed: ${res.status}`, res.status)
  const data = await res.json() as {
    voices: Array<{
      voice_id: string; public_owner_id: string; name: string; description?: string
      preview_url?: string; category?: string; gender?: string; age?: string
      accent?: string; use_case?: string; language?: string
    }>
  }
  return data.voices.map(v => ({
    voiceId: v.voice_id,
    publicOwnerId: v.public_owner_id,
    name: v.name,
    description: v.description ?? '',
    previewUrl: v.preview_url ?? '',
    category: v.category ?? '',
    gender: v.gender ?? '',
    age: v.age ?? '',
    accent: v.accent ?? '',
    useCase: v.use_case ?? '',
  }))
}
```

- [ ] **Step 4: Run → GREEN**

Run: `npx vitest run tests/worker/elevenlabs.test.ts`

- [ ] **Step 5: Commit**

```bash
git add src/worker/elevenlabs.ts tests/worker/elevenlabs.test.ts
git commit -m "feat: fetchSharedVoices (voice library search)"
```

---

## Task 6: addSharedVoice (TDD)

**Files:** Modify `src/worker/elevenlabs.ts`, Modify `tests/worker/elevenlabs.test.ts`

- [ ] **Step 1: Add tests**

Append to `tests/worker/elevenlabs.test.ts`:
```ts
import { addSharedVoice } from '../../src/worker/elevenlabs'

describe('addSharedVoice', () => {
  it('POSTs to the add path with new_name and returns the new voice_id', async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ voice_id: 'new123' }), { status: 200 }))
    const id = await addSharedVoice('KEY', 'owner1', 'voice1', 'Deep Narrator')
    expect(spy.mock.calls[0][0]).toBe('https://api.elevenlabs.io/v1/voices/add/owner1/voice1')
    const init = spy.mock.calls[0][1] as RequestInit
    expect(init.method).toBe('POST')
    expect(JSON.parse(init.body as string)).toEqual({ new_name: 'Deep Narrator' })
    expect(id).toBe('new123')
  })

  it('throws with code when the voice limit is hit', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('limit', { status: 400 }))
    await expect(addSharedVoice('KEY', 'o', 'v', 'n')).rejects.toMatchObject({ code: 400 })
  })
})
```

- [ ] **Step 2: Run → RED**

Run: `npx vitest run tests/worker/elevenlabs.test.ts`
Expected: FAIL — `addSharedVoice` not exported.

- [ ] **Step 3: Add `addSharedVoice` to `src/worker/elevenlabs.ts`**

```ts
export async function addSharedVoice(
  apiKey: string, ownerId: string, voiceId: string, name: string,
): Promise<string> {
  const res = await fetch(`${BASE}/v1/voices/add/${ownerId}/${voiceId}`, {
    method: 'POST',
    headers: { 'xi-api-key': apiKey, 'content-type': 'application/json' },
    body: JSON.stringify({ new_name: name }),
  })
  if (!res.ok) throw new TtsError(`ElevenLabs add-voice failed: ${res.status}`, res.status)
  const data = await res.json() as { voice_id: string }
  return data.voice_id
}
```

- [ ] **Step 4: Run → GREEN**

Run: `npx vitest run tests/worker/elevenlabs.test.ts`

- [ ] **Step 5: Commit**

```bash
git add src/worker/elevenlabs.ts tests/worker/elevenlabs.test.ts
git commit -m "feat: addSharedVoice (add library voice to account)"
```

---

## Task 7: Settings — preset + derived voice settings + default model

**Files:** Modify `src/shared/settings.ts`

No new unit test (thin wrapper; exercised by worker + options). Verify by `tsc` + existing suite.

- [ ] **Step 1: Replace `src/shared/settings.ts` entirely**

```ts
import type { ModelId, NarrationPreset, VoiceSettings } from '../core/types'
import { voiceSettingsForPreset } from '../core/voiceSettings'

export interface Settings {
  apiKey: string
  voiceId: string
  modelId: ModelId
  speed: number
  favorites: string[]
  cacheCapBytes: number
  narrationPreset: NarrationPreset
  voiceSettings: VoiceSettings // derived from narrationPreset on read
}

const DEFAULTS: Settings = {
  apiKey: '',
  voiceId: '',
  modelId: 'eleven_multilingual_v2',
  speed: 1,
  favorites: [],
  cacheCapBytes: 500 * 1024 * 1024,
  narrationPreset: 'natural',
  voiceSettings: voiceSettingsForPreset('natural'),
}

export async function getSettings(): Promise<Settings> {
  const got = await chrome.storage.local.get('settings')
  const merged = { ...DEFAULTS, ...(got.settings as Partial<Settings> | undefined) }
  // narrationPreset is the single source of truth for voiceSettings.
  merged.voiceSettings = voiceSettingsForPreset(merged.narrationPreset)
  return merged
}

export async function setSettings(patch: Partial<Settings>): Promise<Settings> {
  const next = { ...(await getSettings()), ...patch }
  next.voiceSettings = voiceSettingsForPreset(next.narrationPreset)
  await chrome.storage.local.set({ settings: next })
  return next
}
```

- [ ] **Step 2: Verify**

Run: `npx tsc --noEmit` → EXIT 0
Run: `npx vitest run` → all existing tests still green.

- [ ] **Step 3: Commit**

```bash
git add src/shared/settings.ts
git commit -m "feat: narration preset settings + multilingual_v2 default"
```

---

## Task 8: Worker — wire voice settings, v3 fallback, new handlers

**Files:** Modify `src/worker/index.ts`

No new unit test (integration; manual + build). Verify `tsc` + full suite.

- [ ] **Step 1: Update imports at the top of `src/worker/index.ts`**

Replace the import block with:
```ts
import { AudioCache } from './audioCache'
import { fetchTts, fetchVoices, fetchSharedVoices, addSharedVoice, TtsError } from './elevenlabs'
import { cacheKey } from '../core/cacheKey'
import { getSettings } from '../shared/settings'
import type { WorkerRequest, WorkerResponse } from '../core/types'
```

- [ ] **Step 2: Replace the `tts` case body** (inside the `switch` in `handle`)

Find the `case 'tts': { ... }` block and replace it entirely with:
```ts
      case 'tts': {
        const vs = settings.voiceSettings
        const sh = JSON.stringify(vs)
        const key = await cacheKey(msg.req.voiceId, msg.req.modelId, sh, msg.req.text)
        let blob = await cache.get(key)
        if (!blob) {
          let buf: ArrayBuffer
          try {
            buf = await fetchTts(settings.apiKey, msg.req, vs)
          } catch (e) {
            // eleven_v3 may be rejected by some accounts; fall back to multilingual_v2.
            if (e instanceof TtsError && (e.code === 400 || e.code === 422) && msg.req.modelId === 'eleven_v3') {
              buf = await fetchTts(settings.apiKey, { ...msg.req, modelId: 'eleven_multilingual_v2' }, vs)
            } else {
              throw e
            }
          }
          blob = new Blob([buf], { type: 'audio/mpeg' })
          await cache.put(key, blob)
          await cache.evictToFit(settings.cacheCapBytes)
        }
        return { type: 'tts', ok: true, audio: toBase64(await blob.arrayBuffer()) }
      }
```

- [ ] **Step 3: Add the two new cases** (after the `voices` case, before `cacheStats`)

```ts
      case 'sharedVoices':
        return { type: 'sharedVoices', ok: true, voices: await fetchSharedVoices(settings.apiKey, msg.filters) }
      case 'addSharedVoice':
        return { type: 'addSharedVoice', ok: true, voiceId: await addSharedVoice(settings.apiKey, msg.ownerId, msg.voiceId, msg.name) }
```

- [ ] **Step 4: Verify**

Run: `npx tsc --noEmit` → EXIT 0
Run: `npx vitest run` → all green.

- [ ] **Step 5: Commit**

```bash
git add src/worker/index.ts
git commit -m "feat: worker voice_settings + v3 fallback + shared-voice handlers"
```

---

## Task 9: Options — narration style, model, Voice Library browser

**Files:** Modify `src/options/options.html`, Modify `src/options/options.ts`

- [ ] **Step 1: Add markup to `src/options/options.html`**

Immediately AFTER the `<select id="model"> ... </select>` block, insert:
```html
    <label>Narration style</label>
    <select id="preset">
      <option value="natural">Natural (warm, varied — recommended)</option>
      <option value="expressive">Expressive (more emotion)</option>
      <option value="steady">Steady (calm, even)</option>
    </select>
```
Inside the `<select id="model">`, add a third option so it reads:
```html
    <select id="model">
      <option value="eleven_multilingual_v2">Multilingual v2 (natural — recommended)</option>
      <option value="eleven_v3">v3 (most expressive; falls back if unavailable)</option>
      <option value="eleven_turbo_v2_5">Turbo v2.5 (fastest, less natural)</option>
    </select>
```
Immediately BEFORE the `<label>Cache</label>` line, insert the browser section:
```html
    <h2>Browse Voice Library</h2>
    <div class="row">
      <input id="vlSearch" type="text" placeholder="Search (e.g. deep narrator)" />
      <button id="vlGo">Search</button>
    </div>
    <div class="row">
      <select id="vlGender"><option value="">Any gender</option><option value="male">Male</option><option value="female">Female</option></select>
      <select id="vlCategory"><option value="professional">Professional</option><option value="high_quality">High quality</option><option value="famous">Famous</option><option value="">Any</option></select>
      <select id="vlUseCase"><option value="narrative_story">Narration</option><option value="">Any use</option><option value="informative_educational">Educational</option></select>
    </div>
    <div id="vlResults"></div>
```

- [ ] **Step 2: Replace `src/options/options.ts` entirely**

```ts
import { getSettings, setSettings } from '../shared/settings'
import { ask } from '../shared/messaging'
import type { ModelId, NarrationPreset, SharedVoice } from '../core/types'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T

async function load(): Promise<void> {
  const s = await getSettings()
  $<HTMLInputElement>('key').value = s.apiKey
  $<HTMLSelectElement>('model').value = s.modelId
  $<HTMLSelectElement>('preset').value = s.narrationPreset
  $<HTMLInputElement>('speed').value = String(s.speed)
  await renderVoices(s.favorites, s.voiceId)
  await renderCache()
}

async function renderVoices(favorites: string[], active: string): Promise<void> {
  const box = $('voices'); box.innerHTML = ''
  const s = await getSettings()
  if (!s.apiKey) { box.textContent = 'Enter API key and Save to load voices.'; return }
  const res = await ask({ type: 'voices' })
  if (res.type !== 'voices' || !res.ok) { box.textContent = 'Could not load voices.'; return }
  for (const v of res.voices) {
    const row = document.createElement('label')
    const star = document.createElement('input')
    star.type = 'checkbox'; star.checked = favorites.includes(v.voiceId)
    star.addEventListener('change', () => toggleFav(v.voiceId, star.checked))
    const pick = document.createElement('input')
    pick.type = 'radio'; pick.name = 'voice'; pick.checked = v.voiceId === active
    pick.addEventListener('change', () => void setSettings({ voiceId: v.voiceId }))
    row.append(pick, document.createTextNode(' ' + v.name + '  '), star, document.createTextNode(' ★'))
    box.appendChild(row)
  }
}

async function toggleFav(id: string, on: boolean): Promise<void> {
  const s = await getSettings()
  const favorites = on ? [...new Set([...s.favorites, id])] : s.favorites.filter(x => x !== id)
  await setSettings({ favorites })
}

async function renderCache(): Promise<void> {
  const res = await ask({ type: 'cacheStats' })
  if (res.type === 'cacheStats' && res.ok) {
    $('cacheStats').textContent = `${(res.bytes / 1048576).toFixed(1)} MB, ${res.count} clips`
  }
}

// --- Voice Library browser ---
async function browse(): Promise<void> {
  const box = $('vlResults'); box.textContent = 'Searching…'
  const res = await ask({ type: 'sharedVoices', filters: {
    search: $<HTMLInputElement>('vlSearch').value.trim() || undefined,
    gender: $<HTMLSelectElement>('vlGender').value || undefined,
    category: $<HTMLSelectElement>('vlCategory').value || undefined,
    useCases: $<HTMLSelectElement>('vlUseCase').value ? [$<HTMLSelectElement>('vlUseCase').value] : undefined,
    sort: 'trending', pageSize: 30,
  } })
  if (res.type !== 'sharedVoices' || !res.ok) { box.textContent = 'Search failed (check API key).'; return }
  box.innerHTML = ''
  if (!res.voices.length) { box.textContent = 'No matches — try different filters.'; return }
  for (const v of res.voices) box.appendChild(renderSharedVoice(v))
}

function renderSharedVoice(v: SharedVoice): HTMLElement {
  const row = document.createElement('div')
  row.style.cssText = 'border-top:1px solid #ddd;padding:8px 0;display:flex;gap:8px;align-items:center'
  const meta = document.createElement('div')
  meta.style.flex = '1'
  meta.innerHTML = `<strong>${v.name}</strong> <small>${v.gender} ${v.age} ${v.accent}</small><br><small>${v.description}</small>`
  const preview = document.createElement('button')
  preview.textContent = '▶ Preview'
  preview.addEventListener('click', () => playPreview(v.previewUrl, preview))
  const add = document.createElement('button')
  add.textContent = 'Add'
  add.addEventListener('click', () => void addVoice(v, add))
  row.append(meta, preview, add)
  return row
}

let previewAudio: HTMLAudioElement | undefined
function playPreview(url: string, btn: HTMLButtonElement): void {
  if (!url) { btn.textContent = 'no preview'; return }
  previewAudio?.pause()
  previewAudio = new Audio(url)
  previewAudio.onerror = () => { btn.textContent = 'preview unavailable' }
  void previewAudio.play()
}

async function addVoice(v: SharedVoice, btn: HTMLButtonElement): Promise<void> {
  btn.disabled = true; btn.textContent = 'Adding…'
  const res = await ask({ type: 'addSharedVoice', ownerId: v.publicOwnerId, voiceId: v.voiceId, name: v.name })
  if (res.type === 'addSharedVoice' && res.ok) {
    await setSettings({ voiceId: res.voiceId })
    btn.textContent = 'Added ✓'
    const s = await getSettings()
    await renderVoices(s.favorites, s.voiceId)
  } else {
    btn.disabled = false; btn.textContent = 'Add'
    const msg = res.type === 'error' ? res.error : 'failed'
    alert(`Could not add voice: ${msg}\n\nFree accounts cap custom voices — remove one at elevenlabs.io and retry.`)
  }
}

$('vlGo').addEventListener('click', () => void browse())
$('preset').addEventListener('change', () => void setSettings({ narrationPreset: $<HTMLSelectElement>('preset').value as NarrationPreset }))

$('clearCache').addEventListener('click', async () => {
  await ask({ type: 'cacheClear' }); await renderCache()
})

$('save').addEventListener('click', async () => {
  await setSettings({
    apiKey: $<HTMLInputElement>('key').value.trim(),
    modelId: $<HTMLSelectElement>('model').value as ModelId,
    narrationPreset: $<HTMLSelectElement>('preset').value as NarrationPreset,
    speed: Number($<HTMLInputElement>('speed').value),
  })
  $('saved').textContent = 'Saved ✓'
  const s = await getSettings()
  await renderVoices(s.favorites, s.voiceId)
})

void load()
```

- [ ] **Step 3: Verify**

Run: `npx tsc --noEmit` → EXIT 0
Run: `npm run build` → succeeds (manifest + content.js + popup + options bundle).

- [ ] **Step 4: Commit**

```bash
git add src/options/options.html src/options/options.ts
git commit -m "feat: options narration style, model picker, voice library browser"
```

---

## Task 10: Full verification + manual smoke

**Files:** none (verification only)

- [ ] **Step 1: Full unit suite**

Run: `npx vitest run`
Expected: all green — voiceSettings, cacheKey (5), elevenlabs (existing + voice_settings + fetchSharedVoices + addSharedVoice), plus prior suites.

- [ ] **Step 2: Typecheck + build**

Run: `npx tsc --noEmit` → EXIT 0
Run: `npm run build` → success; confirm `dist/content.js` still standalone (postbuild ran).

- [ ] **Step 3: Manual smoke (document results)**

Load `dist/` unpacked, set API key, then:
- Options → Browse Voice Library → Search "deep narrator" → results appear → Preview plays a sample → Add → voice appears in account list and becomes active.
- Narration style = Natural; Model = Multilingual v2.
- Read a passage → noticeably more natural than turbo; changing preset to Expressive then reading the same passage regenerates (not a stale cache hit).
- Select v3 → read → either plays (v3) or silently falls back to multilingual_v2 (still plays).

- [ ] **Step 4: Commit (if any docs/notes added)**

```bash
git add -A
git commit -m "test: verify natural narrator voices end to end" || echo "nothing to commit"
```

---

## Self-Review (completed)

**Spec coverage:** default model flip (T7) · v3 option + fallback (T1 type, T8 fallback, T9 option) · voice_settings sent (T4) · presets Natural/Expressive/Steady (T2, T9) · settings hash in cache key (T3, T8) · fetchSharedVoices (T5) · addSharedVoice + limit error (T6, T9) · browser search/filter/preview/add (T9) · worker handlers (T8) · types (T1) · testing (T2–T6, T10) · privacy/no new perms (unchanged). All covered.

**Placeholders:** none — every code step is complete.

**Type consistency:** `VoiceSettings` (camelCase) ↔ request body (snake_case) mapping is in `fetchTts` only. `cacheKey(voiceId, modelId, settingsHash, text)` used consistently in T3 test and T8 worker. `SharedVoice`/`SharedVoiceFilters`/`NarrationPreset` names match across types, client, worker, options. `ask()` returns `WorkerResponse`; new variants handled in options with `.ok` guards. Default model `eleven_multilingual_v2` consistent in T7 + T9 markup default.
