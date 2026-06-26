export interface BarHooks {
  onPlayPause: () => void
  onSkip: (delta: number) => void
  onSpeed: (rate: number) => void
  onClose: () => void
}

export class PlayBar {
  private el: HTMLDivElement
  constructor(hooks: BarHooks) {
    this.el = document.createElement('div')
    this.el.style.cssText =
      'position:fixed;bottom:20px;right:20px;z-index:2147483647;display:flex;gap:8px;' +
      'align-items:center;background:#1e1e1e;color:#fff;padding:8px 12px;border-radius:10px;' +
      'font:14px system-ui;box-shadow:0 4px 16px rgba(0,0,0,.3)'
    this.el.innerHTML = `
      <button data-act="back">⏮</button>
      <button data-act="play">⏯</button>
      <button data-act="fwd">⏭</button>
      <select data-act="speed">
        <option value="0.75">0.75x</option>
        <option value="1" selected>1x</option>
        <option value="1.25">1.25x</option>
        <option value="1.5">1.5x</option>
        <option value="2">2x</option>
      </select>
      <button data-act="close">✕</button>`
    this.el.querySelector('[data-act=back]')!.addEventListener('click', () => hooks.onSkip(-1))
    this.el.querySelector('[data-act=fwd]')!.addEventListener('click', () => hooks.onSkip(1))
    this.el.querySelector('[data-act=play]')!.addEventListener('click', () => hooks.onPlayPause())
    this.el.querySelector('[data-act=close]')!.addEventListener('click', () => hooks.onClose())
    this.el.querySelector('[data-act=speed]')!.addEventListener('change', e =>
      hooks.onSpeed(Number((e.target as HTMLSelectElement).value)))
  }
  mount(): void { document.body.appendChild(this.el) }
  remove(): void { this.el.remove() }
  setResumeHint(_onResume: () => void): void { /* optional banner; v1 omits */ }
}
