/**
 * audio.js — Native Web Audio API synthesizer, custom sample voice router,
 * WD-98 kit presets, lo-fi drive/bitcrush, filter, stereo reverb & tempo-synced delay.
 */

export const DRUM_TRACKS = Object.freeze([
  // Bottom row (8 pads — white keys C..C+1 in Bass mode)
  { id: 'kick',  short: 'BD',  name: 'Kick',       key: 'z', row: 'bottom', slot: 0, bassSemitone: 0,  bassLabel: 'C'  },
  { id: 'snare', short: 'SD',  name: 'Snare',      key: 'x', row: 'bottom', slot: 1, bassSemitone: 2,  bassLabel: 'D'  },
  { id: 'rim',   short: 'RIM', name: 'Rimshot',    key: 'c', row: 'bottom', slot: 2, bassSemitone: 4,  bassLabel: 'E'  },
  { id: 'clap',  short: 'CLP', name: 'Clap',       key: 'v', row: 'bottom', slot: 3, bassSemitone: 5,  bassLabel: 'F'  },
  { id: 'ch',    short: 'CH',  name: 'Closed Hat', key: 'b', row: 'bottom', slot: 4, bassSemitone: 7,  bassLabel: 'G'  },
  { id: 'oh',    short: 'OH',  name: 'Open Hat',   key: 'n', row: 'bottom', slot: 5, bassSemitone: 9,  bassLabel: 'A'  },
  { id: 'crash', short: 'CRS', name: 'Crash/Ride', key: 'm', row: 'bottom', slot: 6, bassSemitone: 11, bassLabel: 'B'  },
  { id: 'perc3', short: 'FX',  name: 'Perc/Scratch', key: ',', row: 'bottom', slot: 7, bassSemitone: 12, bassLabel: 'C+' },
  // Top row (5 pads — black keys C#, D#, F#, G#, A# in Bass mode)
  { id: 'ltom',  short: 'LT',  name: 'Low Tom',    key: 's', row: 'top',    slot: 0, bassSemitone: 1,  bassLabel: 'C#' },
  { id: 'mtom',  short: 'MT',  name: 'Mid Tom',    key: 'd', row: 'top',    slot: 1, bassSemitone: 3,  bassLabel: 'D#' },
  { id: 'htom',  short: 'HT',  name: 'High Tom',   key: 'g', row: 'top',    slot: 3, bassSemitone: 6,  bassLabel: 'F#' },
  { id: 'perc1', short: 'PC1', name: 'Conga/Perc', key: 'h', row: 'top',    slot: 4, bassSemitone: 8,  bassLabel: 'G#' },
  { id: 'perc2', short: 'PC2', name: 'Cowbell/Clv', key: 'j', row: 'top',   slot: 5, bassSemitone: 10, bassLabel: 'A#' },
]);

export const DRUM_TRACK_IDS = DRUM_TRACKS.map((t) => t.id);

export const DRUM_TRACK_MAP = Object.fromEntries(DRUM_TRACKS.map((t) => [t.id, t]));

export const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

