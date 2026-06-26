// jsdom's Blob implementation is NOT recognized by Node's structured-clone
// algorithm, so a Blob written to (fake-)IndexedDB clones to an empty object
// and loses its data. Node's native Blob (node:buffer) IS structured-cloneable
// and behaves like the real platform Blob present in a Chrome MV3 service
// worker. Swap the global so IndexedDB round-trips preserve real Blobs.
import { Blob as NodeBlob } from 'node:buffer'

// @ts-expect-error - assigning Node's Blob over jsdom's broken one
globalThis.Blob = NodeBlob
