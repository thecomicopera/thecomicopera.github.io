/**
 * @fileoverview Local Sample Store backed by IndexedDB.
 *
 * Persists user drag-and-drop audio files (ArrayBuffers) keyed by
 * `${instanceId}::${slotId}` so custom drum/instrument samples survive page
 * reloads completely locally with zero backend dependencies.
 */

const DB_NAME = 'Rack01SampleStoreV1';
const DB_VERSION = 1;
const STORE_NAME = 'samples';

function makeKey(instanceId, slotId) {
  return `${instanceId}::${slotId}`;
}

export class SampleStore {
  constructor() {
    /** @type {Promise<IDBDatabase | null> | null} */
    this._dbPromise = null;
    /** @type {Map<string, { key: string, instanceId: string, slotId: string, name: string, type: string, buffer: ArrayBuffer, updatedAt: number }>} */
    this._memoryFallback = new Map();
  }

  /**
   * Opens (or returns cached) IndexedDB connection, gracefully falling back to
   * in-memory storage if IndexedDB is restricted.
   * @returns {Promise<IDBDatabase | null>}
   */
  _openDB() {
    if (this._dbPromise) return this._dbPromise;

    if (typeof indexedDB === 'undefined') {
      this._dbPromise = Promise.resolve(null);
      return this._dbPromise;
    }

    this._dbPromise = new Promise((resolve) => {
      try {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(STORE_NAME)) {
            const store = db.createObjectStore(STORE_NAME, { keyPath: 'key' });
            store.createIndex('instanceId', 'instanceId', { unique: false });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => {
          console.warn('[SampleStore] IndexedDB unavailable, using in-memory fallback.', req.error);
          resolve(null);
        };
      } catch (err) {
        console.warn('[SampleStore] IndexedDB open failed, using in-memory fallback.', err);
        resolve(null);
      }
    });

    return this._dbPromise;
  }

  /**
   * Save a sample ArrayBuffer for an instrument slot.
   * @param {string} instanceId
   * @param {string} slotId
   * @param {{ name: string, type?: string, buffer: ArrayBuffer }} sample
   */
  async saveSample(instanceId, slotId, sample) {
    const key = makeKey(instanceId, slotId);
    const record = {
      key,
      instanceId,
      slotId,
      name: sample.name || 'sample.wav',
      type: sample.type || 'audio/wav',
      buffer: sample.buffer.slice(0),
      updatedAt: Date.now(),
    };

    this._memoryFallback.set(key, record);

    const db = await this._openDB();
    if (!db) return;

    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  /**
   * Load a sample record for an instrument slot.
   * @param {string} instanceId
   * @param {string} slotId
   * @returns {Promise<{ name: string, type: string, buffer: ArrayBuffer } | null>}
   */
  async loadSample(instanceId, slotId) {
    const key = makeKey(instanceId, slotId);
    const db = await this._openDB();
    if (!db) {
      const mem = this._memoryFallback.get(key);
      return mem ? { name: mem.name, type: mem.type, buffer: mem.buffer.slice(0) } : null;
    }

    return new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => {
        const rec = req.result;
        if (!rec) {
          resolve(null);
          return;
        }
        resolve({
          name: rec.name,
          type: rec.type,
          buffer: rec.buffer.slice(0),
        });
      };
      req.onerror = () => resolve(null);
    });
  }

  /**
   * List all saved samples belonging to a specific instrument instance.
   * @param {string} instanceId
   * @returns {Promise<Array<{ slotId: string, name: string, type: string, buffer: ArrayBuffer }>>}
   */
  async listForInstance(instanceId) {
    const db = await this._openDB();
    if (!db) {
      const out = [];
      for (const rec of this._memoryFallback.values()) {
        if (rec.instanceId === instanceId) {
          out.push({
            slotId: rec.slotId,
            name: rec.name,
            type: rec.type,
            buffer: rec.buffer.slice(0),
          });
        }
      }
      return out;
    }

    return new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const index = tx.objectStore(STORE_NAME).index('instanceId');
      const req = index.getAll(instanceId);
      req.onsuccess = () => {
        const list = (req.result || []).map((rec) => ({
          slotId: rec.slotId,
          name: rec.name,
          type: rec.type,
          buffer: rec.buffer.slice(0),
        }));
        resolve(list);
      };
      req.onerror = () => resolve([]);
    });
  }

  /**
   * Delete a single slot sample.
   * @param {string} instanceId
   * @param {string} slotId
   */
  async deleteSample(instanceId, slotId) {
    const key = makeKey(instanceId, slotId);
    this._memoryFallback.delete(key);

    const db = await this._openDB();
    if (!db) return;

    return new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  }

  /**
   * Delete all samples belonging to an instrument instance.
   * @param {string} instanceId
   */
  async deleteForInstance(instanceId) {
    for (const [key, rec] of this._memoryFallback.entries()) {
      if (rec.instanceId === instanceId) {
        this._memoryFallback.delete(key);
      }
    }

    const db = await this._openDB();
    if (!db) return;

    return new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const index = store.index('instanceId');
      const req = index.getAllKeys(instanceId);
      req.onsuccess = () => {
        for (const key of req.result || []) {
          store.delete(key);
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  }
}
