import { describe, it, expect } from 'vitest'
import { voiceSettingsForPreset } from '../../src/core/voiceSettings'

describe('voiceSettingsForPreset', () => {
  it('natural preset', () => {
    expect(voiceSettingsForPreset('natural')).toEqual({
      stability: 0.45, similarityBoost: 0.75, style: 0.30, useSpeakerBoost: true,
    })
  })
  it('expressive preset', () => {
    expect(voiceSettingsForPreset('expressive')).toEqual({
      stability: 0.30, similarityBoost: 0.75, style: 0.55, useSpeakerBoost: true,
    })
  })
  it('steady preset', () => {
    expect(voiceSettingsForPreset('steady')).toEqual({
      stability: 0.65, similarityBoost: 0.80, style: 0.10, useSpeakerBoost: true,
    })
  })
  it('falls back to natural for unknown input', () => {
    expect(voiceSettingsForPreset('whatever' as never)).toEqual(
      voiceSettingsForPreset('natural'),
    )
  })
})