export function noteToMidi(noteStr) {
  if (typeof noteStr !== 'string') return 36;
  const match = noteStr.trim().match(/^([A-Ga-g])([#b]?)(-?\d)$/);
  if (!match) return 36;
  const baseMap = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  let semitone = baseMap[match[1].toUpperCase()];
  if (match[2] === '#') semitone += 1;
  if (match[2] === 'b') semitone -= 1;
  const octave = parseInt(match[3], 10);
  return clamp((octave + 1) * 12 + semitone, 24, 72);
}

export function midiToFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function midiToNoteName(midi) {
  const m = clamp(Math.round(midi), 24, 72);
  const name = NOTE_NAMES[m % 12];
  const octave = Math.floor(m / 12) - 1;
  return `${name}${octave}`;
}

export const KIT_PRESETS = Object.freeze({
  '90s Boom Bap': {
    id: '90s Boom Bap',
    short: 'BOOM BAP',
    kick:  { startFreq: 165, endFreq: 48, pitchDecay: 0.055, decay: 0.34, punch: 0.85, drive: 0.35, tone: 'sine' },
    snare: { toneFreq: 195, toneDecay: 0.11, noiseFreq: 2100, noiseQ: 0.9, decay: 0.21, snap: 0.85, gated: false },
    rim:   { freq1: 480, freq2: 1680, decay: 0.045 },
    clap:  { freq: 1350, q: 1.6, decay: 0.19, spread: 0.013 },
    ch:    { hpFreq: 7200, bpFreq: 9600, decay: 0.048, metal: 0.7 },
    oh:    { hpFreq: 6800, bpFreq: 9200, decay: 0.32, metal: 0.75 },
    crash: { hpFreq: 5200, decay: 0.95, pitch: 1.0 },
    ltom:  { startFreq: 145, endFreq: 74, decay: 0.26 },
    mtom:  { startFreq: 210, endFreq: 112, decay: 0.22 },
    htom:  { startFreq: 295, endFreq: 162, decay: 0.18 },
    perc1: { startFreq: 380, endFreq: 230, decay: 0.14, style: 'conga' },
    perc2: { f1: 545, f2: 815, decay: 0.14, style: 'cowbell' },
    perc3: { style: 'scratch', decay: 0.17, freq: 1100 },
    bass:  { osc1: 'triangle', osc2: 'sawtooth', mix2: 0.28, subMix: 0.55, cutoff: 780, envAmt: 1100, res: 2.8, envDecay: 0.22 },
  },
  'Trip-Hop Dust': {
    id: 'Trip-Hop Dust',
    short: 'TRIP-HOP',
    kick:  { startFreq: 128, endFreq: 38, pitchDecay: 0.075, decay: 0.48, punch: 0.65, drive: 0.5, tone: 'sine' },
    snare: { toneFreq: 158, toneDecay: 0.14, noiseFreq: 1550, noiseQ: 1.2, decay: 0.28, snap: 0.65, gated: true },
    rim:   { freq1: 390, freq2: 1220, decay: 0.055 },
    clap:  { freq: 1050, q: 1.8, decay: 0.25, spread: 0.017 },
    ch:    { hpFreq: 5800, bpFreq: 7800, decay: 0.055, metal: 0.5 },
    oh:    { hpFreq: 5400, bpFreq: 7400, decay: 0.42, metal: 0.55 },
    crash: { hpFreq: 4200, decay: 1.15, pitch: 0.85 },
    ltom:  { startFreq: 120, endFreq: 60, decay: 0.34 },
    mtom:  { startFreq: 175, endFreq: 95, decay: 0.28 },
    htom:  { startFreq: 245, endFreq: 135, decay: 0.22 },
    perc1: { startFreq: 310, endFreq: 185, decay: 0.18, style: 'conga' },
    perc2: { f1: 490, f2: 730, decay: 0.16, style: 'clave' },
    perc3: { style: 'vinyl', decay: 0.24, freq: 880 },
    bass:  { osc1: 'sine', osc2: 'triangle', mix2: 0.35, subMix: 0.75, cutoff: 480, envAmt: 620, res: 3.5, envDecay: 0.34 },
  },
  'Acid Jungle': {
    id: 'Acid Jungle',
    short: 'ACID JGL',
    kick:  { startFreq: 195, endFreq: 54, pitchDecay: 0.042, decay: 0.26, punch: 0.95, drive: 0.45, tone: 'triangle' },
    snare: { toneFreq: 245, toneDecay: 0.09, noiseFreq: 2800, noiseQ: 0.75, decay: 0.17, snap: 1.0, gated: false },
    rim:   { freq1: 560, freq2: 2100, decay: 0.038 },
    clap:  { freq: 1700, q: 1.4, decay: 0.16, spread: 0.010 },
    ch:    { hpFreq: 8400, bpFreq: 11000, decay: 0.036, metal: 0.9 },
    oh:    { hpFreq: 7800, bpFreq: 10500, decay: 0.24, metal: 0.9 },
    crash: { hpFreq: 6200, decay: 0.82, pitch: 1.18 },
    ltom:  { startFreq: 165, endFreq: 86, decay: 0.20 },
    mtom:  { startFreq: 240, endFreq: 132, decay: 0.17 },
    htom:  { startFreq: 335, endFreq: 185, decay: 0.14 },
    perc1: { startFreq: 460, endFreq: 270, decay: 0.11, style: 'conga' },
    perc2: { f1: 610, f2: 915, decay: 0.12, style: 'cowbell' },
    perc3: { style: 'shaker', decay: 0.09, freq: 5200 },
    bass:  { osc1: 'sawtooth', osc2: 'square', mix2: 0.4, subMix: 0.35, cutoff: 620, envAmt: 2600, res: 10.5, envDecay: 0.17 },
  },
  'Electro Crisp': {
    id: 'Electro Crisp',
    short: 'ELECTRO',
    kick:  { startFreq: 152, endFreq: 41, pitchDecay: 0.062, decay: 0.56, punch: 0.8, drive: 0.25, tone: 'sine' },
    snare: { toneFreq: 215, toneDecay: 0.10, noiseFreq: 3200, noiseQ: 0.8, decay: 0.19, snap: 0.95, gated: false },
    rim:   { freq1: 620, freq2: 1920, decay: 0.035 },
    clap:  { freq: 1500, q: 2.1, decay: 0.22, spread: 0.012 },
    ch:    { hpFreq: 9000, bpFreq: 11400, decay: 0.042, metal: 1.0 },
    oh:    { hpFreq: 8600, bpFreq: 10800, decay: 0.36, metal: 1.0 },
    crash: { hpFreq: 6600, decay: 1.05, pitch: 1.08 },
    ltom:  { startFreq: 135, endFreq: 68, decay: 0.29 },
    mtom:  { startFreq: 198, endFreq: 105, decay: 0.24 },
    htom:  { startFreq: 278, endFreq: 150, decay: 0.20 },
    perc1: { startFreq: 420, endFreq: 250, decay: 0.12, style: 'conga' },
    perc2: { f1: 560, f2: 845, decay: 0.19, style: 'cowbell' },
    perc3: { style: 'zap', decay: 0.16, freq: 1450 },
    bass:  { osc1: 'square', osc2: 'sawtooth', mix2: 0.45, subMix: 0.4, cutoff: 950, envAmt: 1900, res: 5.5, envDecay: 0.16 },
  },
});

export const KIT_NAMES = Object.keys(KIT_PRESETS);

export const DEFAULT_KNOBS = Object.freeze({
  cutoff: 88,     // 0..100
  resonance: 18,  // 0..100
  decay: 50,      // 0..100 (50 = 1.0x nominal)
  drive: 16,      // 0..100 (warmth + lo-fi bitcrush)
  reverb: 18,     // 0..100
  delay: 14,      // 0..100
});

export class GrooveAudioEngine {
  /**
   * @param {import('./samples.js').SampleStore} sampleStore
   */
  constructor(sampleStore) {
    this.sampleStore = sampleStore;
    /** @type {AudioContext|null} */
    this.ctx = null;
    this.unlocked = false;
    this.activeKitName = '90s Boom Bap';
    this.bpm = 92;

    // Independent per-target knob sets so Master, Drums, and Bass can all be shaped live
    this.knobsByTarget = {
      master: { ...DEFAULT_KNOBS },
      drums:  { cutoff: 95, resonance: 10, decay: 50, drive: 10, reverb: 22, delay: 12 },
      bass:   { cutoff: 65, resonance: 32, decay: 50, drive: 18, reverb: 10, delay: 18 },
    };

    // Cached buffers
    this._noiseBuffer = null;
    this._reverbIR = null;

    // Active audio nodes (populated on init)
    this.nodes = {};

    // Choke state for open hat & monophonic bass
    this._activeOHGain = null;
    this._activeBassVoice = null;

    // Level metering scratch buffer
    this._meterData = null;

    // Unlock listener callbacks
    this._onUnlockCallbacks = [];
  }

  onUnlock(cb) {
    this._onUnlockCallbacks.push(cb);
  }

  get currentTime() {
    return this.ctx ? this.ctx.currentTime : 0;
  }

  /**
   * Initialize AudioContext lazily and resume it safely on user gesture.
   */
  async ensureUnlocked() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) throw new Error('Web Audio API not supported in this browser.');
      this.ctx = new AudioCtx({ latencyHint: 'interactive' });
      this._buildAudioGraph();
      // Decode any IndexedDB-persisted custom samples immediately
      this.sampleStore.decodeAll(this.ctx).catch(() => {});
    }

    if (this.ctx.state === 'suspended') {
      try {
        await this.ctx.resume();
      } catch {
        // Will succeed on next direct user gesture
      }
    }

    const nowUnlocked = this.ctx.state === 'running';
    if (nowUnlocked && !this.unlocked) {
      this.unlocked = true;
      for (const cb of this._onUnlockCallbacks) cb();
    }
    return nowUnlocked;
  }

  _buildAudioGraph() {
    const ctx = this.ctx;

    this._noiseBuffer = this._createNoiseBuffer(ctx, 2.0);
    this._reverbIR = this._createReverbIR(ctx, 1.85, 2.6);

    // --- DRUMS BUS ---
    const drumInput = ctx.createGain();
    const drumFilter = ctx.createBiquadFilter();
    drumFilter.type = 'lowpass';
    const drumDrive = ctx.createWaveShaper();
    drumDrive.oversample = '2x';
    const drumBusGain = ctx.createGain();
    drumBusGain.gain.value = 0.92;
    const drumReverbSend = ctx.createGain();
    const drumDelaySend = ctx.createGain();

    drumInput.connect(drumFilter);
    drumFilter.connect(drumDrive);
    drumDrive.connect(drumBusGain);

    // --- BASS BUS ---
    const bassInput = ctx.createGain();
    const bassFilter = ctx.createBiquadFilter();
    bassFilter.type = 'lowpass';
    const bassDrive = ctx.createWaveShaper();
    bassDrive.oversample = '2x';
    const bassBusGain = ctx.createGain();
    bassBusGain.gain.value = 0.88;
    const bassReverbSend = ctx.createGain();
    const bassDelaySend = ctx.createGain();

    bassInput.connect(bassFilter);
    bassFilter.connect(bassDrive);
    bassDrive.connect(bassBusGain);

    // --- MASTER BUS ---
    const masterSum = ctx.createGain();
    const masterFilter = ctx.createBiquadFilter();
    masterFilter.type = 'lowpass';
    const masterDrive = ctx.createWaveShaper();
    masterDrive.oversample = '2x';
    const masterDry = ctx.createGain();
    masterDry.gain.value = 0.95;

    drumBusGain.connect(masterSum);
    bassBusGain.connect(masterSum);
    masterSum.connect(masterFilter);
    masterFilter.connect(masterDrive);
    masterDrive.connect(masterDry);

    // --- REVERB SEND RETURN ---
    const reverbInput = ctx.createGain();
    const reverbHP = ctx.createBiquadFilter();
    reverbHP.type = 'highpass';
    reverbHP.frequency.value = 190;
    const convolver = ctx.createConvolver();
    convolver.buffer = this._reverbIR;
    const reverbMasterSend = ctx.createGain();
    const reverbReturn = ctx.createGain();
    reverbReturn.gain.value = 0.85;

    drumBusGain.connect(drumReverbSend);
    bassBusGain.connect(bassReverbSend);
    drumReverbSend.connect(reverbInput);
    bassReverbSend.connect(reverbInput);
    masterDrive.connect(reverbMasterSend);
    reverbMasterSend.connect(reverbInput);

    reverbInput.connect(reverbHP);
    reverbHP.connect(convolver);
    convolver.connect(reverbReturn);

    // --- TEMPO-SYNCED STEREO DUB DELAY ---
    const delayInput = ctx.createGain();
    const delayMasterSend = ctx.createGain();
    const delayL = ctx.createDelay(2.0);
    const delayR = ctx.createDelay(2.0);
    const delayTone = ctx.createBiquadFilter();
    delayTone.type = 'lowpass';
    delayTone.frequency.value = 2600;
    const delayHP = ctx.createBiquadFilter();
    delayHP.type = 'highpass';
    delayHP.frequency.value = 220;
    const delayFeedback = ctx.createGain();
    delayFeedback.gain.value = 0.42;
    const delayMerger = ctx.createChannelMerger(2);
    const delayReturn = ctx.createGain();
    delayReturn.gain.value = 0.72;

    drumBusGain.connect(drumDelaySend);
    bassBusGain.connect(bassDelaySend);
    drumDelaySend.connect(delayInput);
    bassDelaySend.connect(delayInput);
    masterDrive.connect(delayMasterSend);
    delayMasterSend.connect(delayInput);

    delayInput.connect(delayL);
    delayL.connect(delayTone);
    delayTone.connect(delayHP);
    delayHP.connect(delayR);
    delayR.connect(delayFeedback);
    delayFeedback.connect(delayL);

    delayL.connect(delayMerger, 0, 0);
    delayR.connect(delayMerger, 0, 1);
    delayMerger.connect(delayReturn);

    // --- MASTER LIMITER & ANALYSER ---
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -7;
    limiter.knee.value = 10;
    limiter.ratio.value = 8;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.12;

    const outputGain = ctx.createGain();
    outputGain.gain.value = 0.92;

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.72;
    this._meterData = new Uint8Array(analyser.frequencyBinCount);

    masterDry.connect(limiter);
    reverbReturn.connect(limiter);
    delayReturn.connect(limiter);
    limiter.connect(outputGain);
    outputGain.connect(analyser);
    analyser.connect(ctx.destination);

    this.nodes = {
      drumInput, drumFilter, drumDrive, drumBusGain, drumReverbSend, drumDelaySend,
      bassInput, bassFilter, bassDrive, bassBusGain, bassReverbSend, bassDelaySend,
      masterSum, masterFilter, masterDrive, masterDry,
      reverbMasterSend, delayMasterSend, delayL, delayR, delayFeedback,
      limiter, outputGain, analyser,
    };

    this.applyAllKnobs();
    this.setBpm(this.bpm);
  }

  _createNoiseBuffer(ctx, durationSec) {
    const length = Math.floor(ctx.sampleRate * durationSec);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  /** Synthesizes a stereo late-90s groovebox room/hall reverb impulse response. */
  _createReverbIR(ctx, durationSec, decayCurve) {
    const length = Math.floor(ctx.sampleRate * durationSec);
    const ir = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = ir.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < length; i++) {
        const t = i / length;
        const env = Math.pow(1 - t, decayCurve);
        // Subtle early reflection spikes
        const early = (i === 420 || i === 890 || i === 1450) ? 0.45 : 0;
        const white = (Math.random() * 2 - 1);
        // Gentle one-pole lowpass darkening over tail
        const alpha = 0.25 + 0.55 * (1 - t);
        lp = lp + alpha * (white - lp);
        data[i] = (lp * env + early * (ch === 0 ? 1 : -0.85)) * 0.65;
      }
    }
    return ir;
  }

  /**
   * Generates a hybrid warm saturation + Lo-Fi bitcrush stair-stepping WaveShaper curve.
   * amount: 0..100
   */
  _makeDriveLoFiCurve(amount) {
    const samples = 2048;
    const curve = new Float32Array(samples);
    const norm = clamp(amount / 100, 0, 1);

    // At 0, strictly linear
    if (norm <= 0.01) {
      for (let i = 0; i < samples; i++) {
        curve[i] = (i * 2) / (samples - 1) - 1;
      }
      return curve;
    }

    const driveGain = 1 + norm * 9.5;
    // Bit-crush quantization kicks in progressively above 35% drive for gritty Lo-Fi crunch
    const crushMix = Math.max(0, (norm - 0.3) / 0.7);
    const bitSteps = Math.max(6, Math.round(64 - crushMix * 56));

    for (let i = 0; i < samples; i++) {
      const x = (i * 2) / (samples - 1) - 1;
      const sat = Math.tanh(x * driveGain) / Math.tanh(driveGain);
      const crushed = Math.round(sat * bitSteps) / bitSteps;
      curve[i] = sat * (1 - crushMix * 0.65) + crushed * (crushMix * 0.65);
    }
    return curve;
  }

  setKit(kitName) {
    if (KIT_PRESETS[kitName]) {
      this.activeKitName = kitName;
      return true;
    }
    // Case-insensitive partial lookup
    const lower = String(kitName || '').toLowerCase();
    const match = KIT_NAMES.find((k) => k.toLowerCase() === lower || k.toLowerCase().includes(lower));
    if (match) {
      this.activeKitName = match;
      return true;
    }
    return false;
  }

  getKit() {
    return KIT_PRESETS[this.activeKitName] || KIT_PRESETS['90s Boom Bap'];
  }

  setBpm(bpm) {
    this.bpm = clamp(Number(bpm) || 92, 40, 240);
    if (!this.ctx || !this.nodes.delayL) return;
    const now = this.ctx.currentTime;
    // Dotted 8th (3/16) left, 1/4 right for lush stereo groovebox echo
    const sixteenth = 60 / this.bpm / 4;
    const timeL = clamp(sixteenth * 3, 0.06, 1.4);
    const timeR = clamp(sixteenth * 4, 0.08, 1.8);
    this.nodes.delayL.delayTime.setTargetAtTime(timeL, now, 0.03);
    this.nodes.delayR.delayTime.setTargetAtTime(timeR, now, 0.03);
  }

  setKnobs(target, patch) {
    const tgt = this.knobsByTarget[target] ? target : 'master';
    const dest = this.knobsByTarget[tgt];
    for (const key of ['cutoff', 'resonance', 'decay', 'drive', 'reverb', 'delay']) {
      if (typeof patch[key] === 'number' && !Number.isNaN(patch[key])) {
        dest[key] = clamp(patch[key], 0, 100);
      }
    }
    this.applyAllKnobs();
    return { ...dest };
  }

  getKnobs(target = 'master') {
    const tgt = this.knobsByTarget[target] ? target : 'master';
    return { ...this.knobsByTarget[tgt] };
  }

  applyAllKnobs() {
    if (!this.ctx || !this.nodes.masterFilter) return;
    const now = this.ctx.currentTime;

    const mapCutoff = (v) => 95 * Math.pow(190, clamp(v / 100, 0, 1)); // ~95 Hz to ~18 kHz
    const mapRes = (v) => 0.5 + Math.pow(clamp(v / 100, 0, 1), 1.6) * 16;

    const m = this.knobsByTarget.master;
    const d = this.knobsByTarget.drums;
    const b = this.knobsByTarget.bass;

    this.nodes.masterFilter.frequency.setTargetAtTime(mapCutoff(m.cutoff), now, 0.015);
    this.nodes.masterFilter.Q.setTargetAtTime(mapRes(m.resonance), now, 0.015);
    this.nodes.masterDrive.curve = this._makeDriveLoFiCurve(m.drive);
    this.nodes.reverbMasterSend.gain.setTargetAtTime((m.reverb / 100) * 0.65, now, 0.02);
    this.nodes.delayMasterSend.gain.setTargetAtTime((m.delay / 100) * 0.55, now, 0.02);

    this.nodes.drumFilter.frequency.setTargetAtTime(mapCutoff(d.cutoff), now, 0.015);
    this.nodes.drumFilter.Q.setTargetAtTime(mapRes(d.resonance), now, 0.015);
    this.nodes.drumDrive.curve = this._makeDriveLoFiCurve(d.drive);
    this.nodes.drumReverbSend.gain.setTargetAtTime((d.reverb / 100) * 0.45, now, 0.02);
    this.nodes.drumDelaySend.gain.setTargetAtTime((d.delay / 100) * 0.38, now, 0.02);

    this.nodes.bassFilter.frequency.setTargetAtTime(mapCutoff(b.cutoff), now, 0.015);
    this.nodes.bassFilter.Q.setTargetAtTime(mapRes(b.resonance), now, 0.015);
    this.nodes.bassDrive.curve = this._makeDriveLoFiCurve(b.drive);
    this.nodes.bassReverbSend.gain.setTargetAtTime((b.reverb / 100) * 0.35, now, 0.02);
    this.nodes.bassDelaySend.gain.setTargetAtTime((b.delay / 100) * 0.42, now, 0.02);
  }

  _getDecayScale(part) {
    const mScale = 0.25 + (this.knobsByTarget.master.decay / 100) * 1.5; // 50 -> 1.0
    const pKnob = this.knobsByTarget[part]?.decay ?? 50;
    const pScale = 0.25 + (pKnob / 100) * 1.5;
    return clamp(mScale * pScale, 0.18, 2.8);
  }

  /** Returns normalized RMS/peak output level (0..1) for the LCD meter. */
  getMeterLevel() {
    if (!this.nodes.analyser || !this._meterData) return 0;
    this.nodes.analyser.getByteTimeDomainData(this._meterData);
    let peak = 0;
    for (let i = 0; i < this._meterData.length; i++) {
      const v = Math.abs((this._meterData[i] - 128) / 128);
      if (v > peak) peak = v;
    }
    return clamp(peak * 1.45, 0, 1);
  }

  /**
   * Trigger a drum voice (either custom loaded sample or kit synthesis) at exact Web Audio time `when`.
   */
  triggerDrum(trackId, time, velocity = 0.85) {
    if (!this.ctx || !this.nodes.drumInput) return;
    const t = Math.max(time ?? this.ctx.currentTime, this.ctx.currentTime);
    const vel = clamp(velocity, 0.05, 1.0);

    // Choke open hat when closed hat triggers
    if (trackId === 'ch' && this._activeOHGain) {
      try {
        this._activeOHGain.gain.cancelScheduledValues(t);
        this._activeOHGain.gain.setValueAtTime(this._activeOHGain.gain.value || 0.001, t);
        this._activeOHGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.014);
      } catch {
        // Ignore already-finished node
      }
      this._activeOHGain = null;
    }

    // Check if custom user sample is loaded & active for this pad
    if (this.sampleStore && this.sampleStore.isSampleActive(trackId)) {
      const sample = this.sampleStore.getSample(trackId);
      if (sample && sample.audioBuffer) {
        this._triggerCustomSample(trackId, sample, t, vel);
        return;
      }
    }

    // Synthesize drum voice
    const kit = this.getKit();
    const decayScale = this._getDecayScale('drums');
    const dest = this.nodes.drumInput;

    switch (trackId) {
      case 'kick':  this._synthKick(t, vel, kit.kick, decayScale, dest); break;
      case 'snare': this._synthSnare(t, vel, kit.snare, decayScale, dest); break;
      case 'rim':   this._synthRim(t, vel, kit.rim, decayScale, dest); break;
      case 'clap':  this._synthClap(t, vel, kit.clap, decayScale, dest); break;
      case 'ch':    this._synthHat(t, vel, kit.ch, decayScale, dest, false); break;
      case 'oh':    this._synthHat(t, vel, kit.oh, decayScale, dest, true); break;
      case 'crash': this._synthCrash(t, vel, kit.crash, decayScale, dest); break;
      case 'ltom':  this._synthTom(t, vel, kit.ltom, decayScale, dest); break;
      case 'mtom':  this._synthTom(t, vel, kit.mtom, decayScale, dest); break;
      case 'htom':  this._synthTom(t, vel, kit.htom, decayScale, dest); break;
      case 'perc1': this._synthPerc1(t, vel, kit.perc1, decayScale, dest); break;
      case 'perc2': this._synthPerc2(t, vel, kit.perc2, decayScale, dest); break;
      case 'perc3': this._synthPerc3(t, vel, kit.perc3, decayScale, dest); break;
      default: break;
    }
  }

  _triggerCustomSample(trackId, sample, t, vel) {
    const ctx = this.ctx;
    const buf = sample.audioBuffer;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const rate = clamp(sample.playbackRate || 1.0, 0.25, 2.5);
    src.playbackRate.setValueAtTime(rate, t);

    const startOffset = clamp(sample.startTrim || 0, 0, 0.9) * buf.duration;
    const remainingBufDur = Math.max(0.02, (buf.duration - startOffset) / rate);
    const decayScale = this._getDecayScale('drums');
    const effectiveDur = Math.min(remainingBufDur, Math.max(0.035, remainingBufDur * sample.decay * decayScale));

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(vel * 0.98, t + 0.002);

    if (sample.decay < 0.98 || decayScale < 0.95) {
      env.gain.setValueAtTime(vel * 0.98, t + Math.min(0.015, effectiveDur * 0.15));
      env.gain.exponentialRampToValueAtTime(0.0001, t + effectiveDur);
    } else {
      env.gain.setValueAtTime(vel * 0.98, t + Math.max(0.01, effectiveDur - 0.012));
      env.gain.linearRampToValueAtTime(0.0001, t + effectiveDur);
    }

    src.connect(env);
    env.connect(this.nodes.drumInput);

    if (trackId === 'oh') {
      this._activeOHGain = env;
    }

    src.start(t, startOffset);
    src.stop(t + effectiveDur + 0.02);
  }

  // ==================== DRUM VOICE SYNTHESIZERS ====================

  _synthKick(t, vel, p, decayScale, dest) {
    const ctx = this.ctx;
    const dur = Math.max(0.09, p.decay * decayScale);

    // Body oscillator
    const osc = ctx.createOscillator();
    osc.type = p.tone || 'sine';
    osc.frequency.setValueAtTime(p.startFreq, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(24, p.endFreq), t + p.pitchDecay);
    osc.frequency.exponentialRampToValueAtTime(Math.max(22, p.endFreq * 0.85), t + dur);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(vel * 1.15, t + 0.0025);
    gain.gain.exponentialRampToValueAtTime(0.0008, t + dur);

    // Transient beater click
    const clickOsc = ctx.createOscillator();
    clickOsc.type = 'triangle';
    clickOsc.frequency.setValueAtTime(980, t);
    clickOsc.frequency.exponentialRampToValueAtTime(110, t + 0.016);
    const clickGain = ctx.createGain();
    clickGain.gain.setValueAtTime(vel * 0.35 * p.punch, t);
    clickGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.018);

    osc.connect(gain);
    clickOsc.connect(clickGain);
    clickGain.connect(gain);
    gain.connect(dest);

    osc.start(t);
    osc.stop(t + dur + 0.03);
    clickOsc.start(t);
    clickOsc.stop(t + 0.025);
  }

  _synthSnare(t, vel, p, decayScale, dest) {
    const ctx = this.ctx;
    const dur = Math.max(0.07, p.decay * decayScale);

    // Drum shell body tone
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(p.toneFreq * 1.38, t);
    osc.frequency.exponentialRampToValueAtTime(p.toneFreq, t + 0.035);

    const toneGain = ctx.createGain();
    toneGain.gain.setValueAtTime(vel * 0.65, t);
    toneGain.gain.exponentialRampToValueAtTime(0.0005, t + p.toneDecay * decayScale);
    osc.connect(toneGain);
    toneGain.connect(dest);

    // Snare wire noise
    const noise = ctx.createBufferSource();
    noise.buffer = this._noiseBuffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(p.noiseFreq * 0.55, t);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(p.noiseFreq, t);
    bp.Q.setValueAtTime(p.noiseQ, t);

    const noiseGain = ctx.createGain();
    if (p.gated) {
      noiseGain.gain.setValueAtTime(vel * 0.85 * p.snap, t);
      noiseGain.gain.setValueAtTime(vel * 0.55 * p.snap, t + dur * 0.58);
      noiseGain.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    } else {
      noiseGain.gain.setValueAtTime(vel * 0.9 * p.snap, t);
      noiseGain.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    }

    noise.connect(hp);
    hp.connect(bp);
    bp.connect(noiseGain);
    noiseGain.connect(dest);

    osc.start(t);
    osc.stop(t + p.toneDecay * decayScale + 0.03);
    noise.start(t, Math.random() * 0.5);
    noise.stop(t + dur + 0.03);
  }

  _synthRim(t, vel, p, decayScale, dest) {
    const ctx = this.ctx;
    const dur = Math.max(0.025, p.decay * Math.min(1.5, decayScale));

    const osc1 = ctx.createOscillator();
    osc1.type = 'triangle';
    osc1.frequency.setValueAtTime(p.freq1, t);

    const osc2 = ctx.createOscillator();
    osc2.type = 'square';
    osc2.frequency.setValueAtTime(p.freq2, t);

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(p.freq2 * 0.85, t);
    bp.Q.setValueAtTime(2.8, t);

    const g = ctx.createGain();
    g.gain.setValueAtTime(vel * 0.72, t);
    g.gain.exponentialRampToValueAtTime(0.0005, t + dur);

    osc1.connect(bp);
    osc2.connect(bp);
    bp.connect(g);
    g.connect(dest);

    osc1.start(t);
    osc2.start(t);
    osc1.stop(t + dur + 0.02);
    osc2.stop(t + dur + 0.02);
  }

  _synthClap(t, vel, p, decayScale, dest) {
    const ctx = this.ctx;
    const dur = Math.max(0.09, p.decay * decayScale);

    const noise = ctx.createBufferSource();
    noise.buffer = this._noiseBuffer;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(p.freq, t);
    bp.Q.setValueAtTime(p.q, t);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);

    // Classic 3-burst micro-flam + reverb tail
    const s = p.spread;
    for (let i = 0; i < 3; i++) {
      const start = t + i * s;
      env.gain.setValueAtTime(vel * 0.85, start);
      env.gain.exponentialRampToValueAtTime(0.06, start + s * 0.85);
    }
    const tailStart = t + 3 * s;
    env.gain.setValueAtTime(vel * 0.78, tailStart);
    env.gain.exponentialRampToValueAtTime(0.0005, tailStart + dur);

    noise.connect(bp);
    bp.connect(env);
    env.connect(dest);

    noise.start(t, Math.random() * 0.4);
    noise.stop(tailStart + dur + 0.03);
  }

  _synthHat(t, vel, p, decayScale, dest, isOpen) {
    const ctx = this.ctx;
    const dur = Math.max(0.025, p.decay * decayScale);

    const mix = ctx.createGain();
    const ratios = [1, 1.342, 1.618, 2.053, 2.411, 2.89];
    const base = 315;
    const oscs = [];

    // Metallic 6-oscillator cluster
    const metalGain = ctx.createGain();
    metalGain.gain.value = 0.24 * p.metal;
    for (const r of ratios) {
      const o = ctx.createOscillator();
      o.type = 'square';
      o.frequency.setValueAtTime(base * r, t);
      o.connect(metalGain);
      o.start(t);
      o.stop(t + dur + 0.03);
      oscs.push(o);
    }
    metalGain.connect(mix);

    // Crispy filtered noise shimmer
    const noise = ctx.createBufferSource();
    noise.buffer = this._noiseBuffer;
    const noiseGain = ctx.createGain();
    noiseGain.gain.value = 0.45;
    noise.connect(noiseGain);
    noiseGain.connect(mix);
    noise.start(t, Math.random() * 0.7);
    noise.stop(t + dur + 0.03);

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(p.hpFreq, t);

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(p.bpFreq, t);
    bp.Q.setValueAtTime(0.9, t);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(vel * (isOpen ? 0.62 : 0.56), t + 0.002);
    env.gain.exponentialRampToValueAtTime(0.0004, t + dur);

    mix.connect(hp);
    hp.connect(bp);
    bp.connect(env);
    env.connect(dest);

    if (isOpen) {
      this._activeOHGain = env;
    }
  }

  _synthCrash(t, vel, p, decayScale, dest) {
    const ctx = this.ctx;
    const dur = Math.max(0.25, p.decay * decayScale);

    const mix = ctx.createGain();
    const freqs = [330, 442, 587, 791, 1043, 1380];
    const mg = ctx.createGain();
    mg.gain.value = 0.16;
    for (const f of freqs) {
      const o = ctx.createOscillator();
      o.type = 'square';
      o.frequency.setValueAtTime(f * p.pitch, t);
      o.connect(mg);
      o.start(t);
      o.stop(t + dur + 0.04);
    }
    mg.connect(mix);

    const noise = ctx.createBufferSource();
    noise.buffer = this._noiseBuffer;
    const ng = ctx.createGain();
    ng.gain.value = 0.52;
    noise.connect(ng);
    ng.connect(mix);
    noise.start(t, Math.random() * 0.5);
    noise.stop(t + dur + 0.04);

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(p.hpFreq, t);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(vel * 0.58, t + 0.004);
    env.gain.exponentialRampToValueAtTime(0.0004, t + dur);

    mix.connect(hp);
    hp.connect(env);
    env.connect(dest);
  }

  _synthTom(t, vel, p, decayScale, dest) {
    const ctx = this.ctx;
    const dur = Math.max(0.09, p.decay * decayScale);

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(p.startFreq, t);
    osc.frequency.exponentialRampToValueAtTime(p.endFreq, t + dur * 0.65);

    const overtone = ctx.createOscillator();
    overtone.type = 'triangle';
    overtone.frequency.setValueAtTime(p.startFreq * 1.52, t);
    overtone.frequency.exponentialRampToValueAtTime(p.endFreq * 1.48, t + dur * 0.4);
    const og = ctx.createGain();
    og.gain.value = 0.22;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(vel * 0.85, t + 0.003);
    env.gain.exponentialRampToValueAtTime(0.0005, t + dur);

    osc.connect(env);
    overtone.connect(og);
    og.connect(env);
    env.connect(dest);

    osc.start(t);
    overtone.start(t);
    osc.stop(t + dur + 0.03);
    overtone.stop(t + dur + 0.03);
  }

  _synthPerc1(t, vel, p, decayScale, dest) {
    const ctx = this.ctx;
    const dur = Math.max(0.06, p.decay * decayScale);
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(p.startFreq, t);
    osc.frequency.exponentialRampToValueAtTime(p.endFreq, t + dur * 0.45);

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(p.startFreq * 1.3, t);
    bp.Q.setValueAtTime(1.8, t);

    const env = ctx.createGain();
    env.gain.setValueAtTime(vel * 0.78, t);
    env.gain.exponentialRampToValueAtTime(0.0005, t + dur);

    osc.connect(bp);
    bp.connect(env);
    env.connect(dest);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  _synthPerc2(t, vel, p, decayScale, dest) {
    const ctx = this.ctx;
    const dur = Math.max(0.05, p.decay * decayScale);

    const o1 = ctx.createOscillator();
    const o2 = ctx.createOscillator();
    o1.type = p.style === 'clave' ? 'sine' : 'square';
    o2.type = p.style === 'clave' ? 'triangle' : 'square';
    o1.frequency.setValueAtTime(p.f1, t);
    o2.frequency.setValueAtTime(p.f2, t);

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime((p.f1 + p.f2) * 0.65, t);
    bp.Q.setValueAtTime(p.style === 'clave' ? 5.0 : 2.6, t);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(vel * 0.56, t + 0.002);
    env.gain.exponentialRampToValueAtTime(0.0005, t + dur);

    o1.connect(bp);
    o2.connect(bp);
    bp.connect(env);
    env.connect(dest);
    o1.start(t);
    o2.start(t);
    o1.stop(t + dur + 0.02);
    o2.stop(t + dur + 0.02);
  }

  _synthPerc3(t, vel, p, decayScale, dest) {
    const ctx = this.ctx;
    const dur = Math.max(0.05, p.decay * decayScale);

    if (p.style === 'shaker') {
      const noise = ctx.createBufferSource();
      noise.buffer = this._noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(p.freq, t);
      bp.Q.setValueAtTime(2.5, t);
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(vel * 0.52, t + dur * 0.25);
      env.gain.exponentialRampToValueAtTime(0.0005, t + dur);
      noise.connect(bp);
      bp.connect(env);
      env.connect(dest);
      noise.start(t, Math.random() * 0.5);
      noise.stop(t + dur + 0.02);
      return;
    }

    if (p.style === 'zap') {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(p.freq, t);
      osc.frequency.exponentialRampToValueAtTime(120, t + dur);
      const env = ctx.createGain();
      env.gain.setValueAtTime(vel * 0.52, t);
      env.gain.exponentialRampToValueAtTime(0.0005, t + dur);
      osc.connect(env);
      env.connect(dest);
      osc.start(t);
      osc.stop(t + dur + 0.02);
      return;
    }

    // Classic groovebox vinyl scratch / chirp FX
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(p.freq * 0.45, t);
    osc.frequency.exponentialRampToValueAtTime(p.freq * 1.45, t + dur * 0.45);
    osc.frequency.exponentialRampToValueAtTime(p.freq * 0.35, t + dur);

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1600, t);
    bp.Q.setValueAtTime(2.4, t);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(vel * 0.54, t + 0.01);
    env.gain.exponentialRampToValueAtTime(0.0005, t + dur);

    osc.connect(bp);
    bp.connect(env);
    env.connect(dest);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  // ==================== MONOPHONIC BASS SYNTH ====================

  /**
   * Trigger a monophonic acid/sub/pluck bass note.
   * @param {string} noteStr e.g. "C2", "F#1"
   * @param {number} time Web Audio start time
   * @param {number} durationSec gate duration in seconds
   * @param {number} velocity 0.1..1.0
   * @param {boolean} slide glide from previous bass pitch
   */
  triggerBass(noteStr, time, durationSec = 0.18, velocity = 0.85, slide = false) {
    if (!this.ctx || !this.nodes.bassInput) return;
    const ctx = this.ctx;
    const t = Math.max(time ?? ctx.currentTime, ctx.currentTime);
    const vel = clamp(velocity, 0.08, 1.0);
    const kitBass = this.getKit().bass;
    const decayScale = this._getDecayScale('bass');

    const midi = noteToMidi(noteStr);
    const freq = midiToFreq(midi);
    const gate = Math.max(0.06, durationSec * Math.max(0.55, decayScale));

    // Monophonic choke of prior bass voice
    let prevFreq = freq;
    if (this._activeBassVoice) {
      prevFreq = this._activeBassVoice.freq || freq;
      try {
        const prevEnv = this._activeBassVoice.env;
        prevEnv.gain.cancelScheduledValues(t);
        prevEnv.gain.setValueAtTime(Math.max(0.0005, prevEnv.gain.value || 0.2), t);
        prevEnv.gain.exponentialRampToValueAtTime(0.0001, t + 0.014);
      } catch {
        // Ignore
      }
      this._activeBassVoice = null;
    }

    const osc1 = ctx.createOscillator();
    osc1.type = kitBass.osc1;
    const osc2 = ctx.createOscillator();
    osc2.type = kitBass.osc2;
    const subOsc = ctx.createOscillator();
    subOsc.type = 'sine';

    if (slide && prevFreq !== freq) {
      osc1.frequency.setValueAtTime(prevFreq, t);
      osc1.frequency.exponentialRampToValueAtTime(freq, t + 0.055);
      osc2.frequency.setValueAtTime(prevFreq * 1.004, t);
      osc2.frequency.exponentialRampToValueAtTime(freq * 1.004, t + 0.055);
      subOsc.frequency.setValueAtTime(prevFreq * 0.5, t);
      subOsc.frequency.exponentialRampToValueAtTime(freq * 0.5, t + 0.055);
    } else {
      osc1.frequency.setValueAtTime(freq, t);
      osc2.frequency.setValueAtTime(freq * 1.004, t);
      subOsc.frequency.setValueAtTime(freq * 0.5, t);
    }

    const g1 = ctx.createGain();
    g1.gain.value = 0.65;
    const g2 = ctx.createGain();
    g2.gain.value = kitBass.mix2;
    const gSub = ctx.createGain();
    gSub.gain.value = kitBass.subMix;

    // Resonant acid/sub voice filter envelope
    const vcf = ctx.createBiquadFilter();
    vcf.type = 'lowpass';
    const bassCutoffMod = 0.4 + (this.knobsByTarget.bass.cutoff / 100) * 1.8;
    const baseCut = clamp(kitBass.cutoff * bassCutoffMod, 90, 6000);
    const peakCut = clamp(baseCut + kitBass.envAmt * vel, 180, 12000);
    vcf.Q.setValueAtTime(clamp(kitBass.res + (this.knobsByTarget.bass.resonance / 100) * 8, 0.8, 18), t);
    vcf.frequency.setValueAtTime(peakCut, t);
    vcf.frequency.exponentialRampToValueAtTime(baseCut, t + Math.max(0.05, kitBass.envDecay * decayScale));

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(vel * 0.82, t + 0.006);
    env.gain.setValueAtTime(vel * 0.68, t + Math.max(0.02, gate * 0.72));
    env.gain.exponentialRampToValueAtTime(0.0004, t + gate + 0.045);

    osc1.connect(g1);
    osc2.connect(g2);
    subOsc.connect(gSub);
    g1.connect(vcf);
    g2.connect(vcf);
    gSub.connect(vcf);
    vcf.connect(env);
    env.connect(this.nodes.bassInput);

    osc1.start(t);
    osc2.start(t);
    subOsc.start(t);
    const stopAt = t + gate + 0.065;
    osc1.stop(stopAt);
    osc2.stop(stopAt);
    subOsc.stop(stopAt);

    this._activeBassVoice = { env, freq };
  }
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}
