import { describe, it, expect } from 'vitest'
import { segment } from '../../src/core/segment'

describe('segment', () => {
  it('splits plain sentences', () => {
    const out = segment('Hello world. How are you? Fine.')
    expect(out.map(s => s.text)).toEqual(['Hello world.', 'How are you?', 'Fine.'])
  })

  it('assigns sequential indexes', () => {
    const out = segment('One. Two.')
    expect(out.map(s => s.index)).toEqual([0, 1])
  })

  it('merges tiny fragments (verse numbers) into next sentence', () => {
    const out = segment('2.47 You have the right to action.')
    expect(out).toHaveLength(1)
    expect(out[0].text).toContain('2.47')
    expect(out[0].text).toContain('right to action')
  })

  it('keeps Sanskrit diacritics intact', () => {
    const out = segment('Oṁ Śāntiḥ Śāntiḥ Śāntiḥ.')
    expect(out[0].text).toBe('Oṁ Śāntiḥ Śāntiḥ Śāntiḥ.')
  })

  it('ignores empty/whitespace input', () => {
    expect(segment('   ')).toEqual([])
  })
})
