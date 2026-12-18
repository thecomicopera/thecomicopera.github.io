/**
 * sequencer.js — WebDrum WD-98 16-pattern (A01–A16) 16/32-step sequencer,
 * Song Chain mode, Roll/Flam/Sub-step engine, Swing/Shuffle, built-in grooves,
 * localStorage persistence + JSON import/export, and lookahead Web Audio scheduler.
 */

import { DRUM_TRACK_IDS, KIT_PRESETS } from './audio.js';

const STORAGE_KEY = 'wd98-groovebox-state-v1';
export const PATTERN_COUNT = 16;
export const MAX_STEPS = 32;

export const ROLL_MODES = Object.freeze(['off', 'flam', '2x', '3x', '4x']);

export function patternCode(index) {
  return `A${String(clamp(index, 0, PATTERN_COUNT - 1) + 1).padStart(2, '0')}`;
}

export function createEmptyDrumStep() {
  return { active: false, velocity: 0.85, roll: 'off' };
}

export function createEmptyBassStep() {
  return { active: false, note: 'C2', velocity: 0.85, length: 1, slide: false };
}

export function createEmptyPattern(name = 'INIT PAT', length = 16) {
  const drums = {};
  for (const id of DRUM_TRACK_IDS) {
    drums[id] = Array.from({ length: MAX_STEPS }, () => createEmptyDrumStep());
  }
  const bass = Array.from({ length: MAX_STEPS }, () => createEmptyBassStep());
  return { name, length: length === 32 ? 32 : 16, drums, bass };
}

/** Normalize roll value from boolean / number / string into canonical 'off'|'flam'|'2x'|'3x'|'4x'. */
export function normalizeRoll(roll) {
  if (roll === true) return '2x';
  if (roll === false || roll == null || roll === 0 || roll === 'off' || roll === 'none') return 'off';
  const s = String(roll).toLowerCase().trim();
  if (s === 'flam') return 'flam';
  if (s === '2' || s === '2x') return '2x';
  if (s === '3' || s === '3x' || s === 'triplet') return '3x';
  if (s === '4' || s === '4x' || s === 'roll') return '4x';
  return 'off';
}

// ==================== BUILT-IN STARTER GROOVE PRESETS ====================

function buildPreset({ name, bpm, swing, kit, length = 16, drums = {}, bass = [] }) {
  const pattern = createEmptyPattern(name, length);
  for (const [trackId, entries] of Object.entries(drums)) {
    if (!pattern.drums[trackId]) continue;
    for (const item of entries) {
      if (typeof item === 'number') {
        if (item >= 0 && item < MAX_STEPS) {
          pattern.drums[trackId][item] = { active: true, velocity: 0.88, roll: 'off' };
        }
      } else if (item && typeof item.step === 'number' && item.step >= 0 && item.step < MAX_STEPS) {
        pattern.drums[trackId][item.step] = {
          active: item.active !== false,
          velocity: clamp(item.velocity ?? 0.88, 0.1, 1.0),
          roll: normalizeRoll(item.roll),
        };
      }
    }
  }
  for (const b of bass) {
    if (b && typeof b.step === 'number' && b.step >= 0 && b.step < MAX_STEPS) {
      pattern.bass[b.step] = {
        active: b.active !== false,
        note: b.note || 'C2',
        velocity: clamp(b.velocity ?? 0.86, 0.1, 1.0),
        length: clamp(Math.round(b.length ?? 1), 1, 4),
        slide: Boolean(b.slide),
      };
    }
  }
  return { name, bpm, swing, kit, pattern };
}

