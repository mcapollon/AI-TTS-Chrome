const HL_NAME = 'natural-tts'

let styleInjected = false
function injectStyle(): void {
  if (styleInjected) return
  const style = document.createElement('style')
  style.textContent = `::highlight(${HL_NAME}){background:#ffe680;color:inherit;}`
  ;(document.head ?? document.documentElement).appendChild(style)
  styleInjected = true
}

/** Highlight a range; no-op fallback if Custom Highlight API is unavailable. */
export function highlightRange(range: Range): void {
  if (!('highlights' in CSS)) return
  injectStyle()
  CSS.highlights.set(HL_NAME, new Highlight(range))
}

export function clearHighlight(): void {
  if ('highlights' in CSS) CSS.highlights.delete(HL_NAME)
}
