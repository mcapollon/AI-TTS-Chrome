import { describe, it, expect } from 'vitest'
import { segmentWithOffsets } from '../../src/core/segment'

describe('segmentWithOffsets', () => {
  it('returns offsets that slice back to each sentence', () => {
    const text = '  Hello world.   How are you? Fine.  '
    const out = segmentWithOffsets(text)
    expect(out.map(s => s.text)).toEqual(['Hello world.', 'How are you?', 'Fine.'])
    for (const s of out) expect(text.slice(s.start, s.end)).toBe(s.text)
  })

  it('splits on paragraph breaks even without punctuation', () => {
    const out = segmentWithOffsets('Introduction\nJai Gurudev!\nWelcome to the lesson.')
    expect(out.map(s => s.text)).toEqual(['Introduction', 'Jai Gurudev!', 'Welcome to the lesson.'])
  })

  it('merged fragments span from fragment start to sentence end', () => {
    const text = '2.47 You have the right to action.'
    const [s] = segmentWithOffsets(text)
    expect(s.start).toBe(0)
    expect(s.end).toBe(text.length)
  })

  it('collapses internal newlines in sentence text', () => {
    const [s] = segmentWithOffsets('Line one continues  here.')
    expect(s.text).toBe('Line one continues here.')
  })
})
