import { describe, it, expect } from 'vitest'
import { assembleText, type TextChunk } from '../../src/core/pdfAssemble'

const c = (str: string, y: number, hasEOL: boolean): TextChunk => ({ str, y, hasEOL })

describe('assembleText', () => {
  it('joins a hyphenated line break into one word', () => {
    expect(assembleText([c('exam-', 100, true), c('ple', 88, false)])).toBe('example')
  })

  it('turns a soft line wrap (small gap) into a single space', () => {
    expect(assembleText([c('foo', 100, true), c('bar', 90, false)])).toBe('foo bar')
  })

  it('turns a large vertical gap into a paragraph break', () => {
    expect(assembleText([c('foo', 100, true), c('bar', 78, false)])).toBe('foo\n\nbar')
  })

  it('concatenates same-line runs without inserting spaces mid-word', () => {
    expect(assembleText([c('hel', 100, false), c('lo', 100, false)])).toBe('hello')
  })

  it('collapses redundant whitespace', () => {
    expect(assembleText([c('foo   ', 100, false), c('bar', 100, false)])).toBe('foo bar')
  })

  it('returns empty string for no chunks', () => {
    expect(assembleText([])).toBe('')
  })
})
