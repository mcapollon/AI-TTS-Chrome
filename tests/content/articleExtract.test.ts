import { describe, it, expect, beforeEach } from 'vitest'
import { buildTextMap, findContentRoot, rangeFor } from '../../src/content/articleExtract'
import { segmentWithOffsets } from '../../src/core/segment'

function lessonPage(): void {
  document.body.innerHTML = `
    <nav><a href="#">Home</a><a href="#">Courses</a></nav>
    <aside class="sidebar">
      <div>Quiz – Hinduism is an ancient name.</div>
      <div>Quiz – Sanatana-dharma is the eternal path.</div>
      <div>Reading – Summary</div>
    </aside>
    <main>
      <div class="sheet">
        <h2>Introduction
        </h2>
        <div class="sheet__body">
          <p>Jai Gurudev!</p>
          <p>Whilst Christianity and Islam have texts such as the <em>Holy Bible</em> and the <em>Holy Qur’an</em>, Hinduism has an entire library of scriptures. The oldest text is the <span>Ṛg Veda</span>, which is very old.</p>
          <p style="display:none">Hidden text should not be read.</p>
        </div>
      </div>
      <button>Back</button><button>Next</button>
    </main>`
}

describe('findContentRoot', () => {
  beforeEach(lessonPage)

  it('picks the lesson container, not the sidebar or nav', () => {
    const root = findContentRoot(document)
    expect(root.textContent).toContain('Holy Bible')
    expect(root.textContent).not.toContain('Quiz')
    expect(root.textContent).toContain('Introduction')
  })
})

describe('buildTextMap', () => {
  beforeEach(lessonPage)

  it('separates blocks, joins inline nodes, skips hidden + controls', () => {
    const map = buildTextMap(findContentRoot(document))
    const sents = segmentWithOffsets(map.text).map(s => s.text)
    expect(sents[0]).toBe('Introduction')
    expect(sents[1]).toBe('Jai Gurudev!')
    expect(sents[2]).toBe(
      'Whilst Christianity and Islam have texts such as the Holy Bible and the Holy Qur’an, Hinduism has an entire library of scriptures.',
    )
    expect(map.text).not.toContain('Hidden text')
    expect(map.text).not.toContain('Next')
  })

  it('maps a sentence spanning <em> nodes to an exact DOM range', () => {
    const map = buildTextMap(findContentRoot(document))
    const s = segmentWithOffsets(map.text).find(x => x.text.startsWith('Whilst'))!
    const r = rangeFor(map, s.start, s.end)!
    expect(r.toString().replace(/\s+/g, ' ')).toBe(s.text)
    const s2 = segmentWithOffsets(map.text).find(x => x.text.startsWith('The oldest'))!
    expect(rangeFor(map, s2.start, s2.end)!.toString()).toBe('The oldest text is the Ṛg Veda, which is very old.')
  })

  it('starts from a given node for click-to-start', () => {
    const p = document.querySelectorAll('p')[1]
    const map = buildTextMap(findContentRoot(document), p)
    expect(map.text.trimStart().startsWith('Whilst')).toBe(true)
  })

  it('maps a selection range to only the selected text', () => {
    const p = document.querySelectorAll('p')[1]
    const sel = document.createRange()
    sel.setStart(p.firstChild!, 7) // "Christianity..."
    sel.setEnd(p.querySelector('em')!.firstChild!, 4) // "Holy"
    const map = buildTextMap(sel.commonAncestorContainer, undefined, sel)
    expect(map.text.trim()).toBe('Christianity and Islam have texts such as the Holy')
  })
})
