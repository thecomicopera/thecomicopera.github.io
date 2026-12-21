/**
 * @fileoverview MIDI-Ready Control & Note Routing Bus (`core/router.js`).
 *
 * Decouples controllers (Piano Roll, WebMCP, future Web MIDI API inputs,
 * future hardware CV/Arp sequencers) from sound-generating rack instruments.
 *
 * Supports:
 * - Direct instance targeting (`targetId`: "aurora_1", "wd98_1", "synth_1")
 * - MIDI channel routing (`channel`: "omni" | 1..16)
 * - Standard 3-byte MIDI message parsing (`handleMidiMessage`) ready for
 *   `navigator.requestMIDIAccess()` plug-in later
 * - Sample-accurate Web Audio scheduled timestamps (`time`)
 * - Automatic `allNotesOff()` safety on transport stop
 */

import { clamp } from './instrument-contract.js';

export class ControlRouter {
  /**
   * @param {{ engine: import('./engine.js').AudioEngine, rack: import('./rack.js').RackManager }} deps
   */
  constructor({ engine, rack }) {
    this.engine = engine;
    this.rack = rack;

    /** @type {Map<string, { channel: 'omni' | number, receiveNotes: boolean, receiveCC: boolean }>} */
    this._routes = new Map();
    /** @type {Set<(ev: any) => void>} */
    this._activityListeners = new Set();
    /** @type {Set<() => void>} */
    this._routeChangeListeners = new Set();
  }

  onActivity(fn) {
    this._activityListeners.add(fn);
    return () => this._activityListeners.delete(fn);
  }

  onRouteChange(fn) {
    this._routeChangeListeners.add(fn);
    return () => this._routeChangeListeners.delete(fn);
  }

  _emitActivity(ev) {
    for (const fn of this._activityListeners) {
      try {
        fn(ev);
      } catch {
        // ignore
      }
    }
  }

  _emitRouteChange() {
    for (const fn of this._routeChangeListeners) {
      try {
        fn();
      } catch {
        // ignore
      }
    }
  }

  ensureRoute(targetId) {
    if (!this._routes.has(targetId)) {
      this._routes.set(targetId, {
        channel: 'omni',
        receiveNotes: true,
        receiveCC: true,
      });
    }
    return this._routes.get(targetId);
  }

  removeRoute(targetId) {
    if (this._routes.delete(targetId)) {
      this._emitRouteChange();
    }
  }

  /**
   * Configure MIDI channel & receive flags for an instrument.
   * @param {string} targetId
   * @param {{ channel?: 'omni' | number, receiveNotes?: boolean, receiveCC?: boolean }} patch
   */
  setRoute(targetId, patch = {}) {
    const unit = this.rack.get(targetId);
    if (!unit) throw new Error(`Cannot configure route: unknown instrument "${targetId}".`);
    const route = this.ensureRoute(targetId);
    if (patch.channel !== undefined) {
      if (patch.channel === 'omni' || patch.channel === 0 || patch.channel === null) {
        route.channel = 'omni';
      } else {
        route.channel = Math.round(clamp(Number(patch.channel), 1, 16));
      }
    }
    if (patch.receiveNotes !== undefined) route.receiveNotes = Boolean(patch.receiveNotes);
    if (patch.receiveCC !== undefined) route.receiveCC = Boolean(patch.receiveCC);
    this._emitRouteChange();
    this.rack.scheduleSave();
    return { targetId, ...route };
  }

  /**
   * Returns metadata and routing settings for all currently mounted rack instruments.
   */
  listTargets() {
    return this.rack.list().map((unit) => {
      const route = this.ensureRoute(unit.id);
      const inst = unit.instance;
      const noteMap = typeof inst.getNoteMap === 'function' ? inst.getNoteMap() : null;
      return {
        id: unit.id,
        name: unit.name,
        type: unit.type,
        channel: route.channel,
        receiveNotes: route.receiveNotes,
        receiveCC: route.receiveCC,
        supportsNotes: typeof inst.noteOn === 'function',
        supportsCC: typeof inst.onControlChange === 'function',
        isDrumMap: Boolean(noteMap && noteMap.length > 0),
        noteMap,
      };
    });
  }

  getTargetInfo(targetId) {
    return this.listTargets().find((t) => t.id === targetId) || null;
  }

  /**
   * Route a Note On event directly to a target instrument.
   * @param {string} targetId
   * @param {number} midiNote 0-127
   * @param {number} [velocity=0.85] 0..1
   * @param {number} [time] Web Audio time in seconds
   * @param {'ui'|'midi'|'pianoroll'|'webmcp'} [source='ui']
   */
  noteOn(targetId, midiNote, velocity = 0.85, time, source = 'ui') {
    const unit = this.rack.get(targetId);
    if (!unit) return false;
    const route = this.ensureRoute(targetId);
    if (!route.receiveNotes) return false;
    const inst = unit.instance;
    if (typeof inst.noteOn !== 'function') return false;

    const note = Math.round(clamp(Number(midiNote), 0, 127));
    const vel = clamp(Number(velocity), 0.01, 1.0);
    const t = time ?? this.engine.ctx?.currentTime ?? 0;

    inst.noteOn(note, vel, t);
    this._emitActivity({ type: 'noteOn', targetId, note, velocity: vel, time: t, source });
    return true;
  }

