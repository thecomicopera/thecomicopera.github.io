/**
 * @fileoverview WD98 Drum & Bass Groovebox (Flagship Instrument).
 *
 * Implements the Rack Instrument Contract:
 * - 13 velocity-sensitive synthesized/sample-capable drum pads + 1 monophonic Bass track
 * - 16-step sequencer with toggleable A/B banks (32 steps) + Flam / 2x / 3x / 4x Roll triggers
 * - 4 distinct Web Audio synthesized kit presets (Boom Bap, Trip-Hop, Acid Jungle, Electro)
 * - Per-pad local drag-and-drop sample slots (.wav/.mp3/.ogg/.flac) persisted via IndexedDB,
 *   with Start Trim, Pitch, Decay controls and one-click Revert to Synth
 * - Real-time front-panel Cutoff, Resonance, Decay, and Drive/Bitcrush knobs
 * - 4 loadable starter groove presets
 * - Full WebMCP tool surface
 */

import { clamp, createRotaryKnob, midiToFreq, midiToNoteName } from '../core/instrument-contract.js';

export const WD98_PADS = [
  { id: 'kick', short: 'BD', name: 'Kick', key: 'z', defaultPitch: 0 },
  { id: 'snare', short: 'SD', name: 'Snare', key: 'x', defaultPitch: 0 },
  { id: 'rim', short: 'RM', name: 'Rimshot', key: 'c', defaultPitch: 0 },
  { id: 'clap', short: 'CP', name: 'Clap', key: 'v', defaultPitch: 0 },
  { id: 'ch', short: 'CH', name: 'Closed Hat', key: 'b', defaultPitch: 0 },
  { id: 'oh', short: 'OH', name: 'Open Hat', key: 'n', defaultPitch: 0 },
  { id: 'crash', short: 'CR', name: 'Crash/Ride', key: 'm', defaultPitch: 0 },
  { id: 'ltom', short: 'LT', name: 'Low Tom', key: 'a', defaultPitch: 0 },
  { id: 'mtom', short: 'MT', name: 'Mid Tom', key: 's', defaultPitch: 0 },
  { id: 'htom', short: 'HT', name: 'High Tom', key: 'd', defaultPitch: 0 },
  { id: 'perc1', short: 'P1', name: 'Conga', key: 'f', defaultPitch: 0 },
  { id: 'perc2', short: 'P2', name: 'Cowbell', key: 'g', defaultPitch: 0 },
  { id: 'fx', short: 'FX', name: 'Lo-Fi Hit', key: 'h', defaultPitch: 0 },
];

const ALL_TRACK_IDS = [...WD98_PADS.map((p) => p.id), 'bass'];

// GM-aligned MIDI note mapping for Piano Roll Drum Map & external MIDI controllers
const WD98_MIDI_TO_PAD = {
  36: 'kick',
  37: 'rim',
  38: 'snare',
  39: 'clap',
  40: 'ltom',
  41: 'mtom',
  42: 'ch',
  43: 'htom',
  44: 'perc1',
  45: 'perc2',
  46: 'oh',
  47: 'fx',
  48: 'crash',
};

const WD98_NOTE_MAP = [
  ...Object.entries(WD98_MIDI_TO_PAD).map(([midi, padId]) => {
    const pad = WD98_PADS.find((p) => p.id === padId);
    return { note: Number(midi), short: pad?.short || padId.toUpperCase(), label: `${pad?.short} ${pad?.name}` };
  }),
  ...Array.from({ length: 12 }, (_, idx) => {
    const midi = 24 + idx;
    return { note: midi, short: 'BS', label: `BASS ${midiToNoteName(midi)}` };
  }),
].sort((a, b) => a.note - b.note);

const KIT_PRESETS = {
  'boom-bap': {
    label: '90s Boom Bap',
    kick: { startFreq: 145, endFreq: 44, decay: 0.32, click: 0.45, punch: 0.25 },
    snare: { toneFreq: 190, noiseCutoff: 2800, decay: 0.2, snap: 0.85 },
    rim: { freq: 520, decay: 0.055 },
    clap: { filterFreq: 1450, decay: 0.22 },
    ch: { cutoff: 7600, decay: 0.055 },
    oh: { cutoff: 6800, decay: 0.34 },
    crash: { cutoff: 5200, decay: 0.95 },
    ltom: { startFreq: 118, endFreq: 68, decay: 0.26 },
    mtom: { startFreq: 168, endFreq: 96, decay: 0.22 },
    htom: { startFreq: 235, endFreq: 135, decay: 0.19 },
    perc1: { startFreq: 310, endFreq: 210, decay: 0.14 },
    perc2: { freqA: 540, freqB: 800, decay: 0.16 },
    fx: { freq: 240, mod: 19, decay: 0.26 },
    bass: { wave: 'triangle', subMix: 0.65, filterFreq: 520, filterEnv: 950, decay: 0.32 },
  },
  'trip-hop': {
    label: 'Trip-Hop Dust',
    kick: { startFreq: 115, endFreq: 36, decay: 0.44, click: 0.25, punch: 0.35 },
    snare: { toneFreq: 155, noiseCutoff: 1900, decay: 0.27, snap: 0.72 },
    rim: { freq: 410, decay: 0.07 },
    clap: { filterFreq: 1100, decay: 0.28 },
    ch: { cutoff: 5400, decay: 0.065 },
    oh: { cutoff: 4800, decay: 0.42 },
    crash: { cutoff: 3900, decay: 1.15 },
    ltom: { startFreq: 96, endFreq: 52, decay: 0.32 },
    mtom: { startFreq: 142, endFreq: 78, decay: 0.27 },
    htom: { startFreq: 196, endFreq: 112, decay: 0.22 },
    perc1: { startFreq: 260, endFreq: 175, decay: 0.18 },
    perc2: { freqA: 460, freqB: 690, decay: 0.19 },
    fx: { freq: 185, mod: 12, decay: 0.38 },
    bass: { wave: 'sawtooth', subMix: 0.72, filterFreq: 360, filterEnv: 760, decay: 0.42 },
  },
  'acid-jungle': {
    label: 'Acid Jungle',
    kick: { startFreq: 170, endFreq: 50, decay: 0.24, click: 0.6, punch: 0.22 },
    snare: { toneFreq: 245, noiseCutoff: 4100, decay: 0.17, snap: 0.95 },
    rim: { freq: 690, decay: 0.045 },
    clap: { filterFreq: 1850, decay: 0.18 },
    ch: { cutoff: 9400, decay: 0.045 },
    oh: { cutoff: 8400, decay: 0.28 },
    crash: { cutoff: 7200, decay: 0.85 },
    ltom: { startFreq: 135, endFreq: 76, decay: 0.2 },
    mtom: { startFreq: 195, endFreq: 118, decay: 0.17 },
    htom: { startFreq: 275, endFreq: 165, decay: 0.15 },
    perc1: { startFreq: 380, endFreq: 260, decay: 0.11 },
    perc2: { freqA: 620, freqB: 930, decay: 0.13 },
    fx: { freq: 340, mod: 36, decay: 0.24 },
    bass: { wave: 'sawtooth', subMix: 0.42, filterFreq: 420, filterEnv: 2400, decay: 0.26 },
  },
  'electro-crisp': {
    label: 'Electro Crisp',
    kick: { startFreq: 160, endFreq: 39, decay: 0.48, click: 0.55, punch: 0.4 },
    snare: { toneFreq: 210, noiseCutoff: 4600, decay: 0.19, snap: 0.9 },
    rim: { freq: 760, decay: 0.038 },
    clap: { filterFreq: 1950, decay: 0.21 },
    ch: { cutoff: 10500, decay: 0.038 },
    oh: { cutoff: 9200, decay: 0.38 },
    crash: { cutoff: 8200, decay: 0.9 },
    ltom: { startFreq: 126, endFreq: 62, decay: 0.25 },
    mtom: { startFreq: 185, endFreq: 95, decay: 0.21 },
    htom: { startFreq: 260, endFreq: 140, decay: 0.18 },
    perc1: { startFreq: 420, endFreq: 210, decay: 0.12 },
    perc2: { freqA: 560, freqB: 845, decay: 0.2 },
    fx: { freq: 520, mod: 58, decay: 0.22 },
    bass: { wave: 'square', subMix: 0.5, filterFreq: 480, filterEnv: 1900, decay: 0.25 },
  },
};

function makeEmptyPatterns() {
  const patterns = {};
  for (const pad of WD98_PADS) {
    patterns[pad.id] = Array.from({ length: 32 }, () => ({
      active: false,
      vel: 0.85,
      mod: 'normal',
    }));
  }
  patterns.bass = Array.from({ length: 32 }, () => ({
    active: false,
    note: 36, // C2
    vel: 0.85,
    accent: false,
  }));
  return patterns;
}

function buildPatternFromMap(spec) {
  const patterns = makeEmptyPatterns();
  for (const [trackId, hits] of Object.entries(spec)) {
    const arr = patterns[trackId];
    if (!arr) continue;
    for (const hit of hits) {
      if (hit.i < 0 || hit.i >= 32) continue;
      if (trackId === 'bass') {
        arr[hit.i] = {
          active: true,
          note: hit.n ?? 36,
          vel: hit.v ?? 0.88,
          accent: Boolean(hit.a),
        };
      } else {
        arr[hit.i] = {
          active: true,
          vel: hit.v ?? 0.88,
          mod: hit.m ?? 'normal',
        };
      }
    }
  }
  return patterns;
}

