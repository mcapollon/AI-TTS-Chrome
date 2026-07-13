import * as pdfjs from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { assembleText, type TextChunk } from './pdfAssemble'

// PDF.js runs its parser in a Web Worker loaded from this extension's own origin
// (same-origin; no web_accessible_resources needed). The `?url` import makes Vite
// emit the worker as a build asset and hands back its URL.
pdfjs.GlobalWorkerOptions.workerSrc = workerUrl

/** Thrown when the PDF is encrypted / password-protected. */
export class PdfPasswordError extends Error {}
/** Thrown when the PDF has no extractable text (e.g. a scanned image). */
export class PdfNoTextError extends Error {}

/** Extract plain paragraph text from PDF bytes. */
export async function extractPdfText(bytes: ArrayBuffer): Promise<string> {
  let doc
  try {
    doc = await pdfjs.getDocument({ data: new Uint8Array(bytes) }).promise
  } catch (e) {
    if ((e as { name?: string }).name === 'PasswordException') throw new PdfPasswordError()
    throw e
  }

  const pages: string[] = []
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p)
    const content = await page.getTextContent()
    const chunks: TextChunk[] = []
    for (const item of content.items) {
      if (!('str' in item)) continue // skip TextMarkedContent markers
      chunks.push({ str: item.str, y: item.transform[5], hasEOL: item.hasEOL })
    }
    pages.push(assembleText(chunks))
  }

  const text = pages.join('\n\n').trim()
  if (!text) throw new PdfNoTextError()
  return text
}
