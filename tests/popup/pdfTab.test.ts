import { describe, it, expect } from 'vitest'
import { isPdfUrl } from '../../src/popup/pdfTab'

describe('isPdfUrl', () => {
  it('matches a plain .pdf URL', () => {
    expect(isPdfUrl('https://example.com/paper.pdf')).toBe(true)
  })
  it('matches case-insensitively and ignores the query string', () => {
    expect(isPdfUrl('https://example.com/A.PDF?download=1')).toBe(true)
  })
  it('matches when a hash follows the path', () => {
    expect(isPdfUrl('https://example.com/doc.pdf#page=3')).toBe(true)
  })
  it('rejects a non-PDF page', () => {
    expect(isPdfUrl('https://example.com/article.html')).toBe(false)
  })
  it('rejects a chrome:// page', () => {
    expect(isPdfUrl('chrome://settings')).toBe(false)
  })
  it('rejects a non-URL string', () => {
    expect(isPdfUrl('not a url')).toBe(false)
  })
})
