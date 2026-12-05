/**
 * Live-DOM text extraction with an exact character → DOM map.
 *
 * The page text is flattened into one string (whitespace collapsed, block
 * boundaries turned into "\n"), and every character remembers which Text node
 * and offset it came from. A sentence found by offsets in the flat string can
 * then be turned into a precise DOM Range, even when it crosses <em>, <a>,
 * <span>… — which is what lets highlighting and auto-scroll work everywhere.
 */

interface Chunk {
  node: Text
  /** Flat-string index of this chunk's first character. */
  start: number
  /** offs[k] = offset inside `node` of flat character `start + k`. */
  offs: number[]
}

export interface TextMap {
  text: string
  chunks: Chunk[]
}

/** Elements whose text is never narration. */
const SKIP_TAGS = new Set([
  'SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'SVG', 'CANVAS', 'MATH',
  'BUTTON', 'SELECT', 'OPTION', 'INPUT', 'TEXTAREA', 'LABEL',
  'IFRAME', 'OBJECT', 'EMBED', 'VIDEO', 'AUDIO', 'IMG', 'PICTURE',
])
/** Page chrome: skipped when reading a whole page, kept inside a user selection. */
const CHROME_TAGS = new Set(['NAV', 'ASIDE', 'FORM', 'MENU', 'DIALOG'])
const CHROME_ROLES = new Set([
  'navigation', 'banner', 'contentinfo', 'complementary', 'menu', 'menubar',
  'toolbar', 'search', 'dialog', 'alertdialog', 'tablist',
])
const HIDDEN_CLASS = /(^|\s)(sr-only|visually-hidden|screen-reader-text|visuallyhidden)(\s|$)/
const BLOCK_TAGS = new Set([
  'P', 'DIV', 'LI', 'UL', 'OL', 'DL', 'DT', 'DD', 'BLOCKQUOTE', 'PRE', 'H1', 'H2', 'H3',
  'H4', 'H5', 'H6', 'SECTION', 'ARTICLE', 'MAIN', 'HEADER', 'FOOTER', 'FIGURE',
  'FIGCAPTION', 'TABLE', 'TR', 'TD', 'TH', 'HR', 'ADDRESS', 'DETAILS', 'SUMMARY',
])

function isHidden(el: Element, style: CSSStyleDeclaration): boolean {
  if (style.display === 'none' || style.visibility === 'hidden') return true
  if (el.getAttribute('aria-hidden') === 'true' || el.hasAttribute('hidden')) return true
  if (HIDDEN_CLASS.test(el.getAttribute('class') ?? '')) return true
  // checkVisibility() catches collapsed <details>, content-visibility, opacity
  // tricks… but reports false for display:contents wrappers, so skip those.
  const cv = (el as Element & { checkVisibility?: (o?: object) => boolean }).checkVisibility
  if (cv && style.display !== 'contents' && !cv.call(el, { visibilityProperty: true })) return true
  return false
}

function isBlock(el: Element, style: CSSStyleDeclaration): boolean {
  const d = style.display
  if (!d) return BLOCK_TAGS.has(el.tagName)
  return !(d.startsWith('inline') || d === 'contents' || d === 'ruby')
}

/**
 * Flatten visible text under `root`.
 * @param startAt  only include text at/after this node (click-to-start)
 * @param limit    only include text inside this range (selection); page-chrome
 *                 filtering is relaxed since the user chose the text explicitly
 */