export const PRESET_GROOVES = Object.freeze({
  '90s Boom Bap': buildPreset({
    name: '90s Boom Bap',
    bpm: 92,
    swing: 63,
    kit: '90s Boom Bap',
    length: 16,
    drums: {
      kick:  [
        { step: 0, velocity: 1.0 },
        { step: 7, velocity: 0.72 },
        { step: 8, velocity: 0.95 },
        { step: 10, velocity: 0.85 },
      ],
      snare: [
        { step: 4, velocity: 0.98 },
        { step: 12, velocity: 1.0, roll: 'flam' },
        { step: 15, velocity: 0.45 },
      ],
      ch:    [
        { step: 0, velocity: 0.82 }, { step: 2, velocity: 0.65 },
        { step: 4, velocity: 0.85 }, { step: 6, velocity: 0.62 },
        { step: 8, velocity: 0.82 }, { step: 10, velocity: 0.68 },
        { step: 12, velocity: 0.84 }, { step: 14, velocity: 0.66, roll: '2x' },
      ],
      oh:    [{ step: 6, velocity: 0.55 }],
      rim:   [{ step: 3, velocity: 0.52 }, { step: 11, velocity: 0.55 }],
      perc3: [{ step: 15, velocity: 0.62 }],
    },
    bass: [
      { step: 0,  note: 'C2', velocity: 0.92, length: 3 },
      { step: 6,  note: 'G1', velocity: 0.78, length: 2 },
      { step: 8,  note: 'Bb1', velocity: 0.88, length: 2 },
      { step: 10, note: 'C2', velocity: 0.9, length: 2 },
      { step: 14, note: 'Eb2', velocity: 0.8, length: 2, slide: true },
    ],
  }),

  'Bristol Trip-Hop': buildPreset({
    name: 'Bristol Trip-Hop',
    bpm: 82,
    swing: 59,
    kit: 'Trip-Hop Dust',
    length: 16,
    drums: {
      kick:  [
        { step: 0, velocity: 1.0 },
        { step: 3, velocity: 0.68 },
        { step: 10, velocity: 0.94 },
        { step: 11, velocity: 0.55 },
      ],
      snare: [
        { step: 4, velocity: 0.92 },
        { step: 12, velocity: 0.96 },
      ],
      rim:   [{ step: 7, velocity: 0.65 }, { step: 15, velocity: 0.58 }],
      clap:  [{ step: 12, velocity: 0.58 }],
      ch:    [
        { step: 0, velocity: 0.68 }, { step: 2, velocity: 0.52 },
        { step: 4, velocity: 0.72 }, { step: 6, velocity: 0.48 },
        { step: 8, velocity: 0.68 }, { step: 10, velocity: 0.55 },
        { step: 12, velocity: 0.70 }, { step: 14, velocity: 0.50 },
      ],
      oh:    [{ step: 14, velocity: 0.48 }],
      perc3: [{ step: 8, velocity: 0.5 }],
    },
    bass: [
      { step: 0,  note: 'F1', velocity: 0.95, length: 4 },
      { step: 6,  note: 'G#1', velocity: 0.82, length: 2 },
      { step: 10, note: 'C2', velocity: 0.9, length: 3 },
      { step: 14, note: 'G1', velocity: 0.78, length: 2, slide: true },
    ],
  }),

  'Amen-ish Break': buildPreset({
    name: 'Amen-ish Break',
    bpm: 164,
    swing: 52,
    kit: 'Acid Jungle',
    length: 32,
    drums: {
      kick:  [
        { step: 0, velocity: 1.0 }, { step: 2, velocity: 0.85 },
        { step: 10, velocity: 0.95 }, { step: 11, velocity: 0.78 },
        { step: 16, velocity: 1.0 }, { step: 18, velocity: 0.85 },
        { step: 26, velocity: 0.96 }, { step: 29, velocity: 0.72 },
      ],
      snare: [
        { step: 4, velocity: 1.0 }, { step: 7, velocity: 0.56 },
        { step: 9, velocity: 0.52 }, { step: 12, velocity: 0.98 },
        { step: 15, velocity: 0.60 },
        { step: 20, velocity: 1.0 }, { step: 23, velocity: 0.58 },
        { step: 25, velocity: 0.55 }, { step: 28, velocity: 1.0, roll: '2x' },
        { step: 30, velocity: 0.82, roll: '3x' },
      ],
      ch:    [
        0, 2, 4, 6, 8, 10, 12, 14,
        16, 18, 20, 22, 24, 26, 28, 30,
      ].map((step) => ({ step, velocity: step % 4 === 0 ? 0.78 : 0.56 })),
      oh:    [{ step: 6, velocity: 0.65 }, { step: 22, velocity: 0.68 }],
      crash: [{ step: 0, velocity: 0.62 }],
      ltom:  [{ step: 31, velocity: 0.82 }],
    },
    bass: [
      { step: 0,  note: 'D1', velocity: 0.95, length: 4 },
      { step: 6,  note: 'F1', velocity: 0.86, length: 2 },
      { step: 10, note: 'A1', velocity: 0.92, length: 3 },
      { step: 14, note: 'G1', velocity: 0.84, length: 2, slide: true },
      { step: 16, note: 'D1', velocity: 0.96, length: 4 },
      { step: 22, note: 'C2', velocity: 0.88, length: 2 },
      { step: 26, note: 'Bb1', velocity: 0.9, length: 3 },
      { step: 30, note: 'A1', velocity: 0.85, length: 2, slide: true },
    ],
  }),

  'Electro Funk': buildPreset({
    name: 'Electro Funk',
    bpm: 118,
    swing: 54,
    kit: 'Electro Crisp',
    length: 16,
    drums: {
      kick:  [
        { step: 0, velocity: 1.0 },
        { step: 6, velocity: 0.9 },
        { step: 10, velocity: 0.96 },
      ],
      snare: [
        { step: 4, velocity: 0.95 },
        { step: 12, velocity: 1.0 },
      ],
      clap:  [
        { step: 4, velocity: 0.88 },
        { step: 12, velocity: 0.92 },
        { step: 15, velocity: 0.62, roll: '2x' },
      ],
      ch:    [
        0, 1, 2, 3, 4, 5, 6, 8, 9, 10, 11, 12, 13, 14,
      ].map((step) => ({ step, velocity: step % 2 === 0 ? 0.78 : 0.44 })),
      oh:    [{ step: 7, velocity: 0.72 }, { step: 15, velocity: 0.7 }],
      perc2: [{ step: 2, velocity: 0.66 }, { step: 5, velocity: 0.58 }, { step: 11, velocity: 0.7 }],
      htom:  [{ step: 14, velocity: 0.78 }],
      mtom:  [{ step: 15, velocity: 0.82 }],
    },
    bass: [
      { step: 0,  note: 'E1', velocity: 0.95, length: 2 },
      { step: 2,  note: 'E2', velocity: 0.86, length: 1 },
      { step: 4,  note: 'G1', velocity: 0.84, length: 2 },
      { step: 6,  note: 'A1', velocity: 0.92, length: 2 },
      { step: 8,  note: 'B1', velocity: 0.86, length: 1 },
      { step: 10, note: 'E1', velocity: 0.96, length: 2 },
      { step: 12, note: 'D2', velocity: 0.88, length: 2, slide: true },
      { step: 14, note: 'B1', velocity: 0.84, length: 2 },
    ],
  }),
});