  /**
   * Route a Note Off event directly to a target instrument.
   * @param {string} targetId
   * @param {number} midiNote 0-127
   * @param {number} [time] Web Audio time in seconds
   * @param {'ui'|'midi'|'pianoroll'|'webmcp'} [source='ui']
   */
  noteOff(targetId, midiNote, time, source = 'ui') {
    const unit = this.rack.get(targetId);
    if (!unit) return false;
    const inst = unit.instance;
    if (typeof inst.noteOff !== 'function') return false;

    const note = Math.round(clamp(Number(midiNote), 0, 127));
    const t = time ?? this.engine.ctx?.currentTime ?? 0;

    inst.noteOff(note, t);
    this._emitActivity({ type: 'noteOff', targetId, note, time: t, source });
    return true;
  }

  /**
   * Stop all sounding notes on one target or across the entire rack.
   * @param {string} [targetId]
   */
  allNotesOff(targetId) {
    const units = targetId ? [this.rack.get(targetId)].filter(Boolean) : this.rack.list();
    for (const unit of units) {
      if (typeof unit.instance.allNotesOff === 'function') {
        try {
          unit.instance.allNotesOff();
        } catch (err) {
          console.error(`[ControlRouter] allNotesOff failed on ${unit.id}:`, err);
        }
      }
    }
  }

  /**
   * Route a MIDI Control Change (CC 0-127, normalized value 0..1) to an instrument.
   * Standard mappings supported across rack instruments:
   * - CC 1: Mod Wheel / LFO Depth
   * - CC 7: Channel Volume (handled at mixer level too)
   * - CC 71: Filter Resonance
   * - CC 74: Filter Cutoff
   * - CC 91: Reverb Send
   * - CC 94: Delay Send
   *
   * @param {string} targetId
   * @param {number} cc 0-127
   * @param {number} value 0..1 (values > 1 are automatically normalized from 0..127)
   * @param {number} [time]
   */
  controlChange(targetId, cc, value, time) {
    const unit = this.rack.get(targetId);
    if (!unit) return false;
    const route = this.ensureRoute(targetId);
    if (!route.receiveCC) return false;

    const ccNum = Math.round(clamp(Number(cc), 0, 127));
    const norm = value > 1 ? clamp(Number(value) / 127, 0, 1) : clamp(Number(value), 0, 1);
    const t = time ?? this.engine.ctx?.currentTime ?? 0;

    // Host mixer standard CCs
    if (ccNum === 7) {
      this.rack.setMixer(targetId, { volume: norm * 1.15 });
    } else if (ccNum === 91) {
      this.rack.setMixer(targetId, { reverbSend: norm });
    } else if (ccNum === 94) {
      this.rack.setMixer(targetId, { delaySend: norm });
    } else if (typeof unit.instance.onControlChange === 'function') {
      unit.instance.onControlChange(ccNum, norm, t);
    }

    this._emitActivity({ type: 'cc', targetId, cc: ccNum, value: norm, time: t });
    return true;
  }

  /**
   * Standard 3-byte MIDI message entry point — wired directly from Web MIDI API
   * (`input.onmidimessage = (e) => router.handleMidiMessage(e.data)`).
   *
   * @param {Uint8Array | number[]} bytes [status, data1, data2]
   * @param {number} [time]
   * @param {string} [explicitTargetId] Optional override to bypass channel matching
   * @param {'midi'|'ui'|'webmcp'} [source='midi']
   */
  handleMidiMessage(bytes, time, explicitTargetId, source = 'midi') {
    if (!bytes || bytes.length < 2) return;
    const status = bytes[0] & 0xf0;
    const channel = (bytes[0] & 0x0f) + 1; // 1..16
    const data1 = bytes[1] & 0x7f;
    const data2 = bytes.length > 2 ? bytes[2] & 0x7f : 0;

    const targets = explicitTargetId
      ? [this.rack.get(explicitTargetId)].filter(Boolean)
      : this.rack.list().filter((u) => {
          const r = this.ensureRoute(u.id);
          return r.channel === 'omni' || r.channel === channel;
        });

    for (const unit of targets) {
      if (status === 0x90 && data2 > 0) {
        this.noteOn(unit.id, data1, data2 / 127, time, source);
      } else if (status === 0x80 || (status === 0x90 && data2 === 0)) {
        this.noteOff(unit.id, data1, time, source);
      } else if (status === 0xb0) {
        if (data1 === 123 || data1 === 120) {
          this.allNotesOff(unit.id);
        } else {
          this.controlChange(unit.id, data1, data2 / 127, time);
        }
      }
    }
  }

  getState() {
    const routes = {};
    for (const unit of this.rack.list()) {
      routes[unit.id] = { ...this.ensureRoute(unit.id) };
    }
    return { routes };
  }

  setState(data) {
    this._routes.clear();
    if (data && data.routes && typeof data.routes === 'object') {
      for (const [id, cfg] of Object.entries(data.routes)) {
        if (!cfg || typeof cfg !== 'object') continue;
        this._routes.set(id, {
          channel: cfg.channel === 'omni' ? 'omni' : Math.round(clamp(Number(cfg.channel) || 1, 1, 16)),
          receiveNotes: cfg.receiveNotes !== false,
          receiveCC: cfg.receiveCC !== false,
        });
      }
    }
    this._emitRouteChange();
  }
}
