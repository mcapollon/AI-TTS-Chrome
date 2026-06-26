import { Readability } from '@mozilla/readability'

/** Text nodes under root, in document order, with their parent ranges. */
export interface TextChunk { node: Text; text: string }

export function collectTextNodes(root: Node): TextChunk[] {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(n) {
      const t = (n.textContent ?? '').trim()
      if (!t) return NodeFilter.FILTER_REJECT
      const tag = n.parentElement?.tagName
      if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT') return NodeFilter.FILTER_REJECT
      return NodeFilter.FILTER_ACCEPT
    },
  })
  const out: TextChunk[] = []
  let n: Node | null
  while ((n = walker.nextNode())) out.push({ node: n as Text, text: (n.textContent ?? '') })
  return out
}

/** Main-article text via Readability, fallback to body. */
export function extractArticleText(): string {
  try {
    const clone = document.cloneNode(true) as Document
    const parsed = new Readability(clone).parse()
    if (parsed?.textContent && parsed.textContent.trim().length > 200) return parsed.textContent
  } catch { /* fall through */ }
  return document.body.innerText
}

/** Build a Range spanning a given character offset window within collected nodes. */
export function rangeForText(chunks: TextChunk[], target: string): Range | null {
  for (const c of chunks) {
    const idx = c.text.indexOf(target.slice(0, 40))
    if (idx >= 0) {
      const r = document.createRange()
      r.setStart(c.node, idx)
      r.setEnd(c.node, Math.min(idx + target.length, c.node.length))
      return r
    }
  }
  return null
}