export const PRESET_NAMES = Object.keys(PRESET_GROOVES);

function clonePattern(pat) {
  const copy = createEmptyPattern(pat.name, pat.length);
  for (const id of DRUM_TRACK_IDS) {
    copy.drums[id] = pat.drums[id].map((s) => ({
      active: Boolean(s.active),
      velocity: clamp(s.velocity ?? 0.85, 0.1, 1.0),
      roll: normalizeRoll(s.roll),
    }));
  }
  copy.bass = pat.bass.map((s) => ({
    active: Boolean(s.active),
    note: s.note || 'C2',
    velocity: clamp(s.velocity ?? 0.85, 0.1, 1.0),
    length: clamp(Math.round(s.length ?? 1), 1, 4),
    slide: Boolean(s.slide),
  }));
  return copy;
}

export class GrooveSequencer {
  /**
   * @param {import('./audio.js').GrooveAudioEngine} audio
   */
  constructor(audio) {
    this.audio = audio;

    // Transport & groove
    this.bpm = 92;
    this.swing = 63; // 50..75
    this.isPlaying = false;
    this.activePatternIndex = 0; // 0..15 (A01..A16)
    this.songMode = false;
    this.songChain = [0, 0, 1, 2]; // Pattern indices
    this.songChainPos = 0;

    // Preserve or toggle user samples on kit switch
    this.preserveSamplesOnKitChange = true;

    // Mute / Solo state
    this.partMute = { drums: false, bass: false };
    this.partSolo = { drums: false, bass: false };
    this.drumMute = Object.fromEntries(DRUM_TRACK_IDS.map((id) => [id, false]));
    this.drumSolo = Object.fromEntries(DRUM_TRACK_IDS.map((id) => [id, false]));

    // 16-Pattern bank
    this.patterns = this._createDefaultBank();

    // Scheduler internals (lookahead Web Audio + rAF visual sync queue)
    this._scheduleAheadTime = 0.12; // seconds
    this._lookaheadMs = 22;
    this._timerId = null;
    this._rafId = null;
    this._nextNoteTime = 0;
    this._currentStep = 0;
    this._visualStep = -1;
    this._visualQueue = []; // { step, patternIndex, time, triggeredDrums, bassNote }

    // Tap tempo timestamps
    this._tapTimes = [];

    // Listeners
    this._listeners = {
      step: [],
      state: [],
      trigger: [],
    };

    // Debounced persistence timer
    this._saveTimer = null;

    this._loadFromStorage();
    this.audio.setBpm(this.bpm);
  }

