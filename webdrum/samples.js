/**
 * samples.js — IndexedDB local persistence & AudioBuffer decoding for WD-98 custom pad samples.
 * Stores raw ArrayBuffers + per-pad trim/rate/decay metadata so custom kits survive reloads offline.
 */

const DB_NAME = 'wd98-samples-db';
const DB_VERSION = 1;
const STORE_NAME = 'pad_samples';

export const DEFAULT_SAMPLE_PARAMS = Object.freeze({
  startTrim: 0,      // 0..0.9 (fraction of buffer duration)
  playbackRate: 1.0, // 0.25..2.5
  decay: 1.0,        // 0.05..1.0 (1.0 = full sample length)
});

export class SampleStore {
  constructor() {
    /** @type {IDBDatabase|null} */
    this.db = null;
    /**
     * In-memory cache keyed by pad trackId ('kick', 'snare', etc.)
     * Value: { trackId, filename, mimeType, arrayBuffer, audioBuffer, startTrim, playbackRate, decay, enabled }
     * @type {Map<string, object>}
     */
    this.samples = new Map();
    this._readyPromise = null;
  }

  /** Open IndexedDB and hydrate raw sample entries into memory (decoding happens lazily once AudioContext exists). */
  async init() {
    if (this._readyPromise) return this._readyPromise;
    this._readyPromise = (async () => {
      try {
        this.db = await this._openDB();
        const records = await this._getAllRecords();
        for (const rec of records) {
          if (!rec || !rec.trackId || !rec.arrayBuffer) continue;
          this.samples.set(rec.trackId, {
            trackId: rec.trackId,
            filename: rec.filename || 'sample.wav',
            mimeType: rec.mimeType || 'audio/wav',
            arrayBuffer: rec.arrayBuffer,
            audioBuffer: null,
            startTrim: clamp(rec.startTrim ?? DEFAULT_SAMPLE_PARAMS.startTrim, 0, 0.9),
            playbackRate: clamp(rec.playbackRate ?? DEFAULT_SAMPLE_PARAMS.playbackRate, 0.25, 2.5),
            decay: clamp(rec.decay ?? DEFAULT_SAMPLE_PARAMS.decay, 0.05, 1.0),
            enabled: rec.enabled !== false,
          });
        }
      } catch (err) {
        console.warn('[WD-98] IndexedDB unavailable, custom samples will be session-only:', err);
      }
      return this.samples;
    })();
    return this._readyPromise;
  }

