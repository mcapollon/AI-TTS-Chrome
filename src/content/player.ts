import { ask } from '../shared/messaging'
import type { ModelId } from '../core/types'

/** Decode the worker's base64 audio payload back into a raw mp3 ArrayBuffer. */
function base64ToBytes(b64: string): ArrayBuffer {
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out.buffer
}

export interface PlayerHooks {
  onSentence: (index: number) => void   // highlight + scroll
  onError: (msg: string, code?: number) => void
  onEnd: () => void
}

export class Player {
  private audio = new Audio()
  private index = 0
  private playing = false
  private gen = 0 // bumped on every navigation; stale async playCurrent() bail out
  private buffers = new Map<number, string>() // index -> objectURL

  constructor(
    private sentences: string[],
    private voiceId: string,
    private modelId: ModelId,
    private hooks: PlayerHooks,
  ) {
    this.audio.onended = () => this.advance()
  }

  setSpeed(rate: number): void { this.audio.playbackRate = rate }

  async start(from = 0): Promise<void> {
    this.index = Math.max(0, Math.min(from, this.sentences.length - 1))
    this.playing = true
    await this.playCurrent()
  }

  pause(): void { this.playing = false; this.audio.pause() }
  resume(): void { this.playing = true; void this.audio.play() }
  skip(delta: number): void {
    this.index = Math.max(0, Math.min(this.index + delta, this.sentences.length - 1))
    void this.playCurrent()
  }

  private async fetchAt(i: number): Promise<string | undefined> {
    if (this.buffers.has(i)) return this.buffers.get(i)
    const text = this.sentences[i]
    if (!text) return undefined
    const res = await ask({ type: 'tts', req: { text, voiceId: this.voiceId, modelId: this.modelId } })
    console.log('[TTS] sentence', i, 'response:', res.type, res.ok ? 'ok' : `FAIL ${'error' in res ? res.error : ''}`)
    if (res.type !== 'tts' || !res.ok) {
      if (res.type === 'error') this.hooks.onError(res.error, res.code)
      return undefined
    }
    const bytes = base64ToBytes(res.audio)
    const url = URL.createObjectURL(new Blob([bytes], { type: 'audio/mpeg' }))
    this.buffers.set(i, url)
    return url
  }

  private prefetch(): void {
    for (let i = this.index + 1; i <= this.index + 3; i++) void this.fetchAt(i)
  }

  /** Keep only the active window [index-1, index+3]; revoke the rest so a long
   *  book doesn't accumulate hundreds of object URLs / decoded audio buffers. */
  private pruneBuffers(): void {
    const lo = this.index - 1
    const hi = this.index + 3
    for (const [i, url] of this.buffers) {
      if (i < lo || i > hi) {
        URL.revokeObjectURL(url)
        this.buffers.delete(i)
      }
    }
  }

  private async playCurrent(): Promise<void> {
    if (!this.playing) return
    const myGen = ++this.gen
    const target = this.index
    const url = await this.fetchAt(target)
    // A skip()/advance() that landed while we awaited the fetch supersedes us.
    if (myGen !== this.gen || !this.playing) return
    if (!url) return
    this.hooks.onSentence(target)
    this.audio.src = url
    await this.audio.play()
    this.prefetch()
    this.pruneBuffers()
  }

  /** Stop playback and release all buffered audio URLs. */
  dispose(): void {
    this.playing = false
    this.audio.pause()
    this.audio.src = ''
    for (const url of this.buffers.values()) URL.revokeObjectURL(url)
    this.buffers.clear()
  }

  private advance(): void {
    if (this.index >= this.sentences.length - 1) { this.playing = false; this.hooks.onEnd(); return }
    this.index++
    void this.playCurrent()
  }

  currentIndex(): number { return this.index }
}