  _createDefaultBank() {
    const bank = [];
    const presetList = PRESET_NAMES;
    for (let i = 0; i < PATTERN_COUNT; i++) {
      if (i < presetList.length) {
        bank.push(clonePattern(PRESET_GROOVES[presetList[i]].pattern));
      } else {
        bank.push(createEmptyPattern(`USER ${patternCode(i)}`, 16));
      }
    }
    return bank;
  }

  on(event, cb) {
    if (this._listeners[event]) this._listeners[event].push(cb);
  }

  _emit(event, payload) {
    const list = this._listeners[event];
    if (!list) return;
    for (const cb of list) cb(payload);
  }

  get activePattern() {
    return this.patterns[this.activePatternIndex];
  }

  // ==================== TRANSPORT & SCHEDULER ====================

  async play() {
    await this.audio.ensureUnlocked();
    if (this.isPlaying) return;

    this.isPlaying = true;
    this._currentStep = 0;
    this._visualStep = -1;
    this._visualQueue = [];

    if (this.songMode && this.songChain.length > 0) {
      this.songChainPos = 0;
      this.activePatternIndex = clamp(this.songChain[0], 0, PATTERN_COUNT - 1);
    }

    this._nextNoteTime = this.audio.currentTime + 0.04;
    this._startSchedulerLoop();
    this._emit('state', { reason: 'transport' });
  }

