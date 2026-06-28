import type { NarrationPreset, VoiceSettings } from './types'

const PRESETS: Record<NarrationPreset, VoiceSettings> = {
  natural: { stability: 0.45, similarityBoost: 0.75, style: 0.30, useSpeakerBoost: true },
  expressive: { stability: 0.30, similarityBoost: 0.75, style: 0.55, useSpeakerBoost: true },
  steady: { stability: 0.65, similarityBoost: 0.80, style: 0.10, useSpeakerBoost: true },
}

export function voiceSettingsForPreset(preset: NarrationPreset): VoiceSettings {
  return PRESETS[preset] ?? PRESETS.natural
}
