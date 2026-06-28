// Post-build: replace crxjs's dynamic-import content-script loader with a single
// self-contained classic IIFE (dist/content.js) and point the manifest at it.
//
// Why: crxjs registers the content script as a loader that does
//   await import(chrome.runtime.getURL(chunk))
// inside the page. That dynamic import is subject to page timing/CSP and fails on
// real-world sites (e.g. sacred-texts.com) -> the message listeners never attach
// -> "Could not establish connection. Receiving end does not exist."
//
// A bundled IIFE injected as a normal content script runs in the isolated world
// with no page-context import, so it's CSP-immune and attaches listeners
// synchronously at document_idle.

import { build } from 'esbuild'
import { readFileSync, writeFileSync } from 'node:fs'

const DIST = 'dist'

await build({
  entryPoints: ['src/content/index.ts'],
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: 'chrome110',
  outfile: `${DIST}/content.js`,
  legalComments: 'none',
})

const manifestPath = `${DIST}/manifest.json`
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))

manifest.content_scripts = [
  { matches: ['<all_urls>'], js: ['content.js'], run_at: 'document_idle' },
]
// The crxjs content loader needed these web-accessible chunks; the standalone
// bundle inlines everything, so they're no longer required for the content script.
delete manifest.web_accessible_resources

writeFileSync(manifestPath, JSON.stringify(manifest, null, 2))
console.log('postbuild: wrote dist/content.js (standalone IIFE) and patched manifest content_scripts')
