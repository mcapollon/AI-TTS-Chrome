import type { PlayerState } from './player'

export interface BarHooks {
  onPlayPause: () => void
  onSkip: (delta: number) => void
  onSpeed: (rate: number) => void
  onClose: () => void
}

const SPEEDS = [0.75, 1, 1.25, 1.5, 1.75, 2]

/** Floating controls. Rendered in a shadow root so the host page's CSS
 *  (global button/select styles, resets) can't restyle or hide it. */
export class PlayBar {
  private host: HTMLDivElement
  private playBtn: HTMLButtonElement
  private status: HTMLSpanElement

  constructor(hooks: BarHooks, speed = 1) {
    this.host = document.createElement('div')
    this.host.setAttribute('data-tts-ui', '')
    this.host.style.cssText = 'all:initial;position:fixed;z-index:2147483647'
    const root = this.host.attachShadow({ mode: 'open' })
    const opts = SPEEDS.map(s => `<option value="${s}"${s === speed ? ' selected' : ''}>${s}x</option>`).join('')
    root.innerHTML = `
      <style>
        .bar{position:fixed;bottom:20px;right:20px;display:flex;gap:6px;align-items:center;
          background:#1e1e1e;color:#fff;padding:8px 10px;border-radius:10px;
          font:14px/1.2 system-ui,sans-serif;box-shadow:0 4px 16px rgba(0,0,0,.3)}
        button,select{font:inherit;color:#fff;background:#333;border:0;border-radius:6px;
          padding:6px 9px;cursor:pointer;min-width:34px}
        button:hover,select:hover{background:#444}
        .play{background:#d97706}
        .play:hover{background:#f59e0b}
        .status{font-size:12px;color:#bbb;min-width:0;white-space:nowrap}
        .status:empty{display:none}
      </style>
      <div class="bar" role="toolbar" aria-label="Text to speech">
        <button data-act="back" title="Previous sentence" aria-label="Previous sentence">⏮</button>
        <button data-act="play" class="play" title="Pause" aria-label="Pause">⏸</button>
        <button data-act="fwd" title="Next sentence" aria-label="Next sentence">⏭</button>
        <select data-act="speed" aria-label="Speed">${opts}</select>
        <span class="status" aria-live="polite"></span>
        <button data-act="close" title="Stop" aria-label="Stop">✕</button>
      </div>`
    const q = <T extends Element>(s: string) => root.querySelector(s) as T
    this.playBtn = q<HTMLButtonElement>('[data-act=play]')
    this.status = q<HTMLSpanElement>('.status')
    q('[data-act=back]').addEventListener('click', () => hooks.onSkip(-1))
    q('[data-act=fwd]').addEventListener('click', () => hooks.onSkip(1))
    this.playBtn.addEventListener('click', () => hooks.onPlayPause())
    q('[data-act=close]').addEventListener('click', () => hooks.onClose())
    q<HTMLSelectElement>('[data-act=speed]').addEventListener('change', e =>
      hooks.onSpeed(Number((e.target as HTMLSelectElement).value)))
  }

  setState(state: PlayerState): void {
    const playing = state === 'playing' || state === 'loading'
    this.playBtn.textContent = playing ? '⏸' : '▶'
    this.playBtn.title = playing ? 'Pause' : 'Play'
    this.playBtn.setAttribute('aria-label', this.playBtn.title)
    this.status.textContent =
      state === 'loading' ? 'Loading…' :
      state === 'blocked' ? 'Click ▶ to start' :
      state === 'ended' ? 'Done' : ''
  }

  mount(): void { document.documentElement.appendChild(this.host) }
  remove(): void { this.host.remove() }
}
