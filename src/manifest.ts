import { defineManifest } from '@crxjs/vite-plugin'

export default defineManifest({
  manifest_version: 3,
  name: 'Natural TTS Reader',
  version: '0.1.0',
  description: 'Read any webpage aloud with natural ElevenLabs voices.',
  permissions: ['storage', 'activeTab', 'scripting'],
  host_permissions: ['https://api.elevenlabs.io/*'],
  icons: {
    16: 'src/icons/icon-16.png',
    32: 'src/icons/icon-32.png',
    48: 'src/icons/icon-48.png',
    128: 'src/icons/icon-128.png',
  },
  background: { service_worker: 'src/worker/index.ts', type: 'module' },
  action: {
    default_popup: 'src/popup/popup.html',
    default_title: 'Natural TTS',
    default_icon: {
      16: 'src/icons/icon-16.png',
      32: 'src/icons/icon-32.png',
      48: 'src/icons/icon-48.png',
      128: 'src/icons/icon-128.png',
    },
  },
  options_page: 'src/options/options.html',
  content_scripts: [
    { matches: ['<all_urls>'], js: ['src/content/index.ts'], run_at: 'document_idle' },
  ],
})
