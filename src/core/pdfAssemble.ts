/** A single positioned text run from one PDF page, in reading order.
 *  `y` is the PDF-space vertical position (transform[5]); it increases upward,
 *  so a line lower on the page has a smaller y. */
export interface TextChunk {
  str: string
  y: number
  hasEOL: boolean
}

/** Above this downward gap (in PDF units) between two lines, treat the break as
 *  a paragraph boundary rather than a soft wrap. */
const PARA_GAP = 14

/** Join one page's positioned text chunks (in reading order) into paragraph
 *  text. Heuristics: hyphenated line breaks rejoin into one word; a soft wrap
 *  becomes a space; a large vertical gap becomes a blank line; same-line runs
 *  concatenate directly (PDF.js already emits explicit space runs). */
export function assembleText(chunks: TextChunk[]): string {
  let out = ''
  for (let i = 0; i < chunks.length; i++) {
    const cur = chunks[i]
    out += cur.str
    const next = chunks[i + 1]
    if (!next) break
    if (cur.hasEOL) {
      if (/[A-Za-z]-$/.test(cur.str)) {
        out = out.slice(0, -1) // drop hyphen, join with no separator
        continue
      }
      out += cur.y - next.y > PARA_GAP ? '\n\n' : ' '
    }
    // non-EOL: same visual line, concatenate directly
  }
  return out.replace(/[ \t]{2,}/g, ' ').replace(/\n{3,}/g, '\n\n').trim()
}
