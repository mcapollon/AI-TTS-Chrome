import type { CacheRecord } from '../core/types'

const STORE = 'audio'

export class AudioCache {
  private db?: IDBDatabase
  constructor(private dbName = 'natural-tts-cache') {}

  open(): Promise<void> {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(this.dbName, 1)
      req.onupgradeneeded = () => {
        const db = req.result
        if (!db.objectStoreNames.contains(STORE)) {
          const os = db.createObjectStore(STORE, { keyPath: 'key' })
          os.createIndex('lastUsed', 'lastUsed')
        }
      }
      req.onsuccess = () => { this.db = req.result; resolve() }
      req.onerror = () => reject(req.error)
    })
  }

  private tx(mode: IDBTransactionMode) {
    return this.db!.transaction(STORE, mode).objectStore(STORE)
  }

  get(key: string): Promise<Blob | undefined> {
    return new Promise((resolve, reject) => {
      const req = this.tx('readwrite').get(key)
      req.onsuccess = () => {
        const rec = req.result as CacheRecord | undefined
        if (!rec) return resolve(undefined)
        rec.lastUsed = nowMs()
        this.tx('readwrite').put(rec)
        resolve(rec.blob)
      }
      req.onerror = () => reject(req.error)
    })
  }

  put(key: string, blob: Blob): Promise<void> {
    return new Promise((resolve, reject) => {
      const rec: CacheRecord = { key, blob, bytes: blob.size, createdAt: nowMs(), lastUsed: nowMs() }
      const req = this.tx('readwrite').put(rec)
      req.onsuccess = () => resolve()
      req.onerror = () => reject(req.error)
    })
  }

  stats(): Promise<{ bytes: number; count: number }> {
    return new Promise((resolve, reject) => {
      let bytes = 0, count = 0
      const req = this.tx('readonly').openCursor()
      req.onsuccess = () => {
        const cur = req.result
        if (cur) { bytes += (cur.value as CacheRecord).bytes; count++; cur.continue() }
        else resolve({ bytes, count })
      }
      req.onerror = () => reject(req.error)
    })
  }

  evictToFit(capBytes: number): Promise<void> {
    return new Promise((resolve, reject) => {
      this.stats().then(({ bytes }) => {
        let over = bytes - capBytes
        if (over <= 0) return resolve()
        const idx = this.tx('readwrite').index('lastUsed')
        const req = idx.openCursor() // ascending lastUsed = LRU first
        req.onsuccess = () => {
          const cur = req.result
          if (cur && over > 0) {
            over -= (cur.value as CacheRecord).bytes
            cur.delete()
            cur.continue()
          } else resolve()
        }
        req.onerror = () => reject(req.error)
      }).catch(reject)
    })
  }

  clear(): Promise<void> {
    return new Promise((resolve, reject) => {
      const req = this.tx('readwrite').clear()
      req.onsuccess = () => resolve()
      req.onerror = () => reject(req.error)
    })
  }
}

function nowMs(): number { return Date.now() }