const GROOVE_PRESETS = {
  'boom-bap-94': {
    label: 'Golden Era 94',
    kit: 'boom-bap',
    length: 32,
    patterns: () =>
      buildPatternFromMap({
        kick: [
          { i: 0, v: 1.0 },
          { i: 7, v: 0.72 },
          { i: 10, v: 0.96 },
          { i: 16, v: 1.0 },
          { i: 22, v: 0.65 },
          { i: 26, v: 0.95 },
          { i: 29, v: 0.78 },
        ],
        snare: [
          { i: 4, v: 0.95 },
          { i: 12, v: 0.98 },
          { i: 15, v: 0.45, m: 'flam' },
          { i: 20, v: 0.96 },
          { i: 28, v: 1.0, m: 'flam' },
          { i: 31, v: 0.55, m: 'roll2' },
        ],
        rim: [
          { i: 9, v: 0.45 },
          { i: 25, v: 0.52 },
        ],
        ch: [
          { i: 0, v: 0.75 },
          { i: 2, v: 0.55 },
          { i: 4, v: 0.8 },
          { i: 6, v: 0.58 },
          { i: 8, v: 0.78 },
          { i: 10, v: 0.55 },
          { i: 12, v: 0.82 },
          { i: 16, v: 0.76 },
          { i: 18, v: 0.55 },
          { i: 20, v: 0.8 },
          { i: 22, v: 0.6 },
          { i: 24, v: 0.78 },
          { i: 26, v: 0.58 },
          { i: 28, v: 0.82 },
          { i: 30, v: 0.66, m: 'roll2' },
        ],
        oh: [
          { i: 14, v: 0.62 },
          { i: 30, v: 0.55 },
        ],
        perc1: [
          { i: 6, v: 0.5 },
          { i: 23, v: 0.58 },
        ],
        bass: [
          { i: 0, n: 36, v: 0.95, a: true },
          { i: 6, n: 39, v: 0.78 },
          { i: 10, n: 41, v: 0.9 },
          { i: 14, n: 43, v: 0.82 },
          { i: 16, n: 36, v: 0.95, a: true },
          { i: 22, n: 39, v: 0.78 },
          { i: 26, n: 34, v: 0.88 },
          { i: 29, n: 36, v: 0.85 },
        ],
      }),
  },
  'trip-hop-dust': {
    label: 'Bristol Dust',
    kit: 'trip-hop',
    length: 32,
    patterns: () =>
      buildPatternFromMap({
        kick: [
          { i: 0, v: 1.0 },
          { i: 3, v: 0.65 },
          { i: 10, v: 0.92 },
          { i: 16, v: 1.0 },
          { i: 26, v: 0.92 },
          { i: 27, v: 0.55 },
        ],
        snare: [
          { i: 8, v: 0.96, m: 'flam' },
          { i: 24, v: 0.98 },
          { i: 30, v: 0.45, m: 'roll3' },
        ],
        rim: [
          { i: 4, v: 0.6 },
          { i: 14, v: 0.55 },
          { i: 20, v: 0.62 },
        ],
        ch: [
          { i: 0, v: 0.6 },
          { i: 4, v: 0.5 },
          { i: 6, v: 0.42 },
          { i: 8, v: 0.65 },
          { i: 12, v: 0.52 },
          { i: 16, v: 0.62 },
          { i: 20, v: 0.5 },
          { i: 24, v: 0.66 },
          { i: 28, v: 0.55 },
        ],
        oh: [{ i: 12, v: 0.5 }],
        fx: [{ i: 15, v: 0.55 }],
        bass: [
          { i: 0, n: 33, v: 0.95, a: true },
          { i: 10, n: 36, v: 0.85 },
          { i: 16, n: 33, v: 0.95 },
          { i: 24, n: 31, v: 0.82 },
          { i: 28, n: 36, v: 0.88, a: true },
        ],
      }),
  },
  'jungle-break': {
    label: 'Amen Roller',
    kit: 'acid-jungle',
    length: 32,
    patterns: () =>
      buildPatternFromMap({
        kick: [
          { i: 0, v: 1.0 },
          { i: 2, v: 0.85 },
          { i: 10, v: 0.95 },
          { i: 11, v: 0.72 },
          { i: 16, v: 1.0 },
          { i: 18, v: 0.85 },
          { i: 26, v: 0.96 },
        ],
        snare: [
          { i: 4, v: 0.98 },
          { i: 7, v: 0.56 },
          { i: 9, v: 0.58 },
          { i: 12, v: 1.0 },
          { i: 15, v: 0.62 },
          { i: 20, v: 0.98 },
          { i: 23, v: 0.6 },
          { i: 28, v: 0.96, m: 'roll2' },
          { i: 30, v: 0.85, m: 'roll4' },
        ],
        ch: Array.from({ length: 16 }, (_, k) => ({ i: k * 2, v: k % 2 === 0 ? 0.76 : 0.58 })),
        oh: [
          { i: 6, v: 0.52 },
          { i: 22, v: 0.55 },
        ],
        crash: [{ i: 0, v: 0.65 }],
        bass: [
          { i: 0, n: 36, v: 1.0, a: true },
          { i: 6, n: 43, v: 0.82 },
          { i: 10, n: 39, v: 0.9 },
          { i: 16, n: 36, v: 1.0, a: true },
          { i: 22, n: 41, v: 0.85 },
          { i: 26, n: 39, v: 0.92 },
          { i: 30, n: 34, v: 0.86 },
        ],
      }),
  },
  'electro-funk': {
    label: '808 Electro',
    kit: 'electro-crisp',
    length: 16,
    patterns: () =>
      buildPatternFromMap({
        kick: [
          { i: 0, v: 1.0 },
          { i: 6, v: 0.92 },
          { i: 10, v: 0.96 },
          { i: 14, v: 0.75 },
        ],
        snare: [
          { i: 4, v: 0.95 },
          { i: 12, v: 0.98 },
        ],
        clap: [
          { i: 4, v: 0.85 },
          { i: 12, v: 0.9, m: 'flam' },
          { i: 15, v: 0.65, m: 'roll2' },
        ],
        ch: [
          { i: 0, v: 0.7 },
          { i: 2, v: 0.65 },
          { i: 3, v: 0.48 },
          { i: 4, v: 0.75 },
          { i: 6, v: 0.65 },
          { i: 8, v: 0.72 },
          { i: 10, v: 0.64 },
          { i: 12, v: 0.76 },
          { i: 14, v: 0.65 },
        ],
        oh: [{ i: 8, v: 0.6 }],
        perc2: [
          { i: 2, v: 0.72 },
          { i: 7, v: 0.68 },
          { i: 11, v: 0.74 },
          { i: 14, v: 0.62 },
        ],
        bass: [
          { i: 0, n: 36, v: 0.96, a: true },
          { i: 3, n: 48, v: 0.78 },
          { i: 6, n: 36, v: 0.92 },
          { i: 8, n: 39, v: 0.88 },
          { i: 10, n: 41, v: 0.92, a: true },
          { i: 13, n: 43, v: 0.84 },
          { i: 15, n: 34, v: 0.82 },
        ],
      }),
  },
};

const MOD_CYCLE = ['normal', 'flam', 'roll2', 'roll3', 'roll4'];
const MOD_LABELS = { normal: '', flam: 'F', roll2: '2x', roll3: '3x', roll4: '4x' };

function makeDriveCrushCurve(amount) {
  const n = 1024;
  const curve = new Float32Array(n);
  const a = clamp(amount, 0, 1);
  if (a <= 0.01) {
    for (let i = 0; i < n; i++) curve[i] = (i * 2) / (n - 1) - 1;
    return curve;
  }
  const drive = 1 + a * 10;
  const norm = Math.tanh(drive);
  // Combine warm saturation with gentle stair-step bitcrush quantization
  const levels = Math.max(5, Math.round(48 - a * 40));
  const crushMix = a * 0.55;

  for (let i = 0; i < n; i++) {
    const x = (i * 2) / (n - 1) - 1;
    const sat = Math.tanh(x * drive) / norm;
    const crushed = Math.round(sat * levels) / levels;
    curve[i] = sat * (1 - crushMix) + crushed * crushMix;
  }
  return curve;
}

