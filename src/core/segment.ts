import type { Sentence } from './types'

const MIN_MERGE_LEN = 6 // fragments shorter than this merge into the next chunk

export function segment(text: string): Sentence[] {
  const trimmed = text.trim()
  if (!trimmed) return []

  const seg = new Intl.Segmenter('en', { granularity: 'sentence' })
  const raw = Array.from(seg.segment(trimmed), s => s.segment.trim()).filter(Boolean)

  // Merge tiny leading fragments (e.g. "2.47", "1.", "Oṁ") into the following sentence.
  const merged: string[] = []
  let carry = ''
  for (const piece of raw) {
    const candidate = carry ? `${carry} ${piece}` : piece
    if (piece.length < MIN_MERGE_LEN && !/[.?!]$/.test(piece)) {
      carry = candidate
    } else {
      merged.push(candidate)
      carry = ''
    }
  }
  if (carry) merged.push(carry)

  return merged.map((text, index) => ({ index, text }))
}
