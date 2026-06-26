interface Opts { total: number; lookahead: number }

export class PrefetchQueue {
  private total: number
  private lookahead: number
  private current = 0
  private done = new Set<number>()

  constructor(opts: Opts) {
    this.total = opts.total
    this.lookahead = opts.lookahead
  }

  setCurrent(i: number): void {
    this.current = Math.max(0, Math.min(i, this.total - 1))
  }

  markDone(i: number): void { this.done.add(i) }
  markFailed(i: number): void { this.done.delete(i) }

  /** Indexes in the window [current, current+lookahead] not yet fetched. */
  pending(): number[] {
    const end = Math.min(this.current + this.lookahead, this.total - 1)
    const out: number[] = []
    for (let i = this.current; i <= end; i++) {
      if (!this.done.has(i)) out.push(i)
    }
    return out
  }
}
