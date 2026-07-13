import { defineConfig } from 'vite'
import { crx } from '@crxjs/vite-plugin'
import manifest from './src/manifest'

export default defineConfig({
  plugins: [crx({ manifest })],
  build: {
    rollupOptions: {
      // Extra HTML entry point (not referenced from the manifest). crxjs merges
      // this with its own inputs and emits it at dist/src/reader/reader.html.
      input: { reader: 'src/reader/reader.html' },
    },
  },
})