  _openDB() {
    return new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('IndexedDB not supported'));
        return;
      }
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'trackId' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  _getAllRecords() {
    return new Promise((resolve, reject) => {
      if (!this.db) return resolve([]);
      const tx = this.db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  }

  _putRecord(record) {
    return new Promise((resolve, reject) => {
      if (!this.db) return resolve();
      const tx = this.db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(record);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  }

  _deleteRecord(trackId) {
    return new Promise((resolve, reject) => {
      if (!this.db) return resolve();
      const tx = this.db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.delete(trackId);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  }

  /**
   * Decode all stored ArrayBuffers using a live AudioContext.
   * Safe to call multiple times; skips already-decoded entries.
   */
  async decodeAll(audioCtx) {
    if (!audioCtx) return;
    const tasks = [];
    for (const entry of this.samples.values()) {
      if (!entry.audioBuffer && entry.arrayBuffer) {
        tasks.push(
          this._decodeBuffer(audioCtx, entry.arrayBuffer)
            .then((decoded) => {
              entry.audioBuffer = decoded;
            })
            .catch((err) => {
              console.warn(`[WD-98] Failed decoding cached sample for ${entry.trackId}:`, err);
            })
        );
      }
    }
    await Promise.all(tasks);
  }

  async _decodeBuffer(audioCtx, arrayBuffer) {
    // Slice so decodeAudioData never detaches our persisted ArrayBuffer copy
    const copy = arrayBuffer.slice(0);
    return audioCtx.decodeAudioData(copy);
  }

  /**
   * Load a dropped/selected audio File onto a drum pad, decode it, and persist to IndexedDB.
   */
  async loadFileForPad(trackId, file, audioCtx) {
    if (!file) throw new Error('No file provided');
    const arrayBuffer = await file.arrayBuffer();
    let audioBuffer = null;
    if (audioCtx) {
      audioBuffer = await this._decodeBuffer(audioCtx, arrayBuffer);
    }

    const entry = {
      trackId,
      filename: file.name || 'custom.wav',
      mimeType: file.type || 'audio/wav',
      arrayBuffer,
      audioBuffer,
      startTrim: DEFAULT_SAMPLE_PARAMS.startTrim,
      playbackRate: DEFAULT_SAMPLE_PARAMS.playbackRate,
      decay: DEFAULT_SAMPLE_PARAMS.decay,
      enabled: true,
    };

    this.samples.set(trackId, entry);
    await this._persistEntry(entry);
    return entry;
  }

  async _persistEntry(entry) {
    if (!this.db) return;
    await this._putRecord({
      trackId: entry.trackId,
      filename: entry.filename,
      mimeType: entry.mimeType,
      arrayBuffer: entry.arrayBuffer,
      startTrim: entry.startTrim,
      playbackRate: entry.playbackRate,
      decay: entry.decay,
      enabled: entry.enabled,
    });
  }

  /**
   * Update trim, pitch/playbackRate, decay, or enabled state for a pad's custom sample.
   */
  async updateSampleParams(trackId, patch) {
    const entry = this.samples.get(trackId);
    if (!entry) return null;
    if (typeof patch.startTrim === 'number') {
      entry.startTrim = clamp(patch.startTrim, 0, 0.9);
    }
    if (typeof patch.playbackRate === 'number') {
      entry.playbackRate = clamp(patch.playbackRate, 0.25, 2.5);
    }
    if (typeof patch.decay === 'number') {
      entry.decay = clamp(patch.decay, 0.05, 1.0);
    }
    if (typeof patch.enabled === 'boolean') {
      entry.enabled = patch.enabled;
    }
    await this._persistEntry(entry);
    return entry;
  }

  /** Toggle all loaded samples on or off (useful when switching kits without deleting user samples). */
  async setAllSamplesEnabled(enabled) {
    const updates = [];
    for (const entry of this.samples.values()) {
      entry.enabled = Boolean(enabled);
      updates.push(this._persistEntry(entry));
    }
    await Promise.all(updates);
  }

  /** Revert a pad back to its synthesized voice and remove the stored sample from IndexedDB. */
  async clearSample(trackId) {
    const existed = this.samples.delete(trackId);
    await this._deleteRecord(trackId);
    return existed;
  }

  /** Get active sample entry if loaded & enabled & decoded (or raw). */
  getSample(trackId) {
    return this.samples.get(trackId) || null;
  }

  /** True if pad currently routes to custom sample playback. */
  isSampleActive(trackId) {
    const entry = this.samples.get(trackId);
    return Boolean(entry && entry.enabled);
  }

  /** Structured pad source summary for UI & WebMCP get_state. */
  getPadSourceSummary(trackIds) {
    const out = {};
    for (const id of trackIds) {
      const entry = this.samples.get(id);
      if (entry && entry.enabled) {
        out[id] = {
          mode: 'sample',
          filename: entry.filename,
          startTrim: Number(entry.startTrim.toFixed(3)),
          playbackRate: Number(entry.playbackRate.toFixed(3)),
          decay: Number(entry.decay.toFixed(3)),
          durationSec: entry.audioBuffer ? Number(entry.audioBuffer.duration.toFixed(3)) : null,
        };
      } else {
        out[id] = {
          mode: 'synth',
          filename: entry ? entry.filename : null,
          sampleLoaded: Boolean(entry),
        };
      }
    }
    return out;
  }
}

export function truncateFilename(name, maxLen = 14) {
  if (!name) return '';
  if (name.length <= maxLen) return name;
  const dot = name.lastIndexOf('.');
  if (dot > 0 && name.length - dot <= 5) {
    const ext = name.slice(dot);
    const baseLen = Math.max(3, maxLen - ext.length - 1);
    return `${name.slice(0, baseLen)}…${ext}`;
  }
  return `${name.slice(0, maxLen - 1)}…`;
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}
