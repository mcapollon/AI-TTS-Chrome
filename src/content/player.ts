import { ask } from '../shared/messaging'
import type { ModelId } from '../core/types'

/** Decode the worker's base64 audio payload back into a raw mp3 ArrayBuffer. */
function base64ToBytes(b64: string): ArrayBuffer {
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out.buffer
}

export type PlayerState = 'loading' | 'playing' | 'paused' | 'blocked' | 'ended'

export interface PlayerHooks {
  onSentence: (index: number) => void   // highlight + scroll
  onError: (msg: string, code?: number) => void
  onEnd: () => void
  onState?: (state: PlayerState) => void
}

const LOOKAHEAD = 3

export class Player {
  private audio = new Audio()
  private index = 0
  private playing = false
  private disposed = false
  private loadedIndex = -1 // sentence whose audio is currently in this.audio
  private gen = 0 // bumped on every navigation; stale async playCurrent() bail out
  private buffers = new Map<number, string>() // index -> objectURL
  /** In-flight requests, so prefetch and playback never pay for the same sentence twice. */
  private inflight = new Map<number, Promise<string | undefined>>()

  constructor(
    private sentences: string[],
    private voiceId: string,
    private modelId: ModelId,
    private hooks: PlayerHooks,
  ) {
    this.audio.preload = 'auto'
    this.audio.onended = () => this.advance()
  }

  setSpeed(rate: number): void {
    this.audio.playbackRate = rate
    this.audio.defaultPlaybackRate = rate // survives src changes
  }

  isPlaying(): boolean { return this.playing }

  async start(from = 0): Promise<void> {
    this.index = Math.max(0, Math.min(from, this.sentences.length - 1))
    this.playing = true
    await this.playCurrent()
  }

  pause(): void {
    this.playing = false
    this.gen++ // cancel a pending load so it doesn't start playing after pause
    this.audio.pause()
    this.hooks.onState?.('paused')
  }

  resume(): void {
    this.playing = true
    // Same sentence still loaded → continue mid-sentence; otherwise (skipped
    // while paused, or paused during a load) load the current one.
    if (this.loadedIndex === this.index && this.audio.src) void this.playAudio()
    else void this.playCurrent()
  }

  skip(delta: number): void {
    const next = Math.max(0, Math.min(this.index + delta, this.sentences.length - 1))
    if (next === this.index && this.loadedIndex === this.index) {
      this.audio.currentTime = 0 // ⏮ on first sentence = restart it
      return
    }
    this.index = next
    if (this.playing) {
      void this.playCurrent()
    } else {
      this.hooks.onSentence(next) // move the highlight; audio loads on resume
      this.prefetch()
    }
  }

  private fetchAt(i: number): Promise<string | undefined> {
    const have = this.buffers.get(i)
    if (have) return Promise.resolve(have)
    const pending = this.inflight.get(i)
    if (pending) return pending
    const text = this.sentences[i]
    if (!text) return Promise.resolve(undefined)

    const p = (async () => {
      try {
        const res = await ask({ type: 'tts', req: { text, voiceId: this.voiceId, modelId: this.modelId } })
        if (this.disposed) return undefined
        if (res.type !== 'tts' || !res.ok) {
          if (res.type === 'error') throw Object.assign(new Error(res.error), { code: res.code })
          return undefined
        }
        const url = URL.createObjectURL(new Blob([base64ToBytes(res.audio)], { type: 'audio/mpeg' }))
        this.buffers.set(i, url)
        return url
      } finally {
        this.inflight.delete(i)
      }
    })()
    this.inflight.set(i, p)
    return p
  }

  private prefetch(): void {
    const end = Math.min(this.index + LOOKAHEAD, this.sentences.length - 1)
    // Prefetch failures are retried when that sentence is actually played.
    for (let i = this.index + 1; i <= end; i++) this.fetchAt(i).catch(() => undefined)
  }

  /** Keep only the active window [index-1, index+LOOKAHEAD]; revoke the rest so
   *  a long book doesn't accumulate hundreds of object URLs. */
  private pruneBuffers(): void {
    const lo = this.index - 1
    const hi = this.index + LOOKAHEAD
    for (const [i, url] of this.buffers) {
      if (i < lo || i > hi) {
        URL.revokeObjectURL(url)
        this.buffers.delete(i)
      }
    }
  }

  private async playCurrent(): Promise<void> {
    if (!this.playing || this.disposed) return
    const myGen = ++this.gen
    const target = this.index
    this.hooks.onSentence(target)
    let url: string | undefined
    if (!this.buffers.has(target)) this.hooks.onState?.('loading')
    try {
      url = await this.fetchAt(target)
    } catch (e) {
      if (myGen !== this.gen) return
      this.playing = false
      this.hooks.onState?.('paused')
      this.hooks.onError((e as Error).message, (e as { code?: number }).code)
      return
    }
    // A skip()/pause() that landed while we awaited the fetch supersedes us.
    if (myGen !== this.gen || !this.playing || this.disposed) return
    if (!url) { this.advance(); return }
    this.audio.src = url
    this.loadedIndex = target
    this.prefetch() // start next fetches before awaiting play()
    this.pruneBuffers()
    await this.playAudio()
  }

  /** play() rejects with NotAllowedError when the page has no user activation
   *  (the popup click doesn't count for the page). Surface it so one click on
   *  the bar's ▶ starts audio, instead of silently stalling. */
  private async playAudio(): Promise<void> {
    try {
      await this.audio.play()
      this.hooks.onState?.('playing')
    } catch (e) {
      if ((e as DOMException).name === 'AbortError') return // superseded by a new src
      this.playing = false
      this.hooks.onState?.('blocked')
    }
  }

  /** Stop playback and release all buffered audio URLs. */
  dispose(): void {
    this.disposed = true
    this.playing = false
    this.gen++
    this.audio.pause()
    this.audio.removeAttribute('src')
    this.audio.load()
    for (const url of this.buffers.values()) URL.revokeObjectURL(url)
    this.buffers.clear()
    this.inflight.clear()
  }

  private advance(): void {
    if (this.index >= this.sentences.length - 1) {
      this.playing = false
      this.hooks.onState?.('ended')
      this.hooks.onEnd()
      return
    }
    this.index++
    void this.playCurrent()
  }

  currentIndex(): number { return this.index }
}