  stop() {
    if (!this.isPlaying) return;
    this.isPlaying = false;
    if (this._timerId !== null) {
      clearInterval(this._timerId);
      this._timerId = null;
    }
    if (this._rafId !== null) {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
    this._visualQueue = [];
    this._visualStep = -1;
    this._emit('step', { step: -1, patternIndex: this.activePatternIndex });
    this._emit('state', { reason: 'transport' });
  }

  async togglePlay() {
    if (this.isPlaying) {
      this.stop();
    } else {
      await this.play();
    }
    return this.isPlaying;
  }

  _startSchedulerLoop() {
    if (this._timerId !== null) clearInterval(this._timerId);
    this._timerId = setInterval(() => this._schedulerTick(), this._lookaheadMs);

    const drawLoop = () => {
      if (!this.isPlaying) return;
      this._processVisualQueue();
      this._rafId = requestAnimationFrame(drawLoop);
    };
    this._rafId = requestAnimationFrame(drawLoop);
    // Schedule immediately so first step hits without delay
    this._schedulerTick();
  }

  _schedulerTick() {
    if (!this.isPlaying || !this.audio.ctx) return;
    const now = this.audio.currentTime;

    // Recover gracefully if tab slept for a long time
    if (this._nextNoteTime < now - 0.25) {
      this._nextNoteTime = now + 0.03;
    }

    while (this._nextNoteTime < now + this._scheduleAheadTime) {
      this._scheduleStep(this._currentStep, this._nextNoteTime);
      this._advanceStep();
    }
  }

  _stepDurationSec() {
    return 60 / this.bpm / 4; // 16th note duration
  }

  /**
   * Computes swing-offset Web Audio time for a given 16th step.
   * Swing 50% = straight, 66.7% = triplet shuffle, 75% = heavy boom-bap swing.
   */
  _getSwungTime(step, baseTime) {
    if (step % 2 === 1 && this.swing > 50) {
      const stepDur = this._stepDurationSec();
      const swingFrac = (this.swing - 50) / 50; // 0..0.5
      return baseTime + stepDur * swingFrac * 0.68;
    }
    return baseTime;
  }

  _isPartAudible(part) {
    const anySolo = this.partSolo.drums || this.partSolo.bass;
    if (anySolo) return Boolean(this.partSolo[part]);
    return !this.partMute[part];
  }

  _isDrumVoiceAudible(trackId) {
    if (!this._isPartAudible('drums')) return false;
    const anyVoiceSolo = DRUM_TRACK_IDS.some((id) => this.drumSolo[id]);
    if (anyVoiceSolo) return Boolean(this.drumSolo[trackId]);
    return !this.drumMute[trackId];
  }

  _scheduleStep(step, baseTime) {
    const pat = this.activePattern;
    const stepDur = this._stepDurationSec();
    const hitTime = this._getSwungTime(step, baseTime);
    const triggeredDrums = [];

    // Schedule Drums
    for (const trackId of DRUM_TRACK_IDS) {
      const cell = pat.drums[trackId]?.[step];
      if (!cell || !cell.active) continue;
      if (!this._isDrumVoiceAudible(trackId)) continue;

      const vel = cell.velocity ?? 0.85;
      const roll = normalizeRoll(cell.roll);
      this._scheduleDrumHitWithRoll(trackId, hitTime, vel, roll, stepDur);
      triggeredDrums.push({ trackId, velocity: vel, roll });
    }

    // Schedule Bass
    let bassNote = null;
    if (this._isPartAudible('bass')) {
      const bCell = pat.bass[step];
      if (bCell && bCell.active) {
        const dur = stepDur * clamp(bCell.length || 1, 1, 4) * 0.92;
        this.audio.triggerBass(bCell.note, hitTime, dur, bCell.velocity ?? 0.85, Boolean(bCell.slide));
        bassNote = bCell.note;
      }
    }

    // Queue visual update locked to exact Web Audio hitTime
    this._visualQueue.push({
      step,
      patternIndex: this.activePatternIndex,
      time: hitTime,
      triggeredDrums,
      bassNote,
    });
  }

  _scheduleDrumHitWithRoll(trackId, hitTime, vel, roll, stepDur) {
    if (roll === 'off') {
      this.audio.triggerDrum(trackId, hitTime, vel);
      return;
    }

    if (roll === 'flam') {
      // Grace-note flam: soft grace hit + accented main hit 22ms later
      this.audio.triggerDrum(trackId, hitTime, Math.max(0.25, vel * 0.52));
      this.audio.triggerDrum(trackId, hitTime + 0.022, vel);
      return;
    }

    const count = roll === '2x' ? 2 : roll === '3x' ? 3 : 4;
    const subDur = stepDur / count;
    for (let i = 0; i < count; i++) {
      // Subtle crescendo feel on 3x/4x rolls for natural groovebox vibe
      const subVel = count >= 3 ? vel * (0.68 + 0.32 * (i / (count - 1))) : vel * (i === 0 ? 1.0 : 0.82);
      this.audio.triggerDrum(trackId, hitTime + i * subDur, subVel);
    }
  }

  _advanceStep() {
    const pat = this.activePattern;
    this._nextNoteTime += this._stepDurationSec();
    this._currentStep += 1;

    if (this._currentStep >= pat.length) {
      this._currentStep = 0;
      if (this.songMode && this.songChain.length > 0) {
        this.songChainPos = (this.songChainPos + 1) % this.songChain.length;
        const nextIdx = clamp(this.songChain[this.songChainPos], 0, PATTERN_COUNT - 1);
        if (nextIdx !== this.activePatternIndex) {
          this.activePatternIndex = nextIdx;
          this._emit('state', { reason: 'pattern_change' });
        }
      }
    }
  }

  _processVisualQueue() {
    if (!this.audio.ctx) return;
    const now = this.audio.currentTime;
    let latest = null;
    while (this._visualQueue.length > 0 && this._visualQueue[0].time <= now + 0.012) {
      latest = this._visualQueue.shift();
      if (latest.triggeredDrums.length > 0 || latest.bassNote) {
        this._emit('trigger', latest);
      }
    }
    if (latest && latest.step !== this._visualStep) {
      this._visualStep = latest.step;
      this._emit('step', { step: latest.step, patternIndex: latest.patternIndex });
    }
  }

  // ==================== MUTATION API ====================

  setBpm(bpm) {
    this.bpm = clamp(Math.round(Number(bpm) || 92), 40, 240);
    this.audio.setBpm(this.bpm);
    this._scheduleSave();
    this._emit('state', { reason: 'bpm' });
    return this.bpm;
  }

  setSwing(swing) {
    this.swing = clamp(Math.round(Number(swing) || 50), 50, 75);
    this._scheduleSave();
    this._emit('state', { reason: 'swing' });
    return this.swing;
  }

  tapTempo() {
    const now = performance.now();
    // Reset if gap > 2s
    if (this._tapTimes.length > 0 && now - this._tapTimes[this._tapTimes.length - 1] > 2000) {
      this._tapTimes = [];
    }
    this._tapTimes.push(now);
    if (this._tapTimes.length > 6) this._tapTimes.shift();

    if (this._tapTimes.length >= 2) {
      let sum = 0;
      for (let i = 1; i < this._tapTimes.length; i++) {
        sum += this._tapTimes[i] - this._tapTimes[i - 1];
      }
      const avgMs = sum / (this._tapTimes.length - 1);
      const bpm = Math.round(60000 / avgMs);
      return this.setBpm(bpm);
    }
    return this.bpm;
  }

  setKit(kitName) {
    const ok = this.audio.setKit(kitName);
    if (ok) {
      this._scheduleSave();
      this._emit('state', { reason: 'kit' });
    }
    return ok;
  }

  setActivePattern(index) {
    const idx = clamp(Math.round(Number(index) || 0), 0, PATTERN_COUNT - 1);
    this.activePatternIndex = idx;
    if (this._currentStep >= this.activePattern.length) {
      this._currentStep = this._currentStep % this.activePattern.length;
    }
    this._scheduleSave();
    this._emit('state', { reason: 'pattern' });
    return idx;
  }

  setPatternLength(length) {
    const pat = this.activePattern;
    pat.length = length === 32 ? 32 : 16;
    if (this._currentStep >= pat.length) {
      this._currentStep = this._currentStep % pat.length;
    }
    this._scheduleSave();
    this._emit('state', { reason: 'length' });
    return pat.length;
  }

  /** Copy Bar A (steps 0..15) into Bar B (steps 16..31) when expanding to 32 steps if Bar B is empty. */
  duplicateBarAToB() {
    const pat = this.activePattern;
    for (const id of DRUM_TRACK_IDS) {
      for (let i = 0; i < 16; i++) {
        pat.drums[id][i + 16] = { ...pat.drums[id][i] };
      }
    }
    for (let i = 0; i < 16; i++) {
      pat.bass[i + 16] = { ...pat.bass[i] };
    }
    pat.length = 32;
    this._scheduleSave();
    this._emit('state', { reason: 'steps' });
  }

  setSongMode(enabled) {
    this.songMode = Boolean(enabled);
    if (this.songMode && this.songChain.length > 0) {
      this.songChainPos = 0;
    }
    this._scheduleSave();
    this._emit('state', { reason: 'song' });
    return this.songMode;
  }

  setSongChain(chain) {
    if (!Array.isArray(chain)) return this.songChain;
    this.songChain = chain
      .map((idx) => clamp(Math.round(Number(idx)), 0, PATTERN_COUNT - 1))
      .slice(0, 32);
    if (this.songChainPos >= this.songChain.length) this.songChainPos = 0;
    this._scheduleSave();
    this._emit('state', { reason: 'song' });
    return this.songChain;
  }

  togglePartMute(part) {
    if (part !== 'drums' && part !== 'bass') return;
    this.partMute[part] = !this.partMute[part];
    if (this.partMute[part]) this.partSolo[part] = false;
    this._scheduleSave();
    this._emit('state', { reason: 'mix' });
  }

  togglePartSolo(part) {
    if (part !== 'drums' && part !== 'bass') return;
    this.partSolo[part] = !this.partSolo[part];
    if (this.partSolo[part]) this.partMute[part] = false;
    this._scheduleSave();
    this._emit('state', { reason: 'mix' });
  }

  toggleDrumMute(trackId) {
    if (!(trackId in this.drumMute)) return;
    this.drumMute[trackId] = !this.drumMute[trackId];
    if (this.drumMute[trackId]) this.drumSolo[trackId] = false;
    this._scheduleSave();
    this._emit('state', { reason: 'mix' });
  }

  toggleDrumSolo(trackId) {
    if (!(trackId in this.drumSolo)) return;
    this.drumSolo[trackId] = !this.drumSolo[trackId];
    if (this.drumSolo[trackId]) this.drumMute[trackId] = false;
    this._scheduleSave();
    this._emit('state', { reason: 'mix' });
  }

  /**
   * Set/update steps for a drum voice or 'bass'.
   * Auto-expands pattern length to 32 if any step index >= 16 is activated.
   */
  setSteps(track, stepsArray) {
    const pat = this.activePattern;
    if (!Array.isArray(stepsArray)) throw new Error('steps must be an array');

    const normalizedTrack = String(track || '').toLowerCase().trim();
    let touchedSecondBar = false;

    if (normalizedTrack === 'bass') {
      for (const item of stepsArray) {
        const idx = Math.round(Number(item.step));
        if (Number.isNaN(idx) || idx < 0 || idx >= MAX_STEPS) continue;
        const cur = pat.bass[idx];
        cur.active = Boolean(item.active);
        if (typeof item.note === 'string' && item.note.trim()) cur.note = item.note.trim();
        if (typeof item.velocity === 'number') cur.velocity = clamp(item.velocity, 0.1, 1.0);
        if (typeof item.length === 'number') cur.length = clamp(Math.round(item.length), 1, 4);
        if (typeof item.slide === 'boolean') cur.slide = item.slide;
        if (idx >= 16 && cur.active) touchedSecondBar = true;
      }
    } else if (pat.drums[normalizedTrack]) {
      for (const item of stepsArray) {
        const idx = Math.round(Number(item.step));
        if (Number.isNaN(idx) || idx < 0 || idx >= MAX_STEPS) continue;
        const cur = pat.drums[normalizedTrack][idx];
        cur.active = Boolean(item.active);
        if (typeof item.velocity === 'number') cur.velocity = clamp(item.velocity, 0.1, 1.0);
        if (item.roll !== undefined) cur.roll = normalizeRoll(item.roll);
        if (idx >= 16 && cur.active) touchedSecondBar = true;
      }
    } else {
      throw new Error(`Unknown track "${track}". Valid tracks: ${[...DRUM_TRACK_IDS, 'bass'].join(', ')}`);
    }

    if (touchedSecondBar && pat.length < 32) {
      pat.length = 32;
    }

    this._scheduleSave();
    this._emit('state', { reason: 'steps' });
    return true;
  }

  clearPattern(track) {
    const pat = this.activePattern;
    if (!track || track === 'all') {
      this.patterns[this.activePatternIndex] = createEmptyPattern(`USER ${patternCode(this.activePatternIndex)}`, pat.length);
    } else {
      const t = String(track).toLowerCase().trim();
      if (t === 'bass') {
        pat.bass = Array.from({ length: MAX_STEPS }, () => createEmptyBassStep());
      } else if (t === 'drums') {
        for (const id of DRUM_TRACK_IDS) {
          pat.drums[id] = Array.from({ length: MAX_STEPS }, () => createEmptyDrumStep());
        }
      } else if (pat.drums[t]) {
        pat.drums[t] = Array.from({ length: MAX_STEPS }, () => createEmptyDrumStep());
      } else {
        throw new Error(`Unknown track "${track}"`);
      }
    }
    this._scheduleSave();
    this._emit('state', { reason: 'clear' });
    return true;
  }

  loadPresetPattern(presetName) {
    const lower = String(presetName || '').toLowerCase().trim();
    const matchKey = PRESET_NAMES.find(
      (k) => k.toLowerCase() === lower || k.toLowerCase().includes(lower)
    );
    if (!matchKey) {
      return { ok: false, available: PRESET_NAMES };
    }
    const preset = PRESET_GROOVES[matchKey];
    this.patterns[this.activePatternIndex] = clonePattern(preset.pattern);
    this.setBpm(preset.bpm);
    this.setSwing(preset.swing);
    if (KIT_PRESETS[preset.kit]) {
      this.audio.setKit(preset.kit);
    }
    this._scheduleSave();
    this._emit('state', { reason: 'preset' });
    return { ok: true, preset: matchKey, bpm: preset.bpm, swing: preset.swing, kit: preset.kit };
  }

  // ==================== PERSISTENCE & JSON IMPORT / EXPORT ====================

  exportStateJSON() {
    return JSON.stringify(this.serializeState(), null, 2);
  }

  serializeState() {
    return {
      version: 1,
      bpm: this.bpm,
      swing: this.swing,
      activeKit: this.audio.activeKitName,
      preserveSamplesOnKitChange: this.preserveSamplesOnKitChange,
      activePatternIndex: this.activePatternIndex,
      songMode: this.songMode,
      songChain: [...this.songChain],
      knobsByTarget: structuredClone(this.audio.knobsByTarget),
      partMute: { ...this.partMute },
      partSolo: { ...this.partSolo },
      drumMute: { ...this.drumMute },
      drumSolo: { ...this.drumSolo },
      patterns: this.patterns.map((p) => clonePattern(p)),
    };
  }

  importStateJSON(jsonString) {
    const parsed = typeof jsonString === 'string' ? JSON.parse(jsonString) : jsonString;
    if (!parsed || typeof parsed !== 'object') throw new Error('Invalid WD-98 preset JSON');

    if (typeof parsed.bpm === 'number') this.bpm = clamp(Math.round(parsed.bpm), 40, 240);
    if (typeof parsed.swing === 'number') this.swing = clamp(Math.round(parsed.swing), 50, 75);
    if (typeof parsed.activeKit === 'string') this.audio.setKit(parsed.activeKit);
    if (typeof parsed.preserveSamplesOnKitChange === 'boolean') {
      this.preserveSamplesOnKitChange = parsed.preserveSamplesOnKitChange;
    }
    if (typeof parsed.activePatternIndex === 'number') {
      this.activePatternIndex = clamp(Math.round(parsed.activePatternIndex), 0, PATTERN_COUNT - 1);
    }
    if (typeof parsed.songMode === 'boolean') this.songMode = parsed.songMode;
    if (Array.isArray(parsed.songChain)) {
      this.songChain = parsed.songChain.map((n) => clamp(Math.round(Number(n) || 0), 0, PATTERN_COUNT - 1)).slice(0, 32);
    }
    if (parsed.knobsByTarget && typeof parsed.knobsByTarget === 'object') {
      for (const tgt of ['master', 'drums', 'bass']) {
        if (parsed.knobsByTarget[tgt]) {
          this.audio.setKnobs(tgt, parsed.knobsByTarget[tgt]);
        }
      }
    }
    if (parsed.partMute) Object.assign(this.partMute, parsed.partMute);
    if (parsed.partSolo) Object.assign(this.partSolo, parsed.partSolo);
    if (parsed.drumMute) {
      for (const id of DRUM_TRACK_IDS) {
        if (typeof parsed.drumMute[id] === 'boolean') this.drumMute[id] = parsed.drumMute[id];
      }
    }
    if (parsed.drumSolo) {
      for (const id of DRUM_TRACK_IDS) {
        if (typeof parsed.drumSolo[id] === 'boolean') this.drumSolo[id] = parsed.drumSolo[id];
      }
    }
    if (Array.isArray(parsed.patterns) && parsed.patterns.length > 0) {
      const nextBank = this._createDefaultBank();
      for (let i = 0; i < Math.min(PATTERN_COUNT, parsed.patterns.length); i++) {
        const src = parsed.patterns[i];
        if (!src || !src.drums || !src.bass) continue;
        const pat = createEmptyPattern(src.name || patternCode(i), src.length);
        for (const id of DRUM_TRACK_IDS) {
          if (Array.isArray(src.drums[id])) {
            for (let s = 0; s < Math.min(MAX_STEPS, src.drums[id].length); s++) {
              const c = src.drums[id][s];
              if (c) {
                pat.drums[id][s] = {
                  active: Boolean(c.active),
                  velocity: clamp(c.velocity ?? 0.85, 0.1, 1.0),
                  roll: normalizeRoll(c.roll),
                };
              }
            }
          }
        }
        if (Array.isArray(src.bass)) {
          for (let s = 0; s < Math.min(MAX_STEPS, src.bass.length); s++) {
            const b = src.bass[s];
            if (b) {
              pat.bass[s] = {
                active: Boolean(b.active),
                note: typeof b.note === 'string' ? b.note : 'C2',
                velocity: clamp(b.velocity ?? 0.85, 0.1, 1.0),
                length: clamp(Math.round(b.length ?? 1), 1, 4),
                slide: Boolean(b.slide),
              };
            }
          }
        }
        nextBank[i] = pat;
      }
      this.patterns = nextBank;
    }

    this.audio.setBpm(this.bpm);
    this._saveNow();
    this._emit('state', { reason: 'import' });
    return true;
  }

  _scheduleSave() {
    if (this._saveTimer) clearTimeout(this._saveTimer);
    this._saveTimer = setTimeout(() => this._saveNow(), 250);
  }

  _saveNow() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.serializeState()));
    } catch (err) {
      console.warn('[WD-98] Failed saving state to localStorage:', err);
    }
  }

  _loadFromStorage() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      this.importStateJSON(raw);
    } catch (err) {
      console.warn('[WD-98] Ignoring invalid saved state:', err);
    }
  }

  resetFactoryState() {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore
    }
    this.bpm = 92;
    this.swing = 63;
    this.activePatternIndex = 0;
    this.songMode = false;
    this.songChain = [0, 0, 1, 2];
    this.partMute = { drums: false, bass: false };
    this.partSolo = { drums: false, bass: false };
    this.drumMute = Object.fromEntries(DRUM_TRACK_IDS.map((id) => [id, false]));
    this.drumSolo = Object.fromEntries(DRUM_TRACK_IDS.map((id) => [id, false]));
    this.patterns = this._createDefaultBank();
    this.audio.setKit('90s Boom Bap');
    this.audio.setBpm(this.bpm);
    this._saveNow();
    this._emit('state', { reason: 'reset' });
  }
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}