export function buildTextMap(root: Node, startAt?: Node, limit?: Range): TextMap {
  const chunks: Chunk[] = []
  let text = ''
  let pendingBreak = false
  let lastWs = true // flat text currently ends in whitespace (or is empty)
  let started = !startAt
  const pageRoot = root === document.body || root === document.documentElement

  const emitText = (node: Text): void => {
    const value = node.data
    let from = 0
    let to = value.length
    if (limit) {
      if (!limit.intersectsNode(node)) return
      if (node === limit.startContainer) from = limit.startOffset
      if (node === limit.endContainer) to = limit.endOffset
    }
    const offs: number[] = []
    let chunkStart = -1
    for (let i = from; i < to; i++) {
      const ch = value[i]
      const ws = ch === ' ' || ch === '\n' || ch === '\t' || ch === '\r' || ch === '\f' || ch === ' '
      if (ws) {
        // Collapse runs; never lead a block with whitespace.
        if (lastWs || pendingBreak) continue
      } else if (pendingBreak) {
        if (text) text += '\n'
        pendingBreak = false
      }
      if (chunkStart < 0) chunkStart = text.length
      text += ws ? ' ' : ch
      lastWs = ws
      offs.push(i)
    }
    if (chunkStart >= 0) chunks.push({ node, start: chunkStart, offs })
  }

  const visit = (node: Node): void => {
    if (!started && node === startAt) started = true
    if (node.nodeType === Node.TEXT_NODE) {
      if (started) emitText(node as Text)
      return
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return
    const el = node as Element
    const tag = el.tagName.toUpperCase()
    if (SKIP_TAGS.has(tag) || el.hasAttribute('data-tts-ui')) return
    if (!limit) {
      if (CHROME_TAGS.has(tag)) return
      if (pageRoot && (tag === 'HEADER' || tag === 'FOOTER')) return
      if (CHROME_ROLES.has(el.getAttribute('role') ?? '')) return
    }
    if (tag === 'BR') { pendingBreak = true; return }
    const style = getComputedStyle(el)
    if (isHidden(el, style)) return
    const block = isBlock(el, style)
    if (block) pendingBreak = true
    for (let c = el.firstChild; c; c = c.nextSibling) visit(c)
    if (block) pendingBreak = true
  }

  visit(root)
  return { text, chunks }
}

/** Binary search for the chunk containing flat index `i`. */
function chunkAt(map: TextMap, i: number): Chunk | undefined {
  let lo = 0
  let hi = map.chunks.length - 1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    const c = map.chunks[mid]
    if (i < c.start) hi = mid - 1
    else if (i >= c.start + c.offs.length) lo = mid + 1
    else return c
  }
  return undefined
}

/** Exact DOM Range for flat span [start, end). Null if the nodes are gone. */
export function rangeFor(map: TextMap, start: number, end: number): Range | null {
  const a = chunkAt(map, start)
  const b = chunkAt(map, end - 1)
  if (!a || !b || !a.node.isConnected || !b.node.isConnected) return null
  const r = document.createRange()
  r.setStart(a.node, a.offs[start - a.start])
  r.setEnd(b.node, b.offs[end - 1 - b.start] + 1)
  return r
}

/* ---------------- content-root detection ---------------- */

const SCORED = 'p, li, blockquote, pre, dd, td, h1, h2, h3, h4, h5, h6, figcaption'
const CHROME_SELECTOR =
  'nav, aside, footer, form, [role=navigation], [role=complementary], [role=contentinfo], [aria-hidden=true], [data-tts-ui]'

function plainLen(el: Element): number {
  return (el.textContent ?? '').replace(/\s+/g, ' ').trim().length
}

function renderedLen(el: Element): number {
  const t = (el as HTMLElement).innerText ?? el.textContent ?? ''
  return t.replace(/\s+/g, ' ').trim().length
}

/**
 * Find the element holding the main readable text: score text blocks by
 * length (minus link text), credit parent fully and grandparent half, take the
 * best, then climb while the parent adds little extra text (picks up the title
 * heading without swallowing sidebars). Falls back to <body>.
 */
export function findContentRoot(doc: Document = document): Element {
  const body = doc.body
  const scores = new Map<Element, number>()
  const add = (el: Element | null, s: number): void => {
    if (el && el !== doc.documentElement) scores.set(el, (scores.get(el) ?? 0) + s)
  }

  for (const block of body.querySelectorAll(SCORED)) {
    if (block.closest(CHROME_SELECTOR)) continue
    const len = plainLen(block)
    if (len < 25) continue
    let linkLen = 0
    for (const a of block.querySelectorAll('a')) linkLen += plainLen(a)
    let s = len * (1 - Math.min(1, linkLen / len))
    if (block.tagName === 'LI' || block.tagName === 'TD') s *= 0.5
    if (s <= 0) continue
    // Skip blocks that aren't rendered (mobile drawers, collapsed menus…).
    if (isHidden(block, getComputedStyle(block))) continue
    add(block.parentElement, s)
    add(block.parentElement?.parentElement ?? null, s / 2)
  }

  let best: Element | undefined
  let bestScore = 0
  for (const [el, s] of scores) if (s > bestScore) { best = el; bestScore = s }
  if (!best || bestScore < 120) return body

  let cur = best
  let curLen = renderedLen(cur)
  while (cur.parentElement && cur.parentElement !== body && cur.parentElement !== doc.documentElement) {
    const pLen = renderedLen(cur.parentElement)
    if (pLen > curLen * 1.15 + 60) break
    cur = cur.parentElement
    curLen = pLen
  }
  return cur
}