function truncateFileName(name, max = 11) {
  if (!name) return '';
  const clean = name.replace(/\.[^.]+$/, '');
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

export const wd98Instrument = {
  meta: {
    type: 'wd98',
    displayName: 'WD98',
    defaultHeight: 410,
    shortPrefix: 'wd98',
    accentColor: 'var(--amber)',
  },

  create() {
    let ctx = null;
    let context = null;
    let container = null;

    // Audio bus nodes
    let unitBus = null;
    let unitDrive = null;
    let unitFilter = null;
    let noiseBuffer = null;
    let openHatGainRef = null;
    let lastBassVoice = null;

    // State
    const defaultPreset = GROOVE_PRESETS['boom-bap-94'];
    let state = {
      kit: defaultPreset.kit,
      patternLength: defaultPreset.length,
      syncToBar: true, // When true, wraps pattern to master time signature bar length (e.g. 12 steps in 3/4 or 6/8)
      activeBank: 'A', // 'A' (0-15) or 'B' (16-31)
      selectedTrack: 'kick',
      stepModBrush: 'normal',
      bassNoteBrush: 36,
      knobs: {
        cutoff: 14500,
        resonance: 1.4,
        decay: 1.0,
        drive: 0.16,
      },
      padSettings: Object.fromEntries(
        WD98_PADS.map((p) => [p.id, { trimStart: 0, pitch: 0, decay: 0.55 }])
      ),
      patterns: defaultPreset.patterns(),
    };

    /** @type {Map<string, { name: string, audioBuffer: AudioBuffer }>} */
    const customSamples = new Map();

    // UI references
    let lcdPrimaryEl = null;
    let lcdSecondaryEl = null;
    let kitSelectEl = null;
    let presetSelectEl = null;
    let bankABtn = null;
    let bankBBtn = null;
    let lenToggleBtn = null;
    let syncBarBtn = null;
    let stepButtons = [];
    let padButtons = new Map();
    let bassTrackBtn = null;
    let modButtons = new Map();
    let sampleInfoEl = null;
    let sampleRevertBtn = null;
    let sampleLoadInput = null;
    let bassNoteStripEl = null;
    let bassNoteDisplayEl = null;
    let masterKnobs = {};
    let padKnobs = {};
    let allKnobs = [];
    let keydownHandler = null;
    let currentPlayheadStep = -1;

    function createNoiseBuffer(audioCtx) {
      const len = audioCtx.sampleRate * 2;
      const buf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      return buf;
    }

    function applyMasterKnobsToAudio() {
      if (!ctx || !unitFilter || !unitDrive) return;
      const now = ctx.currentTime;
      unitFilter.frequency.setTargetAtTime(clamp(state.knobs.cutoff, 120, 18000), now, 0.015);
      unitFilter.Q.setTargetAtTime(clamp(state.knobs.resonance, 0.5, 18), now, 0.015);
      unitDrive.curve = makeDriveCrushCurve(state.knobs.drive);
    }

    function updateLCD(primary, secondary) {
      if (lcdPrimaryEl && primary !== undefined) lcdPrimaryEl.textContent = primary;
      if (lcdSecondaryEl && secondary !== undefined) lcdSecondaryEl.textContent = secondary;
    }

    function refreshDefaultLCD() {
      const kitLabel = KIT_PRESETS[state.kit]?.label || state.kit;
      if (state.selectedTrack === 'bass') {
        updateLCD(
          `KIT: ${kitLabel.toUpperCase()}`,
          `TRK: BASS SYNTH   NOTE:${midiToNoteName(state.bassNoteBrush)}   LEN:${state.patternLength}`
        );
      } else {
        const pad = WD98_PADS.find((p) => p.id === state.selectedTrack);
        const sample = customSamples.get(state.selectedTrack);
        const voiceTag = sample ? `SMP:${truncateFileName(sample.name, 14)}` : `SYNTH:${pad?.name || ''}`;
        updateLCD(
          `KIT: ${kitLabel.toUpperCase()}`,
          `PAD:${pad?.short || '--'} ${voiceTag.toUpperCase()}  LEN:${state.patternLength}`
        );
      }
    }

    // === Audio Voice Synthesis & Sample Playback ===

    function triggerCustomSample(padId, time, vel) {
      const sample = customSamples.get(padId);
      if (!sample || !ctx) return false;

      const pSet = state.padSettings[padId] || { trimStart: 0, pitch: 0, decay: 0.55 };
      const buf = sample.audioBuffer;
      const offset = clamp(pSet.trimStart, 0, 0.85) * buf.duration;
      const rate = Math.pow(2, clamp(pSet.pitch, -12, 12) / 12);
      const decayTime = clamp(pSet.decay, 0.05, 1.8) * clamp(state.knobs.decay, 0.3, 1.8);
      const remaining = Math.max(0.03, (buf.duration - offset) / rate);
      const dur = Math.min(remaining, decayTime);

      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.setValueAtTime(rate, time);

      const gain = ctx.createGain();
      const peak = clamp(vel, 0.08, 1.0) * 0.95;
      gain.gain.setValueAtTime(peak, time);
      gain.gain.setValueAtTime(peak, time + Math.max(0.01, dur * 0.65));
      gain.gain.exponentialRampToValueAtTime(0.0008, time + dur + 0.015);

      src.connect(gain);
      gain.connect(unitBus);

      if (padId === 'oh') {
        if (openHatGainRef) {
          try {
            openHatGainRef.gain.cancelScheduledValues(time);
            openHatGainRef.gain.setTargetAtTime(0.0001, time, 0.008);
          } catch {
            // ignore
          }
        }
        openHatGainRef = gain;
      }

      src.start(time, offset, dur + 0.03);
      return true;
    }

    function triggerDrumVoice(padId, time, velocity = 0.85) {
      if (!ctx || !unitBus) return;
      const vel = clamp(velocity, 0.1, 1.0);
      const kit = KIT_PRESETS[state.kit] || KIT_PRESETS['boom-bap'];
      const pSet = state.padSettings[padId] || { trimStart: 0, pitch: 0, decay: 0.55 };
      const pitchMult = Math.pow(2, clamp(pSet.pitch, -12, 12) / 12);
      const decayMult = clamp(state.knobs.decay, 0.3, 1.8) * (0.45 + clamp(pSet.decay, 0.05, 1.5));

      // Choke open hat when closed hat triggers
      if (padId === 'ch' && openHatGainRef) {
        try {
          openHatGainRef.gain.cancelScheduledValues(time);
          openHatGainRef.gain.setValueAtTime(Math.max(0.001, openHatGainRef.gain.value), time);
          openHatGainRef.gain.exponentialRampToValueAtTime(0.0005, time + 0.018);
        } catch {
          // ignore
        }
      }

      // If a custom sample is assigned to this pad, play it instead of synth
      if (customSamples.has(padId)) {
        triggerCustomSample(padId, time, vel);
        return;
      }

      if (padId === 'kick') {
        const k = kit.kick;
        const dur = k.decay * decayMult;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(k.startFreq * pitchMult, time);
        osc.frequency.exponentialRampToValueAtTime(Math.max(24, k.endFreq * pitchMult), time + 0.055);
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, k.endFreq * 0.78 * pitchMult), time + dur);

        gain.gain.setValueAtTime(0.001, time);
        gain.gain.linearRampToValueAtTime(vel * 1.05, time + 0.004);
        gain.gain.exponentialRampToValueAtTime(0.0008, time + dur);

        osc.connect(gain);
        gain.connect(unitBus);
        osc.start(time);
        osc.stop(time + dur + 0.02);

        // Beater click transient
        if (k.click > 0) {
          const clickOsc = ctx.createOscillator();
          const clickGain = ctx.createGain();
          clickOsc.type = 'triangle';
          clickOsc.frequency.setValueAtTime(1100 * pitchMult, time);
          clickOsc.frequency.exponentialRampToValueAtTime(120, time + 0.018);
          clickGain.gain.setValueAtTime(vel * k.click * 0.42, time);
          clickGain.gain.exponentialRampToValueAtTime(0.0008, time + 0.02);
          clickOsc.connect(clickGain);
          clickGain.connect(unitBus);
          clickOsc.start(time);
          clickOsc.stop(time + 0.025);
        }
        return;
      }

      if (padId === 'snare') {
        const s = kit.snare;
        const dur = s.decay * decayMult;

        // Snare wires (filtered noise)
        const noise = ctx.createBufferSource();
        noise.buffer = noiseBuffer;
        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.setValueAtTime(950, time);
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(s.noiseCutoff * Math.sqrt(pitchMult), time);

        const nGain = ctx.createGain();
        nGain.gain.setValueAtTime(vel * s.snap * 0.68, time);
        nGain.gain.exponentialRampToValueAtTime(0.0008, time + dur);

        noise.connect(hp);
        hp.connect(lp);
        lp.connect(nGain);
        nGain.connect(unitBus);
        noise.start(time, Math.random() * 1.0, dur + 0.02);

        // Snare drum shell body
        const body = ctx.createOscillator();
        const bGain = ctx.createGain();
        body.type = 'triangle';
        body.frequency.setValueAtTime(s.toneFreq * 1.45 * pitchMult, time);
        body.frequency.exponentialRampToValueAtTime(s.toneFreq * 0.85 * pitchMult, time + 0.06);
        bGain.gain.setValueAtTime(vel * 0.62, time);
        bGain.gain.exponentialRampToValueAtTime(0.0008, time + Math.min(0.16, dur * 0.75));
        body.connect(bGain);
        bGain.connect(unitBus);
        body.start(time);
        body.stop(time + dur + 0.02);
        return;
      }

      if (padId === 'rim') {
        const r = kit.rim;
        const dur = r.decay * decayMult;
        const osc = ctx.createOscillator();
        const bp = ctx.createBiquadFilter();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(r.freq * pitchMult, time);
        osc.frequency.exponentialRampToValueAtTime(r.freq * 0.62 * pitchMult, time + dur);
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(1600 * pitchMult, time);
        bp.Q.value = 3.2;
        gain.gain.setValueAtTime(vel * 0.75, time);
        gain.gain.exponentialRampToValueAtTime(0.0008, time + dur);
        osc.connect(bp);
        bp.connect(gain);
        gain.connect(unitBus);
        osc.start(time);
        osc.stop(time + dur + 0.015);
        return;
      }

      if (padId === 'clap') {
        const c = kit.clap;
        const dur = c.decay * decayMult;
        // Multi-burst envelope for authentic analog handclap
        const offsets = [0, 0.011, 0.022, 0.032];
        for (let idx = 0; idx < offsets.length; idx++) {
          const t0 = time + offsets[idx];
          const isTail = idx === offsets.length - 1;
          const segDur = isTail ? dur : 0.015;
          const noise = ctx.createBufferSource();
          noise.buffer = noiseBuffer;
          const bp = ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.setValueAtTime(c.filterFreq * Math.sqrt(pitchMult), t0);
          bp.Q.value = 1.6;
          const g = ctx.createGain();
          g.gain.setValueAtTime(vel * (isTail ? 0.62 : 0.48), t0);
          g.gain.exponentialRampToValueAtTime(0.0008, t0 + segDur);
          noise.connect(bp);
          bp.connect(g);
          g.connect(unitBus);
          noise.start(t0, Math.random() * 1.2, segDur + 0.02);
        }
        return;
      }

      if (padId === 'ch' || padId === 'oh' || padId === 'crash') {
        const h = kit[padId];
        const dur = h.decay * decayMult;
        const noise = ctx.createBufferSource();
        noise.buffer = noiseBuffer;

        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.setValueAtTime(h.cutoff * Math.sqrt(pitchMult), time);

        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(Math.min(14000, h.cutoff * 1.25 * Math.sqrt(pitchMult)), time);
        bp.Q.value = padId === 'crash' ? 0.8 : 1.3;

        const gain = ctx.createGain();
        gain.gain.setValueAtTime(vel * (padId === 'crash' ? 0.5 : 0.45), time);
        gain.gain.exponentialRampToValueAtTime(0.0008, time + dur);

        noise.connect(hp);
        hp.connect(bp);
        bp.connect(gain);
        gain.connect(unitBus);

        if (padId === 'oh') {
          openHatGainRef = gain;
        }
        noise.start(time, Math.random() * 1.0, dur + 0.03);
        return;
      }

      if (padId === 'ltom' || padId === 'mtom' || padId === 'htom' || padId === 'perc1') {
        const t = kit[padId];
        const dur = t.decay * decayMult;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = padId === 'perc1' ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(t.startFreq * pitchMult, time);
        osc.frequency.exponentialRampToValueAtTime(Math.max(35, t.endFreq * pitchMult), time + dur * 0.65);
        gain.gain.setValueAtTime(vel * 0.78, time);
        gain.gain.exponentialRampToValueAtTime(0.0008, time + dur);
        osc.connect(gain);
        gain.connect(unitBus);
        osc.start(time);
        osc.stop(time + dur + 0.02);
        return;
      }

      if (padId === 'perc2') {
        // Metallic dual-square cowbell
        const p = kit.perc2;
        const dur = p.decay * decayMult;
        const o1 = ctx.createOscillator();
        const o2 = ctx.createOscillator();
        o1.type = 'square';
        o2.type = 'square';
        o1.frequency.setValueAtTime(p.freqA * pitchMult, time);
        o2.frequency.setValueAtTime(p.freqB * pitchMult, time);
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(p.freqB * 1.15 * pitchMult, time);
        bp.Q.value = 3.0;
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(vel * 0.42, time);
        gain.gain.exponentialRampToValueAtTime(0.0008, time + dur);
        o1.connect(bp);
        o2.connect(bp);
        bp.connect(gain);
        gain.connect(unitBus);
        o1.start(time);
        o2.start(time);
        o1.stop(time + dur + 0.02);
        o2.stop(time + dur + 0.02);
        return;
      }

      if (padId === 'fx') {
        const fx = kit.fx;
        const dur = fx.decay * decayMult;
        const carrier = ctx.createOscillator();
        const mod = ctx.createOscillator();
        const modGain = ctx.createGain();
        const gain = ctx.createGain();
        carrier.type = 'sawtooth';
        mod.type = 'sine';
        carrier.frequency.setValueAtTime(fx.freq * pitchMult, time);
        carrier.frequency.exponentialRampToValueAtTime(fx.freq * 0.42 * pitchMult, time + dur);
        mod.frequency.setValueAtTime(fx.mod * pitchMult, time);
        modGain.gain.setValueAtTime(160, time);
        gain.gain.setValueAtTime(vel * 0.36, time);
        gain.gain.exponentialRampToValueAtTime(0.0008, time + dur);
        mod.connect(modGain);
        modGain.connect(carrier.frequency);
        carrier.connect(gain);
        gain.connect(unitBus);
        carrier.start(time);
        mod.start(time);
        carrier.stop(time + dur + 0.02);
        mod.stop(time + dur + 0.02);
      }
    }

    function triggerBassVoice(note, time, velocity = 0.85, accent = false, stepDuration = 0.16) {
      if (!ctx || !unitBus) return;

      // Monophonic voice choke
      if (lastBassVoice) {
        try {
          lastBassVoice.gain.cancelScheduledValues(time);
          lastBassVoice.gain.setTargetAtTime(0.0001, time, 0.008);
          lastBassVoice.stopAt(time + 0.03);
        } catch {
          // ignore
        }
      }

      const kitBass = (KIT_PRESETS[state.kit] || KIT_PRESETS['boom-bap']).bass;
      const freq = midiToFreq(note);
      const decayMult = clamp(state.knobs.decay, 0.3, 1.8);
      const dur = Math.max(stepDuration * 1.15, kitBass.decay * decayMult);

      const mainOsc = ctx.createOscillator();
      mainOsc.type = kitBass.wave;
      mainOsc.frequency.setValueAtTime(freq, time);

      const subOsc = ctx.createOscillator();
      subOsc.type = 'sine';
      subOsc.frequency.setValueAtTime(freq * 0.5, time);

      const subGain = ctx.createGain();
      subGain.gain.value = kitBass.subMix;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      const baseCut = kitBass.filterFreq;
      const envPeak = baseCut + kitBass.filterEnv * (accent ? 1.45 : 0.85);
      filter.Q.setValueAtTime(accent ? 7.5 : 3.2, time);
      filter.frequency.setValueAtTime(clamp(envPeak, 80, 12000), time);
      filter.frequency.exponentialRampToValueAtTime(clamp(baseCut, 60, 4000), time + dur * 0.72);

      const amp = ctx.createGain();
      const peakGain = clamp(velocity, 0.15, 1.0) * (accent ? 0.62 : 0.48);
      amp.gain.setValueAtTime(0.001, time);
      amp.gain.linearRampToValueAtTime(peakGain, time + 0.006);
      amp.gain.exponentialRampToValueAtTime(0.0008, time + dur);

      mainOsc.connect(filter);
      subOsc.connect(subGain);
      subGain.connect(filter);
      filter.connect(amp);
      amp.connect(unitBus);

      mainOsc.start(time);
      subOsc.start(time);
      mainOsc.stop(time + dur + 0.03);
      subOsc.stop(time + dur + 0.03);

      lastBassVoice = {
        gain: amp.gain,
        stopAt(t) {
          try {
            mainOsc.stop(t);
            subOsc.stop(t);
          } catch {
            // ignore
          }
        },
      };
    }

    function flashPad(padId) {
      const btn = padButtons.get(padId);
      if (!btn) return;
      btn.classList.add('is-triggered');
      window.setTimeout(() => btn.classList.remove('is-triggered'), 110);
    }

    // === Sample Loading & Hydration ===
    const MAX_SAMPLE_BYTES = 15 * 1024 * 1024; // 15 MB per pad sample cap

    async function loadFileIntoPad(padId, file) {
      if (!file || !ctx || !context) return;
      if (typeof file.size === 'number' && file.size > MAX_SAMPLE_BYTES) {
        updateLCD('SAMPLE TOO LARGE', 'Max 15 MB per pad');
        return;
      }
      try {
        const rawBuffer = await file.arrayBuffer();
        const audioBuffer = await ctx.decodeAudioData(rawBuffer.slice(0));
        customSamples.set(padId, { name: file.name, audioBuffer });
        await context.sampleStore.saveSample(context.id, padId, {
          name: file.name,
          type: file.type,
          buffer: rawBuffer,
        });
        selectTrack(padId);
        renderPads();
        renderSelectedInspector();
        updateLCD(`SAMPLE LOADED -> ${padId.toUpperCase()}`, `${truncateFileName(file.name, 26)}`);
        triggerDrumVoice(padId, ctx.currentTime + 0.01, 0.9);
        flashPad(padId);
        context.onStateChange();
      } catch (err) {
        console.error('[WD98] Failed to decode dropped sample:', err);
        updateLCD('SAMPLE DECODE ERROR', file.name || 'Unsupported audio format');
      }
    }

    async function clearPadSample(padId) {
      customSamples.delete(padId);
      if (context) {
        await context.sampleStore.deleteSample(context.id, padId);
        context.onStateChange();
      }
      renderPads();
      renderSelectedInspector();
      refreshDefaultLCD();
    }

    async function hydratePersistedSamples() {
      if (!context || !ctx) return;
      try {
        const list = await context.sampleStore.listForInstance(context.id);
        for (const item of list) {
          if (!WD98_PADS.some((p) => p.id === item.slotId)) continue;
          try {
            const audioBuffer = await ctx.decodeAudioData(item.buffer.slice(0));
            customSamples.set(item.slotId, { name: item.name, audioBuffer });
          } catch (err) {
            console.warn(`[WD98] Could not decode cached sample for ${item.slotId}:`, err);
          }
        }
        renderPads();
        renderSelectedInspector();
        refreshDefaultLCD();
      } catch (err) {
        console.warn('[WD98] Sample hydration failed:', err);
      }
    }

    // === UI Rendering ===

    function selectTrack(trackId) {
      if (!ALL_TRACK_IDS.includes(trackId)) return;
      state.selectedTrack = trackId;
      renderPads();
      renderSequencerSteps();
      renderSelectedInspector();
      refreshDefaultLCD();
    }

    function renderPads() {
      for (const pad of WD98_PADS) {
        const btn = padButtons.get(pad.id);
        if (!btn) continue;
        const selected = state.selectedTrack === pad.id;
        const sample = customSamples.get(pad.id);
        const hasSteps = state.patterns[pad.id].some((s) => s.active);

        btn.classList.toggle('is-selected', selected);
        btn.classList.toggle('has-sample', Boolean(sample));
        btn.classList.toggle('has-steps', hasSteps);

        const subEl = btn.querySelector('.wd98-pad__sub');
        if (subEl) {
          subEl.textContent = sample ? truncateFileName(sample.name, 9) : pad.name;
        }
      }
      if (bassTrackBtn) {
        const hasBass = state.patterns.bass.some((s) => s.active);
        bassTrackBtn.classList.toggle('is-selected', state.selectedTrack === 'bass');
        bassTrackBtn.classList.toggle('has-steps', hasBass);
      }
    }

    function renderSelectedInspector() {
      const isBass = state.selectedTrack === 'bass';
      if (bassNoteStripEl) {
        bassNoteStripEl.hidden = !isBass;
      }
      if (bassNoteDisplayEl) {
        bassNoteDisplayEl.textContent = midiToNoteName(state.bassNoteBrush);
      }

      if (isBass) {
        if (sampleInfoEl) sampleInfoEl.textContent = 'MONO BASS SYNTH — SELECT NOTE & CLICK STEPS';
        if (sampleRevertBtn) sampleRevertBtn.disabled = true;
        return;
      }

      const pad = WD98_PADS.find((p) => p.id === state.selectedTrack);
      const sample = customSamples.get(state.selectedTrack);
      const pSet = state.padSettings[state.selectedTrack] || { trimStart: 0, pitch: 0, decay: 0.55 };

      if (sampleInfoEl) {
        sampleInfoEl.textContent = sample
          ? `${pad.short}: ${sample.name} (LOCAL SAMPLE)`
          : `${pad.short} ${pad.name.toUpperCase()} — SYNTH VOICE (DROP AUDIO ON PAD)`;
      }
      if (sampleRevertBtn) {
        sampleRevertBtn.disabled = !sample;
      }
      if (padKnobs.trim) padKnobs.trim.setValue(pSet.trimStart, true);
      if (padKnobs.pitch) padKnobs.pitch.setValue(pSet.pitch, true);
      if (padKnobs.decay) padKnobs.decay.setValue(pSet.decay, true);
    }

    function getEffectiveLength() {
      const stepsPerBar = context?.getTransport?.()?.stepsPerBar || 16;
      if (!state.syncToBar) return state.patternLength;
      if (state.patternLength === 32) {
        return Math.min(32, stepsPerBar * 2 <= 32 ? stepsPerBar * 2 : stepsPerBar);
      }
      return Math.min(32, stepsPerBar);
    }

    function renderSequencerSteps() {
      const offset = state.activeBank === 'B' ? 16 : 0;
      const trackArr = state.patterns[state.selectedTrack];
      const isBass = state.selectedTrack === 'bass';
      const effLen = getEffectiveLength();

      for (let i = 0; i < 16; i++) {
        const stepIdx = offset + i;
        const btn = stepButtons[i];
        if (!btn || !trackArr) continue;
        const stepData = trackArr[stepIdx];
        const isPlayhead = currentPlayheadStep === stepIdx;
        const outOfMeter = stepIdx >= effLen;

        btn.classList.toggle('is-active', Boolean(stepData?.active));
        btn.classList.toggle('is-playhead', isPlayhead);
        btn.classList.toggle('is-out-of-meter', outOfMeter);
        btn.classList.toggle('is-accent', Boolean(stepData?.active && (stepData.accent || stepData.mod !== 'normal')));

        const labelEl = btn.querySelector('.wd98-step__badge');
        if (labelEl) {
          if (!stepData?.active) {
            labelEl.textContent = '';
          } else if (isBass) {
            labelEl.textContent = midiToNoteName(stepData.note ?? 36);
          } else {
            labelEl.textContent = MOD_LABELS[stepData.mod || 'normal'] || '';
          }
        }
      }

      if (bankABtn) bankABtn.classList.toggle('is-active', state.activeBank === 'A');
      if (bankBBtn) {
        bankBBtn.classList.toggle('is-active', state.activeBank === 'B');
        bankBBtn.disabled = effLen <= 16;
      }
      if (lenToggleBtn) {
        lenToggleBtn.textContent = `LEN: ${effLen}`;
      }
      if (syncBarBtn) {
        syncBarBtn.classList.toggle('is-active', Boolean(state.syncToBar));
        syncBarBtn.textContent = state.syncToBar ? 'METER: SYNC' : 'METER: FREE';
      }
      for (const [modName, btn] of modButtons.entries()) {
        btn.classList.toggle('is-active', state.stepModBrush === modName);
      }
    }

    function renderAll() {
      if (kitSelectEl) kitSelectEl.value = state.kit;
      if (masterKnobs.cutoff) masterKnobs.cutoff.setValue(state.knobs.cutoff, true);
      if (masterKnobs.resonance) masterKnobs.resonance.setValue(state.knobs.resonance, true);
      if (masterKnobs.decay) masterKnobs.decay.setValue(state.knobs.decay, true);
      if (masterKnobs.drive) masterKnobs.drive.setValue(state.knobs.drive, true);
      renderPads();
      renderSequencerSteps();
      renderSelectedInspector();
      refreshDefaultLCD();
    }

    // === Instrument Contract Methods ===

    return {
      meta: wd98Instrument.meta,

      mount(containerEl, instContext) {
        container = containerEl;
        context = instContext;
        ctx = instContext.audioCtx;

        // Build WD98 internal audio bus
        noiseBuffer = createNoiseBuffer(ctx);
        unitBus = ctx.createGain();
        unitBus.gain.value = 1.0;

        unitDrive = ctx.createWaveShaper();
        unitDrive.oversample = '2x';

        unitFilter = ctx.createBiquadFilter();
        unitFilter.type = 'lowpass';

        unitBus.connect(unitDrive);
        unitDrive.connect(unitFilter);
        unitFilter.connect(instContext.outputNode);
        applyMasterKnobsToAudio();

        // === Build Hardware Faceplate DOM ===
        const panel = document.createElement('div');
        panel.className = 'wd98-panel';

        // Top Row: LCD + Kit/Preset Selectors + 4 Real-Time Knobs
        const topRow = document.createElement('div');
        topRow.className = 'wd98-top-row';

        // Dot-Matrix LCD Readout
        const lcd = document.createElement('div');
        lcd.className = 'hw-lcd wd98-lcd';
        lcdPrimaryEl = document.createElement('div');
        lcdPrimaryEl.className = 'hw-lcd__line hw-lcd__line--main';
        lcdSecondaryEl = document.createElement('div');
        lcdSecondaryEl.className = 'hw-lcd__line hw-lcd__line--sub';
        lcd.append(lcdPrimaryEl, lcdSecondaryEl);

        // Selectors Column (Kit + Pattern Preset + Clear)
        const selectorsCol = document.createElement('div');
        selectorsCol.className = 'wd98-selectors';

        const kitRow = document.createElement('label');
        kitRow.className = 'hw-select-wrap';
        kitRow.innerHTML = '<span>KIT</span>';
        kitSelectEl = document.createElement('select');
        kitSelectEl.className = 'hw-select';
        for (const [kId, kDef] of Object.entries(KIT_PRESETS)) {
          const opt = document.createElement('option');
          opt.value = kId;
          opt.textContent = kDef.label;
          kitSelectEl.appendChild(opt);
        }
        kitSelectEl.value = state.kit;
        kitSelectEl.addEventListener('change', () => {
          state.kit = kitSelectEl.value;
          refreshDefaultLCD();
          context.onStateChange();
        });
        kitRow.appendChild(kitSelectEl);

        const presetRow = document.createElement('label');
        presetRow.className = 'hw-select-wrap';
        presetRow.innerHTML = '<span>GROOVE</span>';
        presetSelectEl = document.createElement('select');
        presetSelectEl.className = 'hw-select';
        for (const [pId, pDef] of Object.entries(GROOVE_PRESETS)) {
          const opt = document.createElement('option');
          opt.value = pId;
          opt.textContent = pDef.label;
          presetSelectEl.appendChild(opt);
        }
        presetSelectEl.addEventListener('change', () => {
          const preset = GROOVE_PRESETS[presetSelectEl.value];
          if (!preset) return;
          state.kit = preset.kit;
          state.patternLength = preset.length;
          if (state.patternLength === 16) state.activeBank = 'A';
          state.patterns = preset.patterns();
          renderAll();
          context.onStateChange();
        });
        presetRow.appendChild(presetSelectEl);

        const clearTrackBtn = document.createElement('button');
        clearTrackBtn.type = 'button';
        clearTrackBtn.className = 'hw-btn hw-btn--xs';
        clearTrackBtn.textContent = 'CLR TRK';
        clearTrackBtn.title = 'Clear steps on selected track';
        clearTrackBtn.addEventListener('click', () => {
          const arr = state.patterns[state.selectedTrack];
          if (arr) {
            arr.forEach((s) => {
              s.active = false;
              if ('mod' in s) s.mod = 'normal';
            });
            renderPads();
            renderSequencerSteps();
            context.onStateChange();
          }
        });

        const clearAllBtn = document.createElement('button');
        clearAllBtn.type = 'button';
        clearAllBtn.className = 'hw-btn hw-btn--xs';
        clearAllBtn.textContent = 'CLR ALL';
        clearAllBtn.title = 'Clear entire pattern';
        clearAllBtn.addEventListener('click', () => {
          state.patterns = makeEmptyPatterns();
          renderPads();
          renderSequencerSteps();
          context.onStateChange();
        });

        const clearRow = document.createElement('div');
        clearRow.className = 'wd98-clear-row';
        clearRow.append(clearTrackBtn, clearAllBtn);

        selectorsCol.append(kitRow, presetRow, clearRow);

        // 4 Real-Time Master Performance Knobs
        const knobsCol = document.createElement('div');
        knobsCol.className = 'wd98-master-knobs';

        masterKnobs.cutoff = createRotaryKnob({
          label: 'CUTOFF',
          min: 180,
          max: 18000,
          value: state.knobs.cutoff,
          defaultValue: 14500,
          step: 40,
          size: 'md',
          accent: 'amber',
          format: (v) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : `${Math.round(v)}Hz`),
          onChange: (v) => {
            state.knobs.cutoff = v;
            applyMasterKnobsToAudio();
            context.onStateChange();
          },
        });

        masterKnobs.resonance = createRotaryKnob({
          label: 'RESO',
          min: 0.5,
          max: 16,
          value: state.knobs.resonance,
          defaultValue: 1.4,
          step: 0.1,
          size: 'md',
          accent: 'amber',
          format: (v) => v.toFixed(1),
          onChange: (v) => {
            state.knobs.resonance = v;
            applyMasterKnobsToAudio();
            context.onStateChange();
          },
        });

        masterKnobs.decay = createRotaryKnob({
          label: 'DECAY',
          min: 0.3,
          max: 1.8,
          value: state.knobs.decay,
          defaultValue: 1.0,
          step: 0.02,
          size: 'md',
          accent: 'amber',
          format: (v) => `${Math.round(v * 100)}%`,
          onChange: (v) => {
            state.knobs.decay = v;
            context.onStateChange();
          },
        });

        masterKnobs.drive = createRotaryKnob({
          label: 'CRUSH',
          min: 0,
          max: 1,
          value: state.knobs.drive,
          defaultValue: 0.16,
          step: 0.01,
          size: 'md',
          accent: 'red',
          format: (v) => `${Math.round(v * 100)}%`,
          onChange: (v) => {
            state.knobs.drive = v;
            applyMasterKnobsToAudio();
            context.onStateChange();
          },
        });

        allKnobs.push(masterKnobs.cutoff, masterKnobs.resonance, masterKnobs.decay, masterKnobs.drive);
        knobsCol.append(masterKnobs.cutoff.el, masterKnobs.resonance.el, masterKnobs.decay.el, masterKnobs.drive.el);

        topRow.append(lcd, selectorsCol, knobsCol);

        // === Middle Section: 13 Velocity-Sensitive Drum Pads + Bass Track Selector ===
        const padsSection = document.createElement('div');
        padsSection.className = 'wd98-pads-grid';

        for (const pad of WD98_PADS) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'wd98-pad';
          btn.dataset.padId = pad.id;
          btn.innerHTML = `
            <span class="wd98-pad__top">
              <span class="wd98-pad__short">${pad.short}</span>
              <span class="wd98-pad__key">${pad.key.toUpperCase()}</span>
            </span>
            <span class="wd98-pad__sub">${pad.name}</span>
            <span class="wd98-pad__leds">
              <span class="wd98-pad__led-step" title="Has active steps"></span>
              <span class="wd98-pad__led-smp" title="Custom sample loaded"></span>
            </span>
          `;

          btn.addEventListener('pointerdown', (e) => {
            if (e.button !== 0) return;
            e.preventDefault();
            const rect = btn.getBoundingClientRect();
            // Velocity sensitive by vertical touch/click position (bottom = hard, top = soft)
            const relY = clamp((e.clientY - rect.top) / rect.height, 0, 1);
            const velocity = clamp(0.35 + relY * 0.65, 0.35, 1.0);
            if (ctx.state === 'suspended') ctx.resume().catch(() => {});
            selectTrack(pad.id);
            triggerDrumVoice(pad.id, ctx.currentTime + 0.005, velocity);
            flashPad(pad.id);
          });

          // Drag-and-drop sample slot handling
          btn.addEventListener('dragover', (e) => {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'copy';
            btn.classList.add('is-dragover');
          });
          btn.addEventListener('dragleave', () => {
            btn.classList.remove('is-dragover');
          });
          btn.addEventListener('drop', (e) => {
            e.preventDefault();
            btn.classList.remove('is-dragover');
            const file = e.dataTransfer?.files?.[0];
            if (file) {
              loadFileIntoPad(pad.id, file);
            }
          });

          padButtons.set(pad.id, btn);
          padsSection.appendChild(btn);
        }

        // 14th slot: Monophonic Bass Track Selector Pad
        bassTrackBtn = document.createElement('button');
        bassTrackBtn.type = 'button';
        bassTrackBtn.className = 'wd98-pad wd98-pad--bass';
        bassTrackBtn.innerHTML = `
          <span class="wd98-pad__top">
            <span class="wd98-pad__short">BASS</span>
            <span class="wd98-pad__key">MONO</span>
          </span>
          <span class="wd98-pad__sub">Bass Track</span>
          <span class="wd98-pad__leds">
            <span class="wd98-pad__led-step"></span>
          </span>
        `;
        bassTrackBtn.addEventListener('pointerdown', (e) => {
          if (e.button !== 0) return;
          e.preventDefault();
          if (ctx.state === 'suspended') ctx.resume().catch(() => {});
          selectTrack('bass');
          triggerBassVoice(state.bassNoteBrush, ctx.currentTime + 0.005, 0.9, true, 0.25);
        });
        padsSection.appendChild(bassTrackBtn);

        // === Selected Pad / Sample Inspector Bar ===
        const inspectorBar = document.createElement('div');
        inspectorBar.className = 'wd98-inspector';

        const inspectorLeft = document.createElement('div');
        inspectorLeft.className = 'wd98-inspector__info';

        sampleInfoEl = document.createElement('div');
        sampleInfoEl.className = 'wd98-inspector__title';

        const sampleActions = document.createElement('div');
        sampleActions.className = 'wd98-inspector__actions';

        sampleLoadInput = document.createElement('input');
        sampleLoadInput.type = 'file';
        sampleLoadInput.accept = '.wav,.mp3,.ogg,.flac,audio/*';
        sampleLoadInput.hidden = true;
        sampleLoadInput.addEventListener('change', () => {
          const file = sampleLoadInput.files?.[0];
          if (file && state.selectedTrack !== 'bass') {
            loadFileIntoPad(state.selectedTrack, file);
          }
          sampleLoadInput.value = '';
        });

        const loadBtn = document.createElement('button');
        loadBtn.type = 'button';
        loadBtn.className = 'hw-btn hw-btn--xs';
        loadBtn.textContent = 'LOAD SAMPLE';
        loadBtn.addEventListener('click', () => {
          if (state.selectedTrack === 'bass') return;
          sampleLoadInput.click();
        });

        sampleRevertBtn = document.createElement('button');
        sampleRevertBtn.type = 'button';
        sampleRevertBtn.className = 'hw-btn hw-btn--xs hw-btn--warn';
        sampleRevertBtn.textContent = 'REVERT SYNTH';
        sampleRevertBtn.addEventListener('click', () => {
          if (state.selectedTrack !== 'bass') {
            clearPadSample(state.selectedTrack);
          }
        });

        // Bass Note Brush controls (visible when Bass track is selected)
        bassNoteStripEl = document.createElement('div');
        bassNoteStripEl.className = 'wd98-bass-brush';
        bassNoteStripEl.hidden = true;

        const noteDownBtn = document.createElement('button');
        noteDownBtn.type = 'button';
        noteDownBtn.className = 'hw-btn hw-btn--xs';
        noteDownBtn.textContent = '−';
        noteDownBtn.addEventListener('click', () => {
          state.bassNoteBrush = clamp(state.bassNoteBrush - 1, 28, 60);
          renderSelectedInspector();
          refreshDefaultLCD();
          if (ctx.state === 'suspended') ctx.resume().catch(() => {});
          triggerBassVoice(state.bassNoteBrush, ctx.currentTime + 0.005, 0.85, false, 0.22);
        });

        bassNoteDisplayEl = document.createElement('span');
        bassNoteDisplayEl.className = 'wd98-bass-brush__note';
        bassNoteDisplayEl.textContent = midiToNoteName(state.bassNoteBrush);

        const noteUpBtn = document.createElement('button');
        noteUpBtn.type = 'button';
        noteUpBtn.className = 'hw-btn hw-btn--xs';
        noteUpBtn.textContent = '+';
        noteUpBtn.addEventListener('click', () => {
          state.bassNoteBrush = clamp(state.bassNoteBrush + 1, 28, 60);
          renderSelectedInspector();
          refreshDefaultLCD();
          if (ctx.state === 'suspended') ctx.resume().catch(() => {});
          triggerBassVoice(state.bassNoteBrush, ctx.currentTime + 0.005, 0.85, false, 0.22);
        });

        bassNoteStripEl.append(document.createTextNode('NOTE: '), noteDownBtn, bassNoteDisplayEl, noteUpBtn);

        sampleActions.append(loadBtn, sampleRevertBtn, sampleLoadInput, bassNoteStripEl);
        inspectorLeft.append(sampleInfoEl, sampleActions);

        // Per-Pad Sample/Voice Knobs: Start Trim, Pitch, Decay
        const padKnobsWrap = document.createElement('div');
        padKnobsWrap.className = 'wd98-pad-knobs';

        padKnobs.trim = createRotaryKnob({
          label: 'TRIM',
          min: 0,
          max: 0.8,
          value: 0,
          defaultValue: 0,
          step: 0.01,
          size: 'sm',
          accent: 'teal',
          format: (v) => `${Math.round(v * 100)}%`,
          onChange: (v) => {
            if (state.selectedTrack === 'bass') return;
            state.padSettings[state.selectedTrack].trimStart = v;
            context.onStateChange();
          },
        });

        padKnobs.pitch = createRotaryKnob({
          label: 'PITCH',
          min: -12,
          max: 12,
          value: 0,
          defaultValue: 0,
          step: 0.5,
          size: 'sm',
          accent: 'teal',
          format: (v) => `${v > 0 ? '+' : ''}${v.toFixed(1)}`,
          onChange: (v) => {
            if (state.selectedTrack === 'bass') return;
            state.padSettings[state.selectedTrack].pitch = v;
            context.onStateChange();
          },
        });

        padKnobs.decay = createRotaryKnob({
          label: 'P.DEC',
          min: 0.05,
          max: 1.5,
          value: 0.55,
          defaultValue: 0.55,
          step: 0.02,
          size: 'sm',
          accent: 'teal',
          format: (v) => `${v.toFixed(2)}s`,
          onChange: (v) => {
            if (state.selectedTrack === 'bass') return;
            state.padSettings[state.selectedTrack].decay = v;
            context.onStateChange();
          },
        });

        allKnobs.push(padKnobs.trim, padKnobs.pitch, padKnobs.decay);
        padKnobsWrap.append(padKnobs.trim.el, padKnobs.pitch.el, padKnobs.decay.el);

        inspectorBar.append(inspectorLeft, padKnobsWrap);

        // === Bottom Section: 16-Step Sequencer + A/B Bank + Roll/Flam Controls ===
        const seqSection = document.createElement('div');
        seqSection.className = 'wd98-seq-section';

        const seqToolbar = document.createElement('div');
        seqToolbar.className = 'wd98-seq-toolbar';

        const bankGroup = document.createElement('div');
        bankGroup.className = 'wd98-btn-group';

        bankABtn = document.createElement('button');
        bankABtn.type = 'button';
        bankABtn.className = 'hw-btn hw-btn--xs';
        bankABtn.textContent = 'BANK A (1-16)';
        bankABtn.addEventListener('click', () => {
          state.activeBank = 'A';
          renderSequencerSteps();
        });

        bankBBtn = document.createElement('button');
        bankBBtn.type = 'button';
        bankBBtn.className = 'hw-btn hw-btn--xs';
        bankBBtn.textContent = 'BANK B (17-32)';
        bankBBtn.addEventListener('click', () => {
          if (state.patternLength < 32) return;
          state.activeBank = 'B';
          renderSequencerSteps();
        });

        lenToggleBtn = document.createElement('button');
        lenToggleBtn.type = 'button';
        lenToggleBtn.className = 'hw-btn hw-btn--xs';
        lenToggleBtn.textContent = `LEN: ${state.patternLength}`;
        lenToggleBtn.title = 'Toggle 16-step or 32-step (A+B) loop length';
        lenToggleBtn.addEventListener('click', () => {
          state.patternLength = state.patternLength === 32 ? 16 : 32;
          if (state.patternLength === 16) state.activeBank = 'A';
          renderSequencerSteps();
          refreshDefaultLCD();
          context.onStateChange();
        });

        syncBarBtn = document.createElement('button');
        syncBarBtn.type = 'button';
        syncBarBtn.className = 'hw-btn hw-btn--xs';
        syncBarBtn.title = 'Sync loop length to master time signature (or FREE for 16/32 polyrhythm)';
        syncBarBtn.addEventListener('click', () => {
          state.syncToBar = !state.syncToBar;
          if (getEffectiveLength() <= 16) state.activeBank = 'A';
          renderSequencerSteps();
          context.onStateChange();
        });

        bankGroup.append(bankABtn, bankBBtn, lenToggleBtn, syncBarBtn);

        const modGroup = document.createElement('div');
        modGroup.className = 'wd98-btn-group';
        const modHint = document.createElement('span');
        modHint.className = 'wd98-seq-label';
        modHint.textContent = 'TRIGGER:';
        modGroup.appendChild(modHint);

        const modLabels = [
          ['normal', 'NORM'],
          ['flam', 'FLAM'],
          ['roll2', '2x'],
          ['roll3', '3x'],
          ['roll4', '4x'],
        ];
        for (const [mKey, mLabel] of modLabels) {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'hw-btn hw-btn--xs';
          b.textContent = mLabel;
          b.title = `Step trigger brush: ${mLabel} (or right-click any drum step to cycle)`;
          b.addEventListener('click', () => {
            state.stepModBrush = mKey;
            renderSequencerSteps();
          });
          modButtons.set(mKey, b);
          modGroup.appendChild(b);
        }

        seqToolbar.append(bankGroup, modGroup);

        // 16 Step LED Keys
        const stepsGrid = document.createElement('div');
        stepsGrid.className = 'wd98-steps-grid';

        stepButtons = [];
        for (let i = 0; i < 16; i++) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = `wd98-step${i % 4 === 0 ? ' is-beat-start' : ''}`;
          btn.innerHTML = `
            <span class="wd98-step__led"></span>
            <span class="wd98-step__num">${i + 1}</span>
            <span class="wd98-step__badge"></span>
          `;

          btn.addEventListener('click', () => {
            const offset = state.activeBank === 'B' ? 16 : 0;
            const stepIdx = offset + i;
            const arr = state.patterns[state.selectedTrack];
            const cell = arr[stepIdx];
            if (!cell) return;

            if (state.selectedTrack === 'bass') {
              if (!cell.active) {
                cell.active = true;
                cell.note = state.bassNoteBrush;
                cell.vel = 0.88;
              } else {
                cell.active = false;
              }
            } else {
              if (!cell.active) {
                cell.active = true;
                cell.vel = 0.9;
                cell.mod = state.stepModBrush;
              } else if (cell.mod !== state.stepModBrush) {
                cell.mod = state.stepModBrush;
              } else {
                cell.active = false;
              }
            }

            renderPads();
            renderSequencerSteps();
            context.onStateChange();
          });

          // Right-click: cycle Flam/Roll on drums, or toggle Accent on bass
          btn.addEventListener('contextmenu', (e) => {
            e.preventDefault();
            const offset = state.activeBank === 'B' ? 16 : 0;
            const stepIdx = offset + i;
            const cell = state.patterns[state.selectedTrack]?.[stepIdx];
            if (!cell) return;

            if (state.selectedTrack === 'bass') {
              cell.active = true;
              cell.accent = !cell.accent;
            } else {
              cell.active = true;
              const nextIdx = (MOD_CYCLE.indexOf(cell.mod || 'normal') + 1) % MOD_CYCLE.length;
              cell.mod = MOD_CYCLE[nextIdx];
            }
            renderPads();
            renderSequencerSteps();
            context.onStateChange();
          });

          // Wheel on Bass step changes note directly
          btn.addEventListener(
            'wheel',
            (e) => {
              if (state.selectedTrack !== 'bass') return;
              e.preventDefault();
              const offset = state.activeBank === 'B' ? 16 : 0;
              const stepIdx = offset + i;
              const cell = state.patterns.bass[stepIdx];
              if (!cell) return;
              const dir = e.deltaY < 0 ? 1 : -1;
              cell.active = true;
              cell.note = clamp((cell.note ?? 36) + dir, 28, 60);
              state.bassNoteBrush = cell.note;
              renderSequencerSteps();
              renderSelectedInspector();
              context.onStateChange();
            },
            { passive: false }
          );

          stepButtons.push(btn);
          stepsGrid.appendChild(btn);
        }

        seqSection.append(seqToolbar, stepsGrid);
        panel.append(topRow, padsSection, inspectorBar, seqSection);
        container.appendChild(panel);

        // Keyboard triggering for the 13 drum pads (when not typing in inputs)
        keydownHandler = (e) => {
          if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
          const tag = document.activeElement?.tagName;
          if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
          const key = e.key.toLowerCase();
          const pad = WD98_PADS.find((p) => p.key === key);
          if (!pad) return;
          // Only trigger if this WD98 is in the DOM
          if (!panel.isConnected) return;
          if (ctx.state === 'suspended') ctx.resume().catch(() => {});
          selectTrack(pad.id);
          triggerDrumVoice(pad.id, ctx.currentTime + 0.005, 0.9);
          flashPad(pad.id);
        };
        window.addEventListener('keydown', keydownHandler);

        renderAll();
        hydratePersistedSamples();
      },

      onStep(stepIndex, time, stepCtx) {
        const effLen = getEffectiveLength();
        const localStep = stepIndex % effLen;
        const stepDur = stepCtx.stepDuration;

        // Drum tracks
        for (const pad of WD98_PADS) {
          const cell = state.patterns[pad.id]?.[localStep];
          if (!cell || !cell.active) continue;

          const vel = clamp(cell.vel ?? 0.88, 0.15, 1.0);
          const mod = cell.mod || 'normal';

          if (mod === 'normal') {
            triggerDrumVoice(pad.id, time, vel);
          } else if (mod === 'flam') {
            // Grace hit slightly ahead + main hit
            triggerDrumVoice(pad.id, Math.max(ctx.currentTime, time - 0.022), vel * 0.55);
            triggerDrumVoice(pad.id, time, vel);
          } else if (mod === 'roll2') {
            triggerDrumVoice(pad.id, time, vel);
            triggerDrumVoice(pad.id, time + stepDur * 0.5, vel * 0.82);
          } else if (mod === 'roll3') {
            triggerDrumVoice(pad.id, time, vel);
            triggerDrumVoice(pad.id, time + stepDur / 3, vel * 0.78);
            triggerDrumVoice(pad.id, time + (stepDur * 2) / 3, vel * 0.88);
          } else if (mod === 'roll4') {
            for (let k = 0; k < 4; k++) {
              triggerDrumVoice(pad.id, time + stepDur * (k / 4), vel * (0.72 + k * 0.08));
            }
          }
        }

        // Monophonic Bass track
        const bassCell = state.patterns.bass?.[localStep];
        if (bassCell && bassCell.active) {
          triggerBassVoice(bassCell.note ?? 36, time, bassCell.vel ?? 0.88, Boolean(bassCell.accent), stepDur);
        }
      },

      onVisualStep(stepIndex) {
        if (stepIndex < 0) {
          currentPlayheadStep = -1;
          renderSequencerSteps();
          return;
        }
        const effLen = getEffectiveLength();
        const localStep = stepIndex % effLen;
        currentPlayheadStep = localStep;

        // Flash active pads on playhead
        for (const pad of WD98_PADS) {
          if (state.patterns[pad.id]?.[localStep]?.active) {
            flashPad(pad.id);
          }
        }
        renderSequencerSteps();
      },

      getNoteMap() {
        return WD98_NOTE_MAP.map((row) => ({ ...row }));
      },

      noteOn(midiNote, velocity = 0.88, time) {
        if (!ctx) return;
        const t = Math.max(ctx.currentTime, time ?? ctx.currentTime);
        const padId = WD98_MIDI_TO_PAD[midiNote];
        if (padId) {
          triggerDrumVoice(padId, t, velocity);
          const delayMs = Math.max(0, (t - ctx.currentTime) * 1000);
          window.setTimeout(() => flashPad(padId), delayMs);
        } else if (midiNote >= 24 && midiNote <= 59) {
          // Allow playing the WD98 monophonic bass voice via MIDI
          triggerBassVoice(midiNote, t, velocity, velocity > 0.9, 0.25);
        }
      },

      noteOff() {
        // Drum hits are one-shots; bass uses decay envelope
      },

      allNotesOff() {
        if (lastBassVoice && ctx) {
          try {
            lastBassVoice.gain.cancelScheduledValues(ctx.currentTime);
            lastBassVoice.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.01);
          } catch {
            // ignore
          }
        }
      },

      onControlChange(cc, value) {
        const v = clamp(Number(value), 0, 1);
        if (cc === 74) {
          state.knobs.cutoff = Math.round(180 * Math.pow(18000 / 180, v));
        } else if (cc === 71) {
          state.knobs.resonance = Number((0.5 + v * 15.5).toFixed(2));
        } else if (cc === 75) {
          state.knobs.decay = Number((0.3 + v * 1.5).toFixed(2));
        } else if (cc === 1) {
          state.knobs.drive = v;
        } else {
          return;
        }
        applyMasterKnobsToAudio();
        renderAll();
      },

      getState() {
        const customSampleNames = {};
        for (const [padId, smp] of customSamples.entries()) {
          customSampleNames[padId] = smp.name;
        }
        return {
          kit: state.kit,
          patternLength: state.patternLength,
          syncToBar: Boolean(state.syncToBar),
          activeBank: state.activeBank,
          selectedTrack: state.selectedTrack,
          knobs: { ...state.knobs },
          padSettings: JSON.parse(JSON.stringify(state.padSettings)),
          patterns: JSON.parse(JSON.stringify(state.patterns)),
          customSampleNames,
        };
      },

      setState(patch) {
        if (!patch || typeof patch !== 'object') return;
        if (patch.kit && KIT_PRESETS[patch.kit]) state.kit = patch.kit;
        if (patch.patternLength === 16 || patch.patternLength === 32) {
          state.patternLength = patch.patternLength;
        }
        if (patch.syncToBar !== undefined) {
          state.syncToBar = Boolean(patch.syncToBar);
        }
        if (patch.activeBank === 'A' || patch.activeBank === 'B') {
          state.activeBank = state.patternLength === 32 ? patch.activeBank : 'A';
        }
        if (patch.selectedTrack && ALL_TRACK_IDS.includes(patch.selectedTrack)) {
          state.selectedTrack = patch.selectedTrack;
        }
        if (patch.knobs && typeof patch.knobs === 'object') {
          if (patch.knobs.cutoff !== undefined) state.knobs.cutoff = clamp(Number(patch.knobs.cutoff), 180, 18000);
          if (patch.knobs.resonance !== undefined) state.knobs.resonance = clamp(Number(patch.knobs.resonance), 0.5, 16);
          if (patch.knobs.decay !== undefined) state.knobs.decay = clamp(Number(patch.knobs.decay), 0.3, 1.8);
          if (patch.knobs.drive !== undefined) state.knobs.drive = clamp(Number(patch.knobs.drive), 0, 1);
          applyMasterKnobsToAudio();
        }
        if (patch.padSettings && typeof patch.padSettings === 'object') {
          for (const [padId, cfg] of Object.entries(patch.padSettings)) {
            if (!Object.prototype.hasOwnProperty.call(state.padSettings, padId) || !cfg || typeof cfg !== 'object') continue;
            if (cfg.trimStart !== undefined) state.padSettings[padId].trimStart = clamp(Number(cfg.trimStart), 0, 0.8);
            if (cfg.pitch !== undefined) state.padSettings[padId].pitch = clamp(Number(cfg.pitch), -12, 12);
            if (cfg.decay !== undefined) state.padSettings[padId].decay = clamp(Number(cfg.decay), 0.05, 1.5);
          }
        }
        if (patch.patterns && typeof patch.patterns === 'object') {
          for (const trackId of ALL_TRACK_IDS) {
            if (!Array.isArray(patch.patterns[trackId])) continue;
            state.patterns[trackId] = Array.from({ length: 32 }, (_, idx) => {
              const src = patch.patterns[trackId][idx];
              if (trackId === 'bass') {
                return {
                  active: Boolean(src?.active),
                  note: clamp(Number(src?.note ?? 36), 24, 72),
                  vel: clamp(Number(src?.vel ?? 0.85), 0.1, 1.0),
                  accent: Boolean(src?.accent),
                };
              }
              return {
                active: Boolean(src?.active),
                vel: clamp(Number(src?.vel ?? 0.85), 0.1, 1.0),
                mod: MOD_CYCLE.includes(src?.mod) ? src.mod : 'normal',
              };
            });
          }
        }
        renderAll();
      },

      getWebMCPTools() {
        return [
          {
            name: 'set_steps',
            description:
              'Program sequencer steps on a WD98 drum pad track (kick, snare, rim, clap, ch, oh, crash, ltom, mtom, htom, perc1, perc2, fx) or the monophonic "bass" track (indices 0-31).',
            inputSchema: {
              type: 'object',
              properties: {
                track: {
                  type: 'string',
                  enum: ALL_TRACK_IDS,
                  description: 'Target drum pad ID or "bass".',
                },
                patternLength: {
                  type: 'integer',
                  enum: [16, 32],
                  description: 'Optional pattern length update (16 or 32 steps).',
                },
                steps: {
                  type: 'array',
                  description: 'Array of step updates to apply.',
                  items: {
                    type: 'object',
                    properties: {
                      index: { type: 'integer', minimum: 0, maximum: 31 },
                      active: { type: 'boolean' },
                      velocity: { type: 'number', minimum: 0.1, maximum: 1.0 },
                      mod: { type: 'string', enum: MOD_CYCLE },
                      note: { type: 'integer', minimum: 24, maximum: 72, description: 'MIDI note (bass track only).' },
                      accent: { type: 'boolean', description: 'Accent flag (bass track only).' },
                    },
                    required: ['index', 'active'],
                  },
                },
              },
              required: ['track', 'steps'],
            },
            handler: ({ track, steps, patternLength }) => {
              if (!ALL_TRACK_IDS.includes(track)) {
                throw new Error(`Invalid track "${track}". Valid tracks: ${ALL_TRACK_IDS.join(', ')}`);
              }
              if (patternLength === 16 || patternLength === 32) {
                state.patternLength = patternLength;
                if (patternLength === 16) state.activeBank = 'A';
              }
              const arr = state.patterns[track];
              let updatedCount = 0;
              for (const s of steps || []) {
                const idx = Number(s.index);
                if (!Number.isInteger(idx) || idx < 0 || idx >= 32) continue;
                if (idx >= 16) state.patternLength = 32;
                if (track === 'bass') {
                  arr[idx] = {
                    active: Boolean(s.active),
                    note: s.note !== undefined ? clamp(Number(s.note), 24, 72) : arr[idx].note,
                    vel: s.velocity !== undefined ? clamp(Number(s.velocity), 0.1, 1.0) : arr[idx].vel,
                    accent: s.accent !== undefined ? Boolean(s.accent) : arr[idx].accent,
                  };
                } else {
                  arr[idx] = {
                    active: Boolean(s.active),
                    vel: s.velocity !== undefined ? clamp(Number(s.velocity), 0.1, 1.0) : arr[idx].vel,
                    mod: s.mod && MOD_CYCLE.includes(s.mod) ? s.mod : arr[idx].mod || 'normal',
                  };
                }
                updatedCount++;
              }
              state.selectedTrack = track;
              renderAll();
              return { ok: true, track, updatedCount, patternLength: state.patternLength };
            },
          },
          {
            name: 'clear_pattern',
            description: 'Clears steps for a specific track or the entire WD98 pattern, optionally scoped to bank A (0-15) or B (16-31).',
            inputSchema: {
              type: 'object',
              properties: {
                track: {
                  type: 'string',
                  enum: [...ALL_TRACK_IDS, 'all'],
                  description: 'Track to clear, or "all" (default).',
                },
                bank: {
                  type: 'string',
                  enum: ['all', 'A', 'B'],
                  description: 'Bank range to clear (default "all").',
                },
              },
            },
            handler: ({ track = 'all', bank = 'all' } = {}) => {
              const start = bank === 'B' ? 16 : 0;
              const end = bank === 'A' ? 16 : 32;
              const targets = track === 'all' ? ALL_TRACK_IDS : [track];
              for (const t of targets) {
                const arr = state.patterns[t];
                if (!arr) continue;
                for (let i = start; i < end; i++) {
                  arr[i].active = false;
                  if ('mod' in arr[i]) arr[i].mod = 'normal';
                }
              }
              renderAll();
              return { ok: true, clearedTrack: track, bank };
            },
          },
          {
            name: 'set_kit',
            description: 'Switches the WD98 synthesized drum & bass kit preset.',
            inputSchema: {
              type: 'object',
              properties: {
                kit: {
                  type: 'string',
                  enum: Object.keys(KIT_PRESETS),
                  description: 'Kit preset ID.',
                },
              },
              required: ['kit'],
            },
            handler: ({ kit }) => {
              if (!KIT_PRESETS[kit]) {
                throw new Error(`Unknown kit "${kit}".`);
              }
              state.kit = kit;
              renderAll();
              return { ok: true, kit, label: KIT_PRESETS[kit].label };
            },
          },
          {
            name: 'set_knobs',
            description: 'Adjusts the WD98 front-panel performance knobs (cutoff, resonance, decay, drive/bitcrush).',
            inputSchema: {
              type: 'object',
              properties: {
                cutoff: { type: 'number', minimum: 180, maximum: 18000, description: 'Master lowpass cutoff in Hz.' },
                resonance: { type: 'number', minimum: 0.5, maximum: 16, description: 'Filter resonance Q.' },
                decay: { type: 'number', minimum: 0.3, maximum: 1.8, description: 'Global decay multiplier.' },
                drive: { type: 'number', minimum: 0, maximum: 1, description: 'Drive / lo-fi bitcrush amount (0-1).' },
              },
            },
            handler: ({ cutoff, resonance, decay, drive } = {}) => {
              if (cutoff !== undefined) state.knobs.cutoff = clamp(Number(cutoff), 180, 18000);
              if (resonance !== undefined) state.knobs.resonance = clamp(Number(resonance), 0.5, 16);
              if (decay !== undefined) state.knobs.decay = clamp(Number(decay), 0.3, 1.8);
              if (drive !== undefined) state.knobs.drive = clamp(Number(drive), 0, 1);
              applyMasterKnobsToAudio();
              renderAll();
              return { ok: true, knobs: { ...state.knobs } };
            },
          },
          {
            name: 'clear_sample',
            description: 'Removes a custom dropped sample from a drum pad and reverts that pad to its built-in synthesized voice.',
            inputSchema: {
              type: 'object',
              properties: {
                pad: {
                  type: 'string',
                  enum: WD98_PADS.map((p) => p.id),
                  description: 'Drum pad ID to revert to synth.',
                },
              },
              required: ['pad'],
            },
            handler: async ({ pad }) => {
              if (!WD98_PADS.some((p) => p.id === pad)) {
                throw new Error(`Unknown pad "${pad}".`);
              }
              await clearPadSample(pad);
              return { ok: true, pad, voice: 'synth' };
            },
          },
          {
            name: 'load_preset_pattern',
            description: 'Loads one of the built-in starter groove patterns and its matching kit preset.',
            inputSchema: {
              type: 'object',
              properties: {
                preset: {
                  type: 'string',
                  enum: Object.keys(GROOVE_PRESETS),
                  description: 'Starter groove preset ID.',
                },
              },
              required: ['preset'],
            },
            handler: ({ preset }) => {
              const p = GROOVE_PRESETS[preset];
              if (!p) throw new Error(`Unknown groove preset "${preset}".`);
              state.kit = p.kit;
              state.patternLength = p.length;
              state.activeBank = 'A';
              state.patterns = p.patterns();
              if (presetSelectEl) presetSelectEl.value = preset;
              renderAll();
              return { ok: true, preset, label: p.label, kit: state.kit, length: state.patternLength };
            },
          },
          {
            name: 'get_state',
            description: 'Returns the full serializable state of this WD98 unit (kit, knobs, patterns, custom sample names).',
            inputSchema: { type: 'object', properties: {} },
            annotations: { readOnlyHint: true },
            handler: () => this.getState(),
          },
        ];
      },

      dispose() {
        if (keydownHandler) {
          window.removeEventListener('keydown', keydownHandler);
          keydownHandler = null;
        }
        for (const knob of allKnobs) {
          knob.destroy();
        }
        allKnobs = [];
        try {
          unitBus?.disconnect();
          unitDrive?.disconnect();
          unitFilter?.disconnect();
        } catch {
          // ignore
        }
        if (container) container.innerHTML = '';
      },
    };
  },
};
