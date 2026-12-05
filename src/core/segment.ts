import type { Sentence } from './types'

const MIN_MERGE_LEN = 6 // fragments shorter than this merge into the next chunk

/** A sentence plus its [start, end) character span in the source text. */
export interface SpanSentence extends Sentence {
  start: number
  end: number
}

let segmenter: Intl.Segmenter | undefined
function getSegmenter(): Intl.Segmenter {
  return (segmenter ??= new Intl.Segmenter('en', { granularity: 'sentence' }))
}

/** Split text into sentences, keeping each sentence's offsets into `text`.
 *  Offsets let the page map a sentence back to exact DOM ranges even when it
 *  crosses inline elements (<em>, <a>, <span>…). */
export function segmentWithOffsets(text: string): SpanSentence[] {
  // Raw pieces with whitespace trimmed off both ends (offsets adjusted).
  const raw: { start: number; end: number }[] = []
  for (const s of getSegmenter().segment(text)) {
    let a = s.index
    let b = s.index + s.segment.length
    while (a < b && /\s/.test(text[a])) a++
    while (b > a && /\s/.test(text[b - 1])) b--
    if (b > a) raw.push({ start: a, end: b })
  }

  // Merge tiny leading fragments (e.g. "2.47", "1.", "Oṁ") into the following sentence.
  const merged: { start: number; end: number }[] = []
  let carry: number | undefined
  for (const p of raw) {
    const piece = text.slice(p.start, p.end)
    const start = carry ?? p.start
    if (piece.length < MIN_MERGE_LEN && !/[.?!]$/.test(piece)) {
      carry = start
    } else {
      merged.push({ start, end: p.end })
      carry = undefined
    }
  }
  if (carry !== undefined) merged.push({ start: carry, end: raw[raw.length - 1].end })

  return merged.map((m, index) => ({
    index,
    start: m.start,
    end: m.end,
    text: text.slice(m.start, m.end).replace(/\s+/g, ' '),
  }))
}

export function segment(text: string): Sentence[] {
  return segmentWithOffsets(text).map(({ index, text }) => ({ index, text }))
}
