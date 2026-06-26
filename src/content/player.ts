import { ask } from '../shared/messaging'
import type { ModelId } from '../core/types'

export interface PlayerHooks {
  onSentence: (index: number) => void   // highlight + scroll
  onError: (msg: string, code?: number) => void
  onEnd: () => void
}

export class Player {
  private audio = new Audio()
  private index = 0
  private playing = false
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
    this.index = from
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
    if (res.type !== 'tts' || !res.ok) {
      if (res.type === 'error') this.hooks.onError(res.error, res.code)
      return undefined
    }
    const url = URL.createObjectURL(new Blob([res.audio], { type: 'audio/mpeg' }))
    this.buffers.set(i, url)
    return url
  }

  private prefetch(): void {
    for (let i = this.index + 1; i <= this.index + 3; i++) void this.fetchAt(i)
  }

  private async playCurrent(): Promise<void> {
    if (!this.playing) return
    const url = await this.fetchAt(this.index)
    if (!url) return
    this.hooks.onSentence(this.index)
    this.audio.src = url
    await this.audio.play()
    this.prefetch()
  }

  private advance(): void {
    if (this.index >= this.sentences.length - 1) { this.playing = false; this.hooks.onEnd(); return }
    this.index++
    void this.playCurrent()
  }

  currentIndex(): number { return this.index }
}
