/**
 * @fileoverview AURORA-X Dual-Oscillator Subtractive Synthesizer (Rack Module).
 *
 * Adapted directly from https://github.com/thecomicopera/synthWeb into the
 * RACK-01 Instrument Contract (`core/instrument-contract.js`).
 *
 * Preserves the full AURORA-X engine:
 * - Dual oscillators (Sine, Square, Sawtooth, looped stereo Noise) with
 *   independent Octave (-2..+2), Semitone (-12..+12), Fine (-50..+50c)
 * - Equal-power crossfader (Osc 1 <-> Osc 2)
 * - Dual filter modes: Option A (24dB cascaded LP), Option B (12dB HP), Bandpass
 *   with Cutoff, Resonance, Filter Env Amount, and Key Tracking
 * - Dual ADSR envelopes (Amp ADSR & Filter ADSR)
 * - Global LFO matrix (Sine/Tri/Saw/Square -> Filter, Pitch, Amp)
 * - Polyphonic (up to 10 voices with voice stealing) & Monophonic + Glide modes
 * - On-board Distortion, Stereo Ping-Pong Delay, and Algorithmic Reverb
 * - All 8 AURORA-X factory presets + patch randomizer
 * - Zero-crossing CRT Oscilloscope & FFT Spectrum canvas visualizer
 * - Compact 2-octave playable keyboard + clock-synced 16-step sequencer
 * - Full WebMCP tool surface (`aurora_1.*`)
 */

import { clamp, createRotaryKnob, midiToFreq, midiToNoteName } from '../core/instrument-contract.js';

export const AURORA_FACTORY_PRESETS = [
  {
    name: 'Neon Synthwave Lead',
    category: 'Lead',
    params: {
      voiceMode: 'poly',
      glideTime: 0.02,
      crossfade: 0.5,
      osc1: { type: 'sawtooth', octave: 0, semi: 0, fine: -6, gain: 1.0, enabled: true },
      osc2: { type: 'square', octave: 0, semi: 0, fine: 6, gain: 1.0, enabled: true },
      filter: { option: 'optionA', cutoff: 3400, resonance: 4.8, envAmount: 3800, keyTrack: 0.6 },
      ampEnv: { attack: 0.015, decay: 0.25, sustain: 0.7, release: 0.35 },
      filterEnv: { attack: 0.03, decay: 0.35, sustain: 0.3, release: 0.35 },
      lfo: { type: 'sine', rate: 4.5, depth: 0.15, target: 'pitch', enabled: true },
      effects: {
        distortion: { enabled: false, drive: 15, mix: 0.2 },
        delay: { enabled: true, time: 0.28, feedback: 0.35, mix: 0.22 },
        reverb: { enabled: true, decay: 2.2, mix: 0.24 },
      },
    },
  },
  {
    name: 'Cyberpunk Sub Bass',
    category: 'Bass',
    params: {
      voiceMode: 'mono',
      glideTime: 0.045,
      crossfade: 0.35,
      osc1: { type: 'sawtooth', octave: -1, semi: 0, fine: 0, gain: 1.0, enabled: true },
      osc2: { type: 'square', octave: -2, semi: 0, fine: 4, gain: 1.0, enabled: true },
      filter: { option: 'optionA', cutoff: 750, resonance: 6.5, envAmount: 2600, keyTrack: 0.3 },
      ampEnv: { attack: 0.005, decay: 0.3, sustain: 0.4, release: 0.18 },
      filterEnv: { attack: 0.005, decay: 0.22, sustain: 0.15, release: 0.2 },
      lfo: { type: 'sine', rate: 1.5, depth: 0.0, target: 'filter', enabled: false },
      effects: {
        distortion: { enabled: true, drive: 35, mix: 0.45 },
        delay: { enabled: false, time: 0.2, feedback: 0.2, mix: 0.1 },
        reverb: { enabled: false, decay: 1.2, mix: 0.1 },
      },
    },
  },
  {
    name: 'Cosmic Ambient Pad',
    category: 'Pad',
    params: {
      voiceMode: 'poly',
      glideTime: 0.05,
      crossfade: 0.55,
      osc1: { type: 'sawtooth', octave: 0, semi: 0, fine: -8, gain: 0.9, enabled: true },
      osc2: { type: 'sine', octave: 1, semi: 0, fine: 8, gain: 0.8, enabled: true },
      filter: { option: 'optionA', cutoff: 1600, resonance: 2.2, envAmount: 1800, keyTrack: 0.5 },
      ampEnv: { attack: 0.45, decay: 1.0, sustain: 0.8, release: 1.2 },
      filterEnv: { attack: 0.6, decay: 1.2, sustain: 0.55, release: 1.2 },
      lfo: { type: 'triangle', rate: 0.8, depth: 0.35, target: 'filter', enabled: true },
      effects: {
        distortion: { enabled: false, drive: 10, mix: 0.1 },
        delay: { enabled: true, time: 0.45, feedback: 0.45, mix: 0.32 },
        reverb: { enabled: true, decay: 3.6, mix: 0.48 },
      },
    },
  },
  {
    name: 'Sci-Fi Noise Sculptor',
    category: 'FX',
    params: {
      voiceMode: 'poly',
      glideTime: 0.03,
      crossfade: 0.2,
      osc1: { type: 'noise', octave: 0, semi: 0, fine: 0, gain: 1.0, enabled: true },
      osc2: { type: 'sawtooth', octave: -1, semi: 7, fine: 0, gain: 0.6, enabled: true },
      filter: { option: 'optionB', cutoff: 1400, resonance: 12.0, envAmount: 3200, keyTrack: 0.7 },
      ampEnv: { attack: 0.08, decay: 0.6, sustain: 0.4, release: 0.7 },
      filterEnv: { attack: 0.15, decay: 0.7, sustain: 0.2, release: 0.8 },
      lfo: { type: 'sawtooth', rate: 2.2, depth: 0.5, target: 'filter', enabled: true },
      effects: {
        distortion: { enabled: false, drive: 20, mix: 0.2 },
        delay: { enabled: true, time: 0.33, feedback: 0.5, mix: 0.36 },
        reverb: { enabled: true, decay: 3.2, mix: 0.42 },
      },
    },
  },
  {
    name: 'Acid Reso 303 Lead',
    category: 'Lead',
    params: {
      voiceMode: 'mono',
      glideTime: 0.06,
      crossfade: 0.1,
      osc1: { type: 'sawtooth', octave: 0, semi: 0, fine: 0, gain: 1.0, enabled: true },
      osc2: { type: 'square', octave: 1, semi: 0, fine: 5, gain: 0.3, enabled: true },
      filter: { option: 'optionA', cutoff: 850, resonance: 15.0, envAmount: 6200, keyTrack: 0.4 },
      ampEnv: { attack: 0.005, decay: 0.25, sustain: 0.25, release: 0.2 },
      filterEnv: { attack: 0.005, decay: 0.18, sustain: 0.1, release: 0.18 },
      lfo: { type: 'sine', rate: 3.0, depth: 0.0, target: 'pitch', enabled: false },
      effects: {
        distortion: { enabled: true, drive: 42, mix: 0.5 },
        delay: { enabled: true, time: 0.25, feedback: 0.35, mix: 0.26 },
        reverb: { enabled: false, decay: 1.5, mix: 0.15 },
      },
    },
  },
  {
    name: 'Dreamy 80s Chimes',
    category: 'Keys',
    params: {
      voiceMode: 'poly',
      glideTime: 0.02,
      crossfade: 0.4,
      osc1: { type: 'sine', octave: 1, semi: 0, fine: 0, gain: 1.0, enabled: true },
      osc2: { type: 'square', octave: 2, semi: 7, fine: 8, gain: 0.4, enabled: true },
      filter: { option: 'optionA', cutoff: 4500, resonance: 3.5, envAmount: 2000, keyTrack: 0.5 },
      ampEnv: { attack: 0.008, decay: 0.9, sustain: 0.2, release: 0.6 },
      filterEnv: { attack: 0.01, decay: 0.4, sustain: 0.2, release: 0.4 },
      lfo: { type: 'sine', rate: 4.8, depth: 0.15, target: 'pitch', enabled: true },
      effects: {
        distortion: { enabled: false, drive: 10, mix: 0.1 },
        delay: { enabled: true, time: 0.3, feedback: 0.4, mix: 0.3 },
        reverb: { enabled: true, decay: 2.8, mix: 0.36 },
      },
    },
  },
  {
    name: 'Highpass Chiptune Hero',
    category: 'Lead',
    params: {
      voiceMode: 'poly',
      glideTime: 0.02,
      crossfade: 0.8,
      osc1: { type: 'noise', octave: 0, semi: 0, fine: 0, gain: 0.3, enabled: true },
      osc2: { type: 'square', octave: 0, semi: 0, fine: 0, gain: 1.0, enabled: true },
      filter: { option: 'optionB', cutoff: 450, resonance: 3.5, envAmount: 1500, keyTrack: 0.4 },
      ampEnv: { attack: 0.002, decay: 0.15, sustain: 0.0, release: 0.08 },
      filterEnv: { attack: 0.002, decay: 0.1, sustain: 0.0, release: 0.08 },
      lfo: { type: 'square', rate: 7.0, depth: 0.0, target: 'pitch', enabled: false },
      effects: {
        distortion: { enabled: false, drive: 10, mix: 0.1 },
        delay: { enabled: true, time: 0.18, feedback: 0.25, mix: 0.18 },
        reverb: { enabled: false, decay: 1.0, mix: 0.1 },
      },
    },
  },
  {
    name: 'Vintage Brass Section',
    category: 'Brass',
    params: {
      voiceMode: 'poly',
      glideTime: 0.03,
      crossfade: 0.5,
      osc1: { type: 'sawtooth', octave: 0, semi: 0, fine: -5, gain: 1.0, enabled: true },
      osc2: { type: 'sawtooth', octave: 0, semi: 0, fine: 5, gain: 1.0, enabled: true },
      filter: { option: 'optionA', cutoff: 1400, resonance: 4.0, envAmount: 4500, keyTrack: 0.65 },
      ampEnv: { attack: 0.06, decay: 0.45, sustain: 0.75, release: 0.4 },
      filterEnv: { attack: 0.08, decay: 0.5, sustain: 0.4, release: 0.4 },
      lfo: { type: 'sine', rate: 5.0, depth: 0.12, target: 'pitch', enabled: true },
      effects: {
        distortion: { enabled: false, drive: 12, mix: 0.15 },
        delay: { enabled: true, time: 0.3, feedback: 0.25, mix: 0.2 },
        reverb: { enabled: true, decay: 2.2, mix: 0.28 },
      },
    },
  },
];

const DEFAULT_STEPS = [
  { active: true, note: 60, vel: 0.85, gate: 0.85 },
  { active: false, note: 60, vel: 0.8, gate: 0.85 },
  { active: false, note: 63, vel: 0.8, gate: 0.85 },
  { active: true, note: 63, vel: 0.75, gate: 0.75 },
  { active: false, note: 60, vel: 0.8, gate: 0.85 },
  { active: false, note: 67, vel: 0.8, gate: 0.85 },
  { active: true, note: 67, vel: 0.88, gate: 0.85 },
  { active: false, note: 65, vel: 0.8, gate: 0.85 },
  { active: false, note: 60, vel: 0.8, gate: 0.85 },
  { active: true, note: 65, vel: 0.84, gate: 0.75 },
  { active: false, note: 63, vel: 0.8, gate: 0.85 },
  { active: false, note: 60, vel: 0.8, gate: 0.85 },
  { active: true, note: 58, vel: 0.82, gate: 0.85 },
  { active: false, note: 60, vel: 0.8, gate: 0.85 },
  { active: true, note: 63, vel: 0.86, gate: 0.85 },
  { active: false, note: 60, vel: 0.8, gate: 0.85 },
];

const OSC_WAVES = [
  { id: 'sine', label: 'SIN' },
  { id: 'square', label: 'SQR' },
  { id: 'sawtooth', label: 'SAW' },
  { id: 'noise', label: 'NSE' },
];

const FILTER_OPTIONS = [
  { id: 'optionA', label: '24dB LP' },
  { id: 'optionB', label: '12dB HP' },
  { id: 'bandpass', label: 'BP' },
];

const LFO_TARGETS = [
  { id: 'filter', label: 'FLT' },
  { id: 'pitch', label: 'PIT' },
  { id: 'amp', label: 'AMP' },
];

const LFO_WAVES = ['sine', 'triangle', 'sawtooth', 'square'];

function cloneDeep(obj) {
  return JSON.parse(JSON.stringify(obj));
}

const FORBIDDEN_MERGE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const MAX_SEQUENCE_NOTES = 256;

function mergeDeep(target, source) {
  if (!target || typeof target !== 'object' || !source || typeof source !== 'object') return target;
  for (const key of Object.keys(source)) {
    if (FORBIDDEN_MERGE_KEYS.has(key)) continue;
    // Only allow patching known own properties of target to prevent prototype/schema pollution
    if (!Object.prototype.hasOwnProperty.call(target, key)) continue;
    const val = source[key];
    const existing = target[key];
    if (val !== null && typeof val === 'object' && !Array.isArray(val) && existing && typeof existing === 'object' && !Array.isArray(existing)) {
      mergeDeep(existing, val);
    } else if (val !== undefined && (typeof val !== 'object' || val === null)) {
      target[key] = val;
    }
  }
  return target;
}

function makeDistortionCurve(amount) {
  const k = clamp(Number(amount) || 20, 0, 100);
  const n = 2048;
  const curve = new Float32Array(n);
  const deg = Math.PI / 180;
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / (n - 1) - 1;
    curve[i] = ((3 + k) * x * 20 * deg) / (Math.PI + k * Math.abs(x));
  }
  return curve;
}

function makeAuroraReverbImpulse(ctx, decayTime) {
  const rate = ctx.sampleRate;
  const length = Math.max(256, Math.floor(rate * clamp(decayTime, 0.1, 8.0)));
  const impulse = ctx.createBuffer(2, length, rate);
  const left = impulse.getChannelData(0);
  const right = impulse.getChannelData(1);
  for (let i = 0; i < length; i++) {
    const t = i / length;
    const env = Math.pow(1 - t, 2.5) * (Math.random() * 2 - 1);
    left[i] = env * Math.sin(i * 0.05) * 0.65;
    right[i] = env * Math.cos(i * 0.05) * 0.65;
  }
  return impulse;
}

function calcCrossfade(pos) {
  const angle = clamp(pos, 0, 1) * (Math.PI / 2);
  return { gain1: Math.cos(angle), gain2: Math.sin(angle) };
}

function computeOscFreq(baseFreq, cfg) {
  const totalSemis = (cfg.octave || 0) * 12 + (cfg.semi || 0) + (cfg.fine || 0) / 100;
  return clamp(baseFreq * Math.pow(2, totalSemis / 12), 16, 20000);
}

/**
 * Individual polyphonic voice matching synthWeb's dual-osc + dual-filter ADSR architecture,
 * extended to accept exact Web Audio scheduled start/release times for clock-tight playback.
 */
class AuroraVoice {
  constructor(host, midiNote, velocity, startTime) {
    this.host = host;
    this.ctx = host.ctx;
    this.midiNote = midiNote;
    this.velocity = clamp(velocity, 0.05, 1.0);
    this.baseFreq = midiToFreq(midiNote);
    this.released = false;
    this._cleanupTimer = null;
    this._lfoScales = [];

    const t = Math.max(this.ctx.currentTime, startTime ?? this.ctx.currentTime);
    const p = host.state.params;

    // Amp VCA
    this.ampGain = this.ctx.createGain();
    this.ampGain.gain.setValueAtTime(0.0001, t);

    // Dual cascaded filters (Option A = 24dB LP, Option B = 12dB HP, Bandpass)
    this.filter1 = this.ctx.createBiquadFilter();
    this.filter2 = this.ctx.createBiquadFilter();
    this.configureFilters(t);

    // Equal-power crossfade mixer
    this.osc1Gain = this.ctx.createGain();
    this.osc2Gain = this.ctx.createGain();
    const cf = calcCrossfade(p.crossfade);
    this.osc1Gain.gain.setValueAtTime(cf.gain1 * (p.osc1.enabled ? p.osc1.gain : 0), t);
    this.osc2Gain.gain.setValueAtTime(cf.gain2 * (p.osc2.enabled ? p.osc2.gain : 0), t);

    this.mixer = this.ctx.createGain();
    this.mixer.gain.setValueAtTime(0.55, t);
    this.osc1Gain.connect(this.mixer);
    this.osc2Gain.connect(this.mixer);

    this.osc1Node = this.createOsc(1, t);
    this.osc2Node = this.createOsc(2, t);
    if (this.osc1Node) this.osc1Node.connect(this.osc1Gain);
    if (this.osc2Node) this.osc2Node.connect(this.osc2Gain);

    this.mixer.connect(this.filter1);
    this.filter1.connect(this.filter2);
    this.filter2.connect(this.ampGain);
    this.ampGain.connect(host.fxInput);

    this.connectLfo(t);
    this.triggerAttack(t);
  }

  createOsc(index, startTime) {
    const cfg = index === 1 ? this.host.state.params.osc1 : this.host.state.params.osc2;
    if (cfg.type === 'noise') {
      const src = this.ctx.createBufferSource();
      src.buffer = this.host.noiseBuffer;
      src.loop = true;
      src.loopStart = Math.random() * 1.5;
      src.loopEnd = src.loopStart + 2.0;
      src.start(startTime);
      return src;
    }
    const osc = this.ctx.createOscillator();
    osc.type = cfg.type;
    osc.frequency.setValueAtTime(computeOscFreq(this.baseFreq, cfg), startTime);
    osc.start(startTime);
    return osc;
  }

  configureFilters(atTime) {
    const f = this.host.state.params.filter;
    const t = atTime ?? this.ctx.currentTime;
    if (f.option === 'optionA') {
      this.filter1.type = 'lowpass';
      this.filter2.type = 'lowpass';
      this.filter1.Q.setValueAtTime(clamp(f.resonance, 0.5, 18), t);
      this.filter2.Q.setValueAtTime(clamp(f.resonance * 0.7, 0.5, 14), t);
    } else if (f.option === 'optionB') {
      this.filter1.type = 'highpass';
      this.filter2.type = 'allpass';
      this.filter1.Q.setValueAtTime(clamp(f.resonance, 0.5, 20), t);
      this.filter2.Q.setValueAtTime(1, t);
    } else {
      this.filter1.type = 'bandpass';
      this.filter2.type = 'allpass';
      this.filter1.Q.setValueAtTime(clamp(f.resonance, 0.5, 20), t);
      this.filter2.Q.setValueAtTime(1, t);
    }
  }

  calculateBaseCutoff() {
    const f = this.host.state.params.filter;
    const keyTrackFactor = Math.pow(this.baseFreq / 261.63, clamp(f.keyTrack, 0, 1));
    return clamp(f.cutoff * keyTrackFactor, 20, 20000);
  }

  updateCrossfade() {
    const p = this.host.state.params;
    const cf = calcCrossfade(p.crossfade);
    const now = this.ctx.currentTime;
    this.osc1Gain.gain.setTargetAtTime(cf.gain1 * (p.osc1.enabled ? p.osc1.gain : 0), now, 0.012);
    this.osc2Gain.gain.setTargetAtTime(cf.gain2 * (p.osc2.enabled ? p.osc2.gain : 0), now, 0.012);
  }

  updateFilterParams() {
    const now = this.ctx.currentTime;
    this.configureFilters(now);
    const base = this.calculateBaseCutoff();
    this.filter1.frequency.setTargetAtTime(base, now, 0.02);
    this.filter2.frequency.setTargetAtTime(base, now, 0.02);
  }

  connectLfo(atTime) {
    const lfo = this.host.state.params.lfo;
    if (!lfo.enabled || !this.host.lfoGain) return;
    if (lfo.target === 'filter') {
      const scale = this.ctx.createGain();
      scale.gain.setValueAtTime(2200, atTime);
      this.host.lfoGain.connect(scale);
      scale.connect(this.filter1.frequency);
      this._lfoScales.push(scale);
    } else if (lfo.target === 'pitch') {
      const scale = this.ctx.createGain();
      scale.gain.setValueAtTime(35, atTime);
      this.host.lfoGain.connect(scale);
      if (this.osc1Node?.frequency) scale.connect(this.osc1Node.frequency);
      if (this.osc2Node?.frequency) scale.connect(this.osc2Node.frequency);
      this._lfoScales.push(scale);
    } else if (lfo.target === 'amp') {
      const scale = this.ctx.createGain();
      scale.gain.setValueAtTime(0.32, atTime);
      this.host.lfoGain.connect(scale);
      scale.connect(this.ampGain.gain);
      this._lfoScales.push(scale);
    }
  }

  triggerAttack(t) {
    const { ampEnv, filterEnv, filter } = this.host.state.params;
    const peakGain = Math.max(0.02, this.velocity * 0.72);
    const sustainGain = Math.max(0.0005, peakGain * clamp(ampEnv.sustain, 0, 1));
    const atk = Math.max(0.002, ampEnv.attack);
    const dec = Math.max(0.01, ampEnv.decay);

    this.ampGain.gain.cancelScheduledValues(t);
    this.ampGain.gain.setValueAtTime(0.0001, t);
    this.ampGain.gain.linearRampToValueAtTime(peakGain, t + atk);
    this.ampGain.gain.exponentialRampToValueAtTime(sustainGain, t + atk + dec);

    const baseCut = this.calculateBaseCutoff();
    const peakCut = clamp(baseCut + filter.envAmount, 25, 19500);
    const susCut = clamp(baseCut + filter.envAmount * clamp(filterEnv.sustain, 0, 1), 25, 19500);
    const fAtk = Math.max(0.002, filterEnv.attack);
    const fDec = Math.max(0.01, filterEnv.decay);

    this.filter1.frequency.cancelScheduledValues(t);
    this.filter2.frequency.cancelScheduledValues(t);
    this.filter1.frequency.setValueAtTime(baseCut, t);
    this.filter2.frequency.setValueAtTime(baseCut, t);
    this.filter1.frequency.linearRampToValueAtTime(peakCut, t + fAtk);
    this.filter2.frequency.linearRampToValueAtTime(peakCut, t + fAtk);
    this.filter1.frequency.exponentialRampToValueAtTime(susCut, t + fAtk + fDec);
    this.filter2.frequency.exponentialRampToValueAtTime(susCut, t + fAtk + fDec);
  }

  glideTo(newMidi, glideSec, atTime) {
    this.midiNote = newMidi;
    this.baseFreq = midiToFreq(newMidi);
    const t = Math.max(this.ctx.currentTime, atTime ?? this.ctx.currentTime);
    const g = Math.max(0.004, glideSec);
    if (this.osc1Node?.frequency) {
      this.osc1Node.frequency.cancelScheduledValues(t);
      this.osc1Node.frequency.setTargetAtTime(computeOscFreq(this.baseFreq, this.host.state.params.osc1), t, g);
    }
    if (this.osc2Node?.frequency) {
      this.osc2Node.frequency.cancelScheduledValues(t);
      this.osc2Node.frequency.setTargetAtTime(computeOscFreq(this.baseFreq, this.host.state.params.osc2), t, g);
    }
  }

  release(immediate = false, atTime) {
    if (this.released) return;
    this.released = true;

    const t = Math.max(this.ctx.currentTime, atTime ?? this.ctx.currentTime);
    const amp = this.host.state.params.ampEnv;
    const fEnv = this.host.state.params.filterEnv;
    const rel = immediate ? 0.02 : clamp(amp.release, 0.01, 4.5);

    this.ampGain.gain.cancelScheduledValues(t);
    this.ampGain.gain.setTargetAtTime(0.00005, t, Math.max(0.008, rel * 0.28));

    const baseCut = this.calculateBaseCutoff();
    const fRel = immediate ? 0.02 : clamp(fEnv.release, 0.01, 4.5);
    this.filter1.frequency.cancelScheduledValues(t);
    this.filter2.frequency.cancelScheduledValues(t);
    this.filter1.frequency.setTargetAtTime(baseCut, t, Math.max(0.01, fRel * 0.3));
    this.filter2.frequency.setTargetAtTime(baseCut, t, Math.max(0.01, fRel * 0.3));

    const stopTime = t + rel + 0.08;
    try {
      this.osc1Node?.stop(stopTime);
      this.osc2Node?.stop(stopTime);
    } catch {
      // ignore
    }

    const delayMs = Math.max(30, (stopTime - this.ctx.currentTime + 0.08) * 1000);
    this._cleanupTimer = window.setTimeout(() => this.dispose(), delayMs);
  }

  dispose() {
    if (this._cleanupTimer) {
      clearTimeout(this._cleanupTimer);
      this._cleanupTimer = null;
    }
    for (const s of this._lfoScales) {
      try {
        this.host.lfoGain?.disconnect(s);
        s.disconnect();
      } catch {
        // ignore
      }
    }
    this._lfoScales = [];
    try {
      this.osc1Node?.disconnect();
      this.osc2Node?.disconnect();
      this.osc1Gain?.disconnect();
      this.osc2Gain?.disconnect();
      this.mixer?.disconnect();
      this.filter1?.disconnect();
      this.filter2?.disconnect();
      this.ampGain?.disconnect();
    } catch {
      // ignore
    }
  }
}

export const auroraXInstrument = {
  meta: {
    type: 'aurora-x',
    displayName: 'AURORA-X Synth',
    defaultHeight: 420,
    shortPrefix: 'aurora',
    accentColor: 'var(--oxblood)',
  },

  create() {
    let ctx = null;
    let context = null;
    let container = null;

    // Audio bus nodes
    let noiseBuffer = null;
    let fxInput = null;
    let fxOutput = null;
    let dryGain = null;
    let distortionNode = null;
    let distortionGain = null;
    let delayNodeL = null;
    let delayNodeR = null;
    let delayFeedbackL = null;
    let delayFeedbackR = null;
    let delayDamp = null;
    let delayMerger = null;
    let delayGain = null;
    let convolver = null;
    let reverbGain = null;
    let analyser = null;
    let lfoNode = null;
    let lfoGain = null;

    const maxPolyphony = 10;
    /** @type {Map<number, AuroraVoice>} */
    const activeVoices = new Map();
    const scheduledTimeouts = new Set();

    // State
    let state = {
      currentPresetIndex: 0,
      visualizerMode: 'oscilloscope',
      sequencerEnabled: false,
      keyboardOctave: 4, // C4..B5 on-screen 2 octaves
      params: cloneDeep(AURORA_FACTORY_PRESETS[0].params),
      steps: DEFAULT_STEPS.map((s) => ({ ...s })),
    };

    // Host reference passed to AuroraVoice
    const voiceHost = {
      get ctx() {
        return ctx;
      },
      get state() {
        return state;
      },
      get noiseBuffer() {
        return noiseBuffer;
      },
      get fxInput() {
        return fxInput;
      },
      get lfoGain() {
        return lfoGain;
      },
    };

    // UI References
    let presetSelectEl = null;
    let lcdMainEl = null;
    let lcdSubEl = null;
    let scopeCanvas = null;
    let scopeCtx = null;
    let scopeRafId = null;
    let scopeTimeData = null;
    let scopeFreqData = null;
    let scopeIdlePhase = 0;
    let scopeModeBtn = null;
    let voiceModeBtn = null;
    let seqToggleBtn = null;
    let osc1WaveBtns = new Map();
    let osc2WaveBtns = new Map();
    let filterOptBtns = new Map();
    let lfoTargetBtns = new Map();
    let lfoEnableBtn = null;
    let fxDistBtn = null;
    let fxDelayBtn = null;
    let fxReverbBtn = null;
    let keyButtons = new Map();
    let stepButtons = [];
    let knobs = {};
    let allKnobs = [];
    let currentPlayhead = -1;

    function createNoiseBuffer(audioCtx) {
      const size = audioCtx.sampleRate * 4;
      const buf = audioCtx.createBuffer(2, size, audioCtx.sampleRate);
      const l = buf.getChannelData(0);
      const r = buf.getChannelData(1);
      for (let i = 0; i < size; i++) {
        l[i] = (Math.random() * 2 - 1) * 0.7;
        r[i] = (Math.random() * 2 - 1) * 0.7;
      }
      return buf;
    }

    function syncAudioNodesFromParams(rebuildReverb = false) {
      if (!ctx) return;
      const now = ctx.currentTime;
      const p = state.params;

      if (lfoNode && lfoGain) {
        lfoNode.type = LFO_WAVES.includes(p.lfo.type) ? p.lfo.type : 'sine';
        lfoNode.frequency.setTargetAtTime(clamp(p.lfo.rate, 0.1, 25), now, 0.02);
        lfoGain.gain.setTargetAtTime(p.lfo.enabled ? clamp(p.lfo.depth, 0, 1) : 0, now, 0.02);
      }

      if (distortionNode && distortionGain) {
        distortionNode.curve = makeDistortionCurve(p.effects.distortion.drive);
        distortionGain.gain.setTargetAtTime(
          p.effects.distortion.enabled ? clamp(p.effects.distortion.mix, 0, 1) : 0,
          now,
          0.02
        );
      }

      if (delayNodeL && delayNodeR && delayFeedbackL && delayFeedbackR && delayGain) {
        const dt = clamp(p.effects.delay.time, 0.02, 1.5);
        delayNodeL.delayTime.setTargetAtTime(dt, now, 0.04);
        delayNodeR.delayTime.setTargetAtTime(clamp(dt * 1.333, 0.02, 1.9), now, 0.04);
        const fb = clamp(p.effects.delay.feedback, 0, 0.9);
        delayFeedbackL.gain.setTargetAtTime(fb, now, 0.02);
        delayFeedbackR.gain.setTargetAtTime(fb, now, 0.02);
        delayGain.gain.setTargetAtTime(
          p.effects.delay.enabled ? clamp(p.effects.delay.mix, 0, 1) : 0,
          now,
          0.02
        );
      }

      if (convolver && reverbGain) {
        if (rebuildReverb) {
          convolver.buffer = makeAuroraReverbImpulse(ctx, p.effects.reverb.decay);
        }
        reverbGain.gain.setTargetAtTime(
          p.effects.reverb.enabled ? clamp(p.effects.reverb.mix, 0, 1) : 0,
          now,
          0.02
        );
      }

      for (const voice of activeVoices.values()) {
        voice.updateCrossfade();
        voice.updateFilterParams();
      }
    }

    function noteOn(midiNote, velocity = 0.85, atTime) {
      if (!ctx) return;
      const t = atTime ?? ctx.currentTime;
      const p = state.params;

      if (p.voiceMode === 'mono' && activeVoices.size > 0) {
        const existing = activeVoices.values().next().value;
        if (existing && !existing.released) {
          activeVoices.clear();
          existing.glideTo(midiNote, p.glideTime, t);
          activeVoices.set(midiNote, existing);
          highlightKey(midiNote, true);
          updateLCD();
          return;
        }
      }

      if (activeVoices.has(midiNote)) {
        noteOff(midiNote, true, t);
      }

      if (activeVoices.size >= maxPolyphony) {
        const oldest = activeVoices.keys().next().value;
        noteOff(oldest, true, t);
      }

      const voice = new AuroraVoice(voiceHost, midiNote, velocity, t);
      activeVoices.set(midiNote, voice);
      highlightKey(midiNote, true);
      updateLCD();
    }

    function noteOff(midiNote, immediate = false, atTime) {
      const voice = activeVoices.get(midiNote);
      if (voice) {
        voice.release(immediate, atTime);
        activeVoices.delete(midiNote);
      }
      highlightKey(midiNote, false);
      updateLCD();
    }

    function allNotesOff() {
      for (const voice of activeVoices.values()) {
        voice.release(true);
      }
      activeVoices.clear();
      for (const btn of keyButtons.values()) {
        btn.classList.remove('is-pressed');
      }
      updateLCD();
    }

    function highlightKey(midi, on) {
      const btn = keyButtons.get(midi);
      if (btn) btn.classList.toggle('is-pressed', on);
    }

    function applyPreset(index) {
      if (index < 0 || index >= AURORA_FACTORY_PRESETS.length) return;
      state.currentPresetIndex = index;
      const preset = AURORA_FACTORY_PRESETS[index];
      const prevRevDecay = state.params.effects.reverb.decay;
      state.params = cloneDeep(preset.params);
      allNotesOff();
      syncAudioNodesFromParams(Math.abs(prevRevDecay - state.params.effects.reverb.decay) > 0.05);
      renderUI();
    }

    function randomizePatch() {
      const waves = ['sine', 'square', 'sawtooth', 'noise'];
      const filterOpts = ['optionA', 'optionB', 'bandpass'];
      state.currentPresetIndex = -1;
      mergeDeep(state.params, {
        crossfade: Number(Math.random().toFixed(2)),
        osc1: {
          type: waves[Math.floor(Math.random() * waves.length)],
          octave: Math.floor(Math.random() * 3) - 1,
          semi: 0,
          fine: Math.round((Math.random() - 0.5) * 20),
          gain: 1.0,
          enabled: true,
        },
        osc2: {
          type: waves[Math.floor(Math.random() * waves.length)],
          octave: Math.floor(Math.random() * 3) - 1,
          semi: [0, 0, 7, 12, -12][Math.floor(Math.random() * 5)],
          fine: Math.round((Math.random() - 0.5) * 20),
          gain: 1.0,
          enabled: true,
        },
        filter: {
          option: filterOpts[Math.floor(Math.random() * filterOpts.length)],
          cutoff: Math.round(Math.exp(Math.log(120) + Math.random() * (Math.log(10000) - Math.log(120)))),
          resonance: Number((1.0 + Math.random() * 11.0).toFixed(1)),
          envAmount: Math.round((Math.random() - 0.25) * 6000),
          keyTrack: Number((Math.random() * 0.8).toFixed(2)),
        },
        ampEnv: {
          attack: Number((0.005 + Math.random() * 0.25).toFixed(3)),
          decay: Number((0.1 + Math.random() * 0.6).toFixed(2)),
          sustain: Number((0.25 + Math.random() * 0.65).toFixed(2)),
          release: Number((0.1 + Math.random() * 0.7).toFixed(2)),
        },
        filterEnv: {
          attack: Number((0.01 + Math.random() * 0.3).toFixed(3)),
          decay: Number((0.1 + Math.random() * 0.7).toFixed(2)),
          sustain: Number((Math.random() * 0.7).toFixed(2)),
          release: Number((0.1 + Math.random() * 0.7).toFixed(2)),
        },
        lfo: {
          type: LFO_WAVES[Math.floor(Math.random() * 3)],
          rate: Number((0.5 + Math.random() * 7.5).toFixed(1)),
          depth: Number((Math.random() * 0.4).toFixed(2)),
          target: ['filter', 'pitch', 'amp'][Math.floor(Math.random() * 3)],
          enabled: Math.random() > 0.35,
        },
      });
      allNotesOff();
      syncAudioNodesFromParams(false);
      renderUI();
    }

    // === CRT Oscilloscope / FFT Spectrum Visualizer ===

    function getScopePalette() {
      if (typeof getComputedStyle === 'function' && document.documentElement) {
        const cs = getComputedStyle(document.documentElement);
        return {
          bg: cs.getPropertyValue('--vinyl').trim() || '#f3efe6',
          grid: cs.getPropertyValue('--steel').trim() || '#a9adb1',
          primary: cs.getPropertyValue('--amber').trim() || '#e0771c',
          accent: cs.getPropertyValue('--oxblood').trim() || '#6e1a1f',
          idle: cs.getPropertyValue('--lucite').trim() || '#3b3632',
        };
      }
      return { bg: '#f3efe6', grid: '#a9adb1', primary: '#e0771c', accent: '#6e1a1f', idle: '#3b3632' };
    }

    function drawScope() {
      if (!scopeCanvas || !scopeCtx) return;
      scopeRafId = requestAnimationFrame(drawScope);

      const w = scopeCanvas.width;
      const h = scopeCanvas.height;
      const pal = getScopePalette();

      scopeCtx.fillStyle = pal.bg;
      scopeCtx.fillRect(0, 0, w, h);

      // Clean geometric oscilloscope grid
      scopeCtx.save();
      scopeCtx.globalAlpha = 0.3;
      scopeCtx.strokeStyle = pal.grid;
      scopeCtx.lineWidth = 1;
      for (let x = 1; x < 6; x++) {
        const px = (w / 6) * x;
        scopeCtx.beginPath();
        scopeCtx.moveTo(px, 0);
        scopeCtx.lineTo(px, h);
        scopeCtx.stroke();
      }
      scopeCtx.beginPath();
      scopeCtx.moveTo(0, h / 2);
      scopeCtx.lineTo(w, h / 2);
      scopeCtx.stroke();
      scopeCtx.restore();

      if (!analyser || !ctx || ctx.state !== 'running') {
        drawIdleWave(w, h, pal);
        return;
      }

      if (!scopeTimeData || scopeTimeData.length !== analyser.fftSize) {
        scopeTimeData = new Float32Array(analyser.fftSize);
        scopeFreqData = new Uint8Array(analyser.frequencyBinCount);
      }

      analyser.getFloatTimeDomainData(scopeTimeData);
      let maxAmp = 0;
      for (let i = 0; i < 256; i++) {
        const a = Math.abs(scopeTimeData[i]);
        if (a > maxAmp) maxAmp = a;
      }

      if (maxAmp < 0.004) {
        drawIdleWave(w, h, pal);
        return;
      }

      if (state.visualizerMode === 'spectrum') {
        analyser.getByteFrequencyData(scopeFreqData);
        const bars = 28;
        const barW = w / bars;
        for (let i = 0; i < bars; i++) {
          const val = scopeFreqData[i * 2] / 255;
          const bh = Math.max(2, val * (h - 6));
          scopeCtx.fillStyle = i > 18 ? pal.accent : pal.primary;
          scopeCtx.fillRect(i * barW + 1, h - bh, Math.max(2, barW - 2), bh);
        }
      } else {
        // Zero-crossing stabilized oscilloscope
        let start = 0;
        for (let i = 1; i < scopeTimeData.length / 2; i++) {
          if (scopeTimeData[i - 1] < 0 && scopeTimeData[i] >= 0) {
            start = i;
            break;
          }
        }
        scopeCtx.strokeStyle = pal.primary;
        scopeCtx.lineWidth = 1.8;
        scopeCtx.beginPath();
        const span = Math.min(256, scopeTimeData.length - start);
        for (let i = 0; i < span; i++) {
          const x = (i / (span - 1)) * w;
          const y = h / 2 - clamp(scopeTimeData[start + i], -1, 1) * (h * 0.44);
          if (i === 0) scopeCtx.moveTo(x, y);
          else scopeCtx.lineTo(x, y);
        }
        scopeCtx.stroke();
      }
    }

    function drawIdleWave(w, h, pal) {
      scopeIdlePhase += 0.04;
      scopeCtx.save();
      scopeCtx.globalAlpha = 0.45;
      scopeCtx.strokeStyle = pal.idle;
      scopeCtx.lineWidth = 1.25;
      scopeCtx.beginPath();
      for (let x = 0; x <= w; x += 4) {
        const y = h / 2 + Math.sin(x * 0.06 + scopeIdlePhase) * 3.2;
        if (x === 0) scopeCtx.moveTo(x, y);
        else scopeCtx.lineTo(x, y);
      }
      scopeCtx.stroke();
      scopeCtx.restore();
    }

    // === UI Rendering ===

    function updateLCD() {
      const p = state.params;
      const presetName =
        state.currentPresetIndex >= 0 && AURORA_FACTORY_PRESETS[state.currentPresetIndex]
          ? AURORA_FACTORY_PRESETS[state.currentPresetIndex].name
          : 'CUSTOM PATCH';
      if (lcdMainEl) {
        lcdMainEl.textContent = `${presetName.toUpperCase()}  [${p.voiceMode.toUpperCase()}]`;
      }
      if (lcdSubEl) {
        const mixPct = Math.round(p.crossfade * 100);
        lcdSubEl.textContent = `O1:${p.osc1.type.slice(0, 3).toUpperCase()} O2:${p.osc2.type.slice(0, 3).toUpperCase()} XF:${100 - mixPct}/${mixPct}  VOICES:${activeVoices.size}`;
      }
    }

    function renderUI() {
      const p = state.params;

      if (presetSelectEl) {
        presetSelectEl.value = state.currentPresetIndex >= 0 ? String(state.currentPresetIndex) : '-1';
      }
      if (voiceModeBtn) {
        voiceModeBtn.textContent = p.voiceMode === 'poly' ? 'POLY (10v)' : 'MONO GLIDE';
        voiceModeBtn.classList.toggle('is-active', p.voiceMode === 'mono');
      }
      if (seqToggleBtn) {
        seqToggleBtn.textContent = state.sequencerEnabled ? 'SEQ: ON' : 'SEQ: OFF';
        seqToggleBtn.classList.toggle('is-active', state.sequencerEnabled);
      }
      if (scopeModeBtn) {
        scopeModeBtn.textContent = state.visualizerMode === 'oscilloscope' ? 'SCOPE' : 'FFT';
      }

      for (const [id, b] of osc1WaveBtns.entries()) b.classList.toggle('is-active', p.osc1.type === id);
      for (const [id, b] of osc2WaveBtns.entries()) b.classList.toggle('is-active', p.osc2.type === id);
      for (const [id, b] of filterOptBtns.entries()) b.classList.toggle('is-active', p.filter.option === id);
      for (const [id, b] of lfoTargetBtns.entries()) b.classList.toggle('is-active', p.lfo.target === id);

      if (lfoEnableBtn) lfoEnableBtn.classList.toggle('is-active', Boolean(p.lfo.enabled));
      if (fxDistBtn) fxDistBtn.classList.toggle('is-active', Boolean(p.effects.distortion.enabled));
      if (fxDelayBtn) fxDelayBtn.classList.toggle('is-active', Boolean(p.effects.delay.enabled));
      if (fxReverbBtn) fxReverbBtn.classList.toggle('is-active', Boolean(p.effects.reverb.enabled));

      // Sync knobs silently
      knobs.crossfade?.setValue(p.crossfade, true);
      knobs.osc1Oct?.setValue(p.osc1.octave, true);
      knobs.osc2Oct?.setValue(p.osc2.octave, true);
      knobs.osc2Semi?.setValue(p.osc2.semi, true);
      knobs.osc2Fine?.setValue(p.osc2.fine, true);

      knobs.cutoff?.setValue(p.filter.cutoff, true);
      knobs.reso?.setValue(p.filter.resonance, true);
      knobs.envAmt?.setValue(p.filter.envAmount, true);
      knobs.keyTrack?.setValue(p.filter.keyTrack, true);

      knobs.ampA?.setValue(p.ampEnv.attack, true);
      knobs.ampD?.setValue(p.ampEnv.decay, true);
      knobs.ampS?.setValue(p.ampEnv.sustain, true);
      knobs.ampR?.setValue(p.ampEnv.release, true);

      knobs.lfoRate?.setValue(p.lfo.rate, true);
      knobs.lfoDepth?.setValue(p.lfo.depth, true);

      knobs.distMix?.setValue(p.effects.distortion.mix, true);
      knobs.dlyMix?.setValue(p.effects.delay.mix, true);
      knobs.revMix?.setValue(p.effects.reverb.mix, true);

      for (let i = 0; i < 16; i++) {
        const btn = stepButtons[i];
        const s = state.steps[i];
        if (!btn || !s) continue;
        btn.classList.toggle('is-active', Boolean(s.active));
        btn.classList.toggle('is-playhead', currentPlayhead === i);
        const noteEl = btn.querySelector('.aurora-step__note');
        if (noteEl) noteEl.textContent = s.active ? midiToNoteName(s.note) : '---';
      }

      updateLCD();
    }

    function addKnob(key, opts) {
      const k = createRotaryKnob(opts);
      knobs[key] = k;
      allKnobs.push(k);
      return k.el;
    }

    // === Instrument Contract Implementation ===

    return {
      meta: auroraXInstrument.meta,

      mount(containerEl, instContext) {
        container = containerEl;
        context = instContext;
        ctx = instContext.audioCtx;

        // Build AURORA-X Internal Audio Graph
        noiseBuffer = createNoiseBuffer(ctx);
        fxInput = ctx.createGain();
        fxOutput = ctx.createGain();
        dryGain = ctx.createGain();
        dryGain.gain.value = 1.0;

        // On-board Distortion
        distortionNode = ctx.createWaveShaper();
        distortionNode.oversample = '2x';
        distortionGain = ctx.createGain();

        // On-board Stereo Ping-Pong Delay
        delayNodeL = ctx.createDelay(2.0);
        delayNodeR = ctx.createDelay(2.0);
        delayFeedbackL = ctx.createGain();
        delayFeedbackR = ctx.createGain();
        delayDamp = ctx.createBiquadFilter();
        delayDamp.type = 'lowpass';
        delayDamp.frequency.value = 3200;
        delayMerger = ctx.createChannelMerger(2);
        delayGain = ctx.createGain();

        delayNodeL.connect(delayDamp);
        delayDamp.connect(delayFeedbackL);
        delayFeedbackL.connect(delayNodeR);
        delayNodeR.connect(delayFeedbackR);
        delayFeedbackR.connect(delayNodeL);
        delayNodeL.connect(delayMerger, 0, 0);
        delayNodeR.connect(delayMerger, 0, 1);
        delayMerger.connect(delayGain);

        // On-board Algorithmic Reverb
        convolver = ctx.createConvolver();
        convolver.buffer = makeAuroraReverbImpulse(ctx, state.params.effects.reverb.decay);
        reverbGain = ctx.createGain();
        convolver.connect(reverbGain);

        // Wire FX bus -> Analyser -> Rack Channel Strip Input
        fxInput.connect(dryGain);
        fxInput.connect(distortionNode);
        distortionNode.connect(distortionGain);
        fxInput.connect(delayNodeL);
        fxInput.connect(convolver);

        dryGain.connect(fxOutput);
        distortionGain.connect(fxOutput);
        delayGain.connect(fxOutput);
        reverbGain.connect(fxOutput);

        analyser = ctx.createAnalyser();
        analyser.fftSize = 1024;
        analyser.smoothingTimeConstant = 0.82;
        fxOutput.connect(analyser);
        analyser.connect(instContext.outputNode);

        // Global LFO
        lfoNode = ctx.createOscillator();
        lfoGain = ctx.createGain();
        lfoNode.connect(lfoGain);
        lfoNode.start();

        syncAudioNodesFromParams(false);

        // === Build Hardware Faceplate UI ===
        const panel = document.createElement('div');
        panel.className = 'aurora-panel';

        // 1. Top Strip: LCD + Preset Picker + Randomize + Voice Mode + CRT Scope
        const topRow = document.createElement('div');
        topRow.className = 'aurora-top-row';

        const lcd = document.createElement('div');
        lcd.className = 'hw-lcd hw-lcd--teal aurora-lcd';
        lcdMainEl = document.createElement('div');
        lcdMainEl.className = 'hw-lcd__line hw-lcd__line--main';
        lcdSubEl = document.createElement('div');
        lcdSubEl.className = 'hw-lcd__line hw-lcd__line--sub';
        lcd.append(lcdMainEl, lcdSubEl);

        const patchCol = document.createElement('div');
        patchCol.className = 'aurora-patch-controls';

        presetSelectEl = document.createElement('select');
        presetSelectEl.className = 'hw-select aurora-preset-select';
        AURORA_FACTORY_PRESETS.forEach((pr, idx) => {
          const opt = document.createElement('option');
          opt.value = String(idx);
          opt.textContent = `[${pr.category}] ${pr.name}`;
          presetSelectEl.appendChild(opt);
        });
        const customOpt = document.createElement('option');
        customOpt.value = '-1';
        customOpt.textContent = '[Custom] Modified / Random';
        presetSelectEl.appendChild(customOpt);
        presetSelectEl.addEventListener('change', () => {
          const idx = Number(presetSelectEl.value);
          if (idx >= 0) {
            applyPreset(idx);
            context.onStateChange();
          }
        });

        const topBtns = document.createElement('div');
        topBtns.className = 'aurora-btn-row';

        const randBtn = document.createElement('button');
        randBtn.type = 'button';
        randBtn.className = 'hw-btn hw-btn--xs';
        randBtn.textContent = 'RANDOM';
        randBtn.title = 'Randomize AURORA-X synth patch';
        randBtn.addEventListener('click', () => {
          randomizePatch();
          context.onStateChange();
        });

        voiceModeBtn = document.createElement('button');
        voiceModeBtn.type = 'button';
        voiceModeBtn.className = 'hw-btn hw-btn--xs';
        voiceModeBtn.addEventListener('click', () => {
          state.params.voiceMode = state.params.voiceMode === 'poly' ? 'mono' : 'poly';
          allNotesOff();
          renderUI();
          context.onStateChange();
        });

        seqToggleBtn = document.createElement('button');
        seqToggleBtn.type = 'button';
        seqToggleBtn.className = 'hw-btn hw-btn--xs';
        seqToggleBtn.title = 'Toggle 16-step rack sequencer playback';
        seqToggleBtn.addEventListener('click', () => {
          state.sequencerEnabled = !state.sequencerEnabled;
          renderUI();
          context.onStateChange();
        });

        const panicBtn = document.createElement('button');
        panicBtn.type = 'button';
        panicBtn.className = 'hw-btn hw-btn--xs hw-btn--warn';
        panicBtn.textContent = 'PANIC';
        panicBtn.title = 'All notes off';
        panicBtn.addEventListener('click', () => allNotesOff());

        topBtns.append(randBtn, voiceModeBtn, seqToggleBtn, panicBtn);
        patchCol.append(presetSelectEl, topBtns);

        // Mini CRT Visualizer Scope
        const scopeBox = document.createElement('div');
        scopeBox.className = 'aurora-scope-box';
        scopeCanvas = document.createElement('canvas');
        scopeCanvas.className = 'aurora-scope-canvas';
        scopeCanvas.width = 180;
        scopeCanvas.height = 50;
        scopeCtx = scopeCanvas.getContext ? scopeCanvas.getContext('2d') : null;

        scopeModeBtn = document.createElement('button');
        scopeModeBtn.type = 'button';
        scopeModeBtn.className = 'hw-btn hw-btn--xs aurora-scope-mode';
        scopeModeBtn.textContent = 'SCOPE';
        scopeModeBtn.title = 'Toggle CRT Oscilloscope / FFT Spectrum';
        scopeModeBtn.addEventListener('click', () => {
          state.visualizerMode = state.visualizerMode === 'oscilloscope' ? 'spectrum' : 'oscilloscope';
          renderUI();
        });
        scopeBox.append(scopeCanvas, scopeModeBtn);

        topRow.append(lcd, patchCol, scopeBox);

        // 2. Main Synth Modules Grid: [OSC 1+2 / XFADE] [DUAL FILTER] [AMP ADSR] [LFO + FX]
        const synthGrid = document.createElement('div');
        synthGrid.className = 'aurora-modules-grid';

        // Module A: Dual Oscillators & Crossfader
        const oscMod = document.createElement('div');
        oscMod.className = 'aurora-mod';
        oscMod.innerHTML = '<div class="aurora-mod__title">DUAL OSCILLATORS &amp; XFADE</div>';

        const oscWavesWrap = document.createElement('div');
        oscWavesWrap.className = 'aurora-osc-waves';

        const o1Row = document.createElement('div');
        o1Row.className = 'aurora-btn-row';
        o1Row.innerHTML = '<span class="aurora-tag">O1</span>';
        for (const w of OSC_WAVES) {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'hw-btn hw-btn--xs';
          b.textContent = w.label;
          b.addEventListener('click', () => {
            state.params.osc1.type = w.id;
            renderUI();
            context.onStateChange();
          });
          osc1WaveBtns.set(w.id, b);
          o1Row.appendChild(b);
        }

        const o2Row = document.createElement('div');
        o2Row.className = 'aurora-btn-row';
        o2Row.innerHTML = '<span class="aurora-tag">O2</span>';
        for (const w of OSC_WAVES) {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'hw-btn hw-btn--xs';
          b.textContent = w.label;
          b.addEventListener('click', () => {
            state.params.osc2.type = w.id;
            renderUI();
            context.onStateChange();
          });
          osc2WaveBtns.set(w.id, b);
          o2Row.appendChild(b);
        }

        const oscKnobsRow = document.createElement('div');
        oscKnobsRow.className = 'aurora-knobs-row';
        oscKnobsRow.append(
          addKnob('crossfade', {
            label: 'XFADE',
            min: 0,
            max: 1,
            value: state.params.crossfade,
            defaultValue: 0.5,
            step: 0.01,
            size: 'sm',
            accent: 'teal',
            format: (v) => `${Math.round(v * 100)}%`,
            onChange: (v) => {
              state.params.crossfade = v;
              syncAudioNodesFromParams(false);
              updateLCD();
              context.onStateChange();
            },
          }),
          addKnob('osc1Oct', {
            label: 'O1 OCT',
            min: -2,
            max: 2,
            value: state.params.osc1.octave,
            defaultValue: 0,
            step: 1,
            size: 'sm',
            accent: 'teal',
            format: (v) => (v > 0 ? `+${v}` : `${v}`),
            onChange: (v) => {
              state.params.osc1.octave = Math.round(v);
              context.onStateChange();
            },
          }),
          addKnob('osc2Oct', {
            label: 'O2 OCT',
            min: -2,
            max: 2,
            value: state.params.osc2.octave,
            defaultValue: 0,
            step: 1,
            size: 'sm',
            accent: 'teal',
            format: (v) => (v > 0 ? `+${v}` : `${v}`),
            onChange: (v) => {
              state.params.osc2.octave = Math.round(v);
              context.onStateChange();
            },
          }),
          addKnob('osc2Semi', {
            label: 'O2 ST',
            min: -12,
            max: 12,
            value: state.params.osc2.semi,
            defaultValue: 0,
            step: 1,
            size: 'sm',
            accent: 'teal',
            format: (v) => (v > 0 ? `+${v}` : `${v}`),
            onChange: (v) => {
              state.params.osc2.semi = Math.round(v);
              context.onStateChange();
            },
          }),
          addKnob('osc2Fine', {
            label: 'DETUNE',
            min: -50,
            max: 50,
            value: state.params.osc2.fine,
            defaultValue: 6,
            step: 1,
            size: 'sm',
            accent: 'teal',
            format: (v) => `${Math.round(v)}c`,
            onChange: (v) => {
              state.params.osc2.fine = Math.round(v);
              context.onStateChange();
            },
          })
        );

        oscWavesWrap.append(o1Row, o2Row);
        oscMod.append(oscWavesWrap, oscKnobsRow);

        // Module B: Dual Filter Section
        const fltMod = document.createElement('div');
        fltMod.className = 'aurora-mod';
        fltMod.innerHTML = '<div class="aurora-mod__title">DUAL FILTER (24dB LP / 12dB HP)</div>';

        const fltOptRow = document.createElement('div');
        fltOptRow.className = 'aurora-btn-row';
        for (const fo of FILTER_OPTIONS) {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'hw-btn hw-btn--xs';
          b.textContent = fo.label;
          b.addEventListener('click', () => {
            state.params.filter.option = fo.id;
            syncAudioNodesFromParams(false);
            renderUI();
            context.onStateChange();
          });
          filterOptBtns.set(fo.id, b);
          fltOptRow.appendChild(b);
        }

        const fltKnobsRow = document.createElement('div');
        fltKnobsRow.className = 'aurora-knobs-row';
        fltKnobsRow.append(
          addKnob('cutoff', {
            label: 'CUTOFF',
            min: 40,
            max: 16000,
            value: state.params.filter.cutoff,
            defaultValue: 3400,
            step: 30,
            size: 'sm',
            accent: 'amber',
            format: (v) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : `${Math.round(v)}`),
            onChange: (v) => {
              state.params.filter.cutoff = v;
              syncAudioNodesFromParams(false);
              context.onStateChange();
            },
          }),
          addKnob('reso', {
            label: 'RESO',
            min: 0.5,
            max: 20,
            value: state.params.filter.resonance,
            defaultValue: 4.8,
            step: 0.1,
            size: 'sm',
            accent: 'amber',
            format: (v) => v.toFixed(1),
            onChange: (v) => {
              state.params.filter.resonance = v;
              syncAudioNodesFromParams(false);
              context.onStateChange();
            },
          }),
          addKnob('envAmt', {
            label: 'F.ENV',
            min: -6000,
            max: 8000,
            value: state.params.filter.envAmount,
            defaultValue: 3800,
            step: 50,
            size: 'sm',
            accent: 'amber',
            format: (v) => `${Math.round(v / 100) / 10}k`,
            onChange: (v) => {
              state.params.filter.envAmount = v;
              context.onStateChange();
            },
          }),
          addKnob('keyTrack', {
            label: 'KEYTRK',
            min: 0,
            max: 1,
            value: state.params.filter.keyTrack,
            defaultValue: 0.6,
            step: 0.05,
            size: 'sm',
            accent: 'amber',
            format: (v) => `${Math.round(v * 100)}%`,
            onChange: (v) => {
              state.params.filter.keyTrack = v;
              context.onStateChange();
            },
          })
        );
        fltMod.append(fltOptRow, fltKnobsRow);

        // Module C: Amp ADSR Envelope
        const envMod = document.createElement('div');
        envMod.className = 'aurora-mod';
        envMod.innerHTML = '<div class="aurora-mod__title">AMP ENVELOPE (ADSR)</div>';
        const envKnobsRow = document.createElement('div');
        envKnobsRow.className = 'aurora-knobs-row';
        envKnobsRow.append(
          addKnob('ampA', {
            label: 'ATK',
            min: 0.002,
            max: 2.0,
            value: state.params.ampEnv.attack,
            defaultValue: 0.015,
            step: 0.005,
            size: 'sm',
            accent: 'teal',
            format: (v) => (v < 0.1 ? `${Math.round(v * 1000)}m` : `${v.toFixed(2)}s`),
            onChange: (v) => {
              state.params.ampEnv.attack = v;
              context.onStateChange();
            },
          }),
          addKnob('ampD', {
            label: 'DEC',
            min: 0.02,
            max: 2.5,
            value: state.params.ampEnv.decay,
            defaultValue: 0.25,
            step: 0.01,
            size: 'sm',
            accent: 'teal',
            format: (v) => `${v.toFixed(2)}s`,
            onChange: (v) => {
              state.params.ampEnv.decay = v;
              context.onStateChange();
            },
          }),
          addKnob('ampS', {
            label: 'SUS',
            min: 0,
            max: 1,
            value: state.params.ampEnv.sustain,
            defaultValue: 0.7,
            step: 0.02,
            size: 'sm',
            accent: 'teal',
            format: (v) => `${Math.round(v * 100)}%`,
            onChange: (v) => {
              state.params.ampEnv.sustain = v;
              context.onStateChange();
            },
          }),
          addKnob('ampR', {
            label: 'REL',
            min: 0.02,
            max: 3.0,
            value: state.params.ampEnv.release,
            defaultValue: 0.35,
            step: 0.01,
            size: 'sm',
            accent: 'teal',
            format: (v) => `${v.toFixed(2)}s`,
            onChange: (v) => {
              state.params.ampEnv.release = v;
              context.onStateChange();
            },
          })
        );
        envMod.append(envKnobsRow);

        // Module D: LFO & On-board FX
        const lfoFxMod = document.createElement('div');
        lfoFxMod.className = 'aurora-mod';
        lfoFxMod.innerHTML = '<div class="aurora-mod__title">LFO MATRIX &amp; ON-BOARD FX</div>';

        const lfoRow = document.createElement('div');
        lfoRow.className = 'aurora-btn-row';
        lfoEnableBtn = document.createElement('button');
        lfoEnableBtn.type = 'button';
        lfoEnableBtn.className = 'hw-btn hw-btn--xs';
        lfoEnableBtn.textContent = 'LFO';
        lfoEnableBtn.addEventListener('click', () => {
          state.params.lfo.enabled = !state.params.lfo.enabled;
          syncAudioNodesFromParams(false);
          renderUI();
          context.onStateChange();
        });
        lfoRow.appendChild(lfoEnableBtn);
        for (const t of LFO_TARGETS) {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'hw-btn hw-btn--xs';
          b.textContent = t.label;
          b.addEventListener('click', () => {
            state.params.lfo.target = t.id;
            renderUI();
            context.onStateChange();
          });
          lfoTargetBtns.set(t.id, b);
          lfoRow.appendChild(b);
        }

        fxDistBtn = document.createElement('button');
        fxDistBtn.type = 'button';
        fxDistBtn.className = 'hw-btn hw-btn--xs';
        fxDistBtn.textContent = 'DRV';
        fxDistBtn.addEventListener('click', () => {
          state.params.effects.distortion.enabled = !state.params.effects.distortion.enabled;
          syncAudioNodesFromParams(false);
          renderUI();
          context.onStateChange();
        });

        fxDelayBtn = document.createElement('button');
        fxDelayBtn.type = 'button';
        fxDelayBtn.className = 'hw-btn hw-btn--xs';
        fxDelayBtn.textContent = 'DLY';
        fxDelayBtn.addEventListener('click', () => {
          state.params.effects.delay.enabled = !state.params.effects.delay.enabled;
          syncAudioNodesFromParams(false);
          renderUI();
          context.onStateChange();
        });

        fxReverbBtn = document.createElement('button');
        fxReverbBtn.type = 'button';
        fxReverbBtn.className = 'hw-btn hw-btn--xs';
        fxReverbBtn.textContent = 'REV';
        fxReverbBtn.addEventListener('click', () => {
          state.params.effects.reverb.enabled = !state.params.effects.reverb.enabled;
          syncAudioNodesFromParams(false);
          renderUI();
          context.onStateChange();
        });

        lfoRow.append(fxDistBtn, fxDelayBtn, fxReverbBtn);

        const lfoFxKnobsRow = document.createElement('div');
        lfoFxKnobsRow.className = 'aurora-knobs-row';
        lfoFxKnobsRow.append(
          addKnob('lfoRate', {
            label: 'RATE',
            min: 0.1,
            max: 20,
            value: state.params.lfo.rate,
            defaultValue: 4.5,
            step: 0.1,
            size: 'sm',
            accent: 'teal',
            format: (v) => `${v.toFixed(1)}Hz`,
            onChange: (v) => {
              state.params.lfo.rate = v;
              syncAudioNodesFromParams(false);
              context.onStateChange();
            },
          }),
          addKnob('lfoDepth', {
            label: 'DEPTH',
            min: 0,
            max: 1,
            value: state.params.lfo.depth,
            defaultValue: 0.15,
            step: 0.02,
            size: 'sm',
            accent: 'teal',
            format: (v) => `${Math.round(v * 100)}%`,
            onChange: (v) => {
              state.params.lfo.depth = v;
              syncAudioNodesFromParams(false);
              context.onStateChange();
            },
          }),
          addKnob('distMix', {
            label: 'DRV',
            min: 0,
            max: 1,
            value: state.params.effects.distortion.mix,
            defaultValue: 0.25,
            step: 0.02,
            size: 'sm',
            accent: 'red',
            format: (v) => `${Math.round(v * 100)}%`,
            onChange: (v) => {
              state.params.effects.distortion.mix = v;
              syncAudioNodesFromParams(false);
              context.onStateChange();
            },
          }),
          addKnob('dlyMix', {
            label: 'DLY',
            min: 0,
            max: 1,
            value: state.params.effects.delay.mix,
            defaultValue: 0.22,
            step: 0.02,
            size: 'sm',
            accent: 'teal',
            format: (v) => `${Math.round(v * 100)}%`,
            onChange: (v) => {
              state.params.effects.delay.mix = v;
              syncAudioNodesFromParams(false);
              context.onStateChange();
            },
          }),
          addKnob('revMix', {
            label: 'REV',
            min: 0,
            max: 1,
            value: state.params.effects.reverb.mix,
            defaultValue: 0.24,
            step: 0.02,
            size: 'sm',
            accent: 'teal',
            format: (v) => `${Math.round(v * 100)}%`,
            onChange: (v) => {
              state.params.effects.reverb.mix = v;
              syncAudioNodesFromParams(false);
              context.onStateChange();
            },
          })
        );

        lfoFxMod.append(lfoRow, lfoFxKnobsRow);
        synthGrid.append(oscMod, fltMod, envMod, lfoFxMod);

        // 3. Compact 16-Step Clocked Sequencer Strip
        const seqRow = document.createElement('div');
        seqRow.className = 'aurora-steps-grid';
        stepButtons = [];
        for (let i = 0; i < 16; i++) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = `aurora-step${i % 4 === 0 ? ' is-beat-start' : ''}`;
          btn.title = 'Click: toggle step • Scroll: change MIDI note';
          btn.innerHTML = `
            <span class="aurora-step__led"></span>
            <span class="aurora-step__note">---</span>
            <span class="aurora-step__idx">${i + 1}</span>
          `;
          btn.addEventListener('click', () => {
            const s = state.steps[i];
            s.active = !s.active;
            if (s.active && ctx.state === 'running') {
              const now = ctx.currentTime;
              noteOn(s.note, s.vel, now);
              noteOff(s.note, false, now + 0.18);
            }
            renderUI();
            context.onStateChange();
          });
          btn.addEventListener(
            'wheel',
            (e) => {
              e.preventDefault();
              const s = state.steps[i];
              s.active = true;
              s.note = clamp(s.note + (e.deltaY < 0 ? 1 : -1), 36, 84);
              renderUI();
              context.onStateChange();
            },
            { passive: false }
          );
          stepButtons.push(btn);
          seqRow.appendChild(btn);
        }

        // 4. Compact 2-Octave Live Playable Piano Keyboard (C3 - B4 = MIDI 48..71)
        const kbdWrap = document.createElement('div');
        kbdWrap.className = 'aurora-keyboard';
        const blackOffsets = new Set([1, 3, 6, 8, 10]);
        for (let midi = 48; midi <= 72; midi++) {
          const isBlack = blackOffsets.has(midi % 12);
          const keyEl = document.createElement('button');
          keyEl.type = 'button';
          keyEl.className = `aurora-key ${isBlack ? 'aurora-key--black' : 'aurora-key--white'}`;
          keyEl.dataset.midi = String(midi);
          if (!isBlack && midi % 12 === 0) {
            keyEl.textContent = midiToNoteName(midi);
          }

          keyEl.addEventListener('pointerdown', (e) => {
            if (e.button !== 0) return;
            e.preventDefault();
            if (ctx.state === 'suspended') ctx.resume().catch(() => {});
            keyEl.setPointerCapture(e.pointerId);
            noteOn(midi, 0.88);
          });
          const releaseKey = () => noteOff(midi, false);
          keyEl.addEventListener('pointerup', releaseKey);
          keyEl.addEventListener('pointercancel', releaseKey);

          keyButtons.set(midi, keyEl);
          kbdWrap.appendChild(keyEl);
        }

        panel.append(topRow, synthGrid, seqRow, kbdWrap);
        container.appendChild(panel);

        renderUI();
        if (scopeCtx) {
          scopeRafId = requestAnimationFrame(drawScope);
        }
      },

      onStep(stepIndex, time, stepCtx) {
        if (!state.sequencerEnabled) return;
        const cell = state.steps[stepIndex % 16];
        if (!cell || !cell.active) return;

        const dur = Math.max(0.05, stepCtx.stepDuration * (cell.gate ?? 0.85));
        noteOn(cell.note, cell.vel ?? 0.85, time);
        noteOff(cell.note, false, time + dur);
      },

      onVisualStep(stepIndex) {
        currentPlayhead = stepIndex < 0 ? -1 : stepIndex % 16;
        renderUI();
      },

      noteOn(midiNote, velocity = 0.85, time) {
        noteOn(midiNote, velocity, time);
      },

      noteOff(midiNote, time) {
        noteOff(midiNote, false, time);
      },

      allNotesOff() {
        allNotesOff();
      },

      onControlChange(cc, value) {
        const v = clamp(Number(value), 0, 1);
        if (cc === 1) {
          state.params.lfo.depth = v;
          if (v > 0.02) state.params.lfo.enabled = true;
        } else if (cc === 74) {
          state.params.filter.cutoff = Math.round(60 * Math.pow(16000 / 60, v));
        } else if (cc === 71) {
          state.params.filter.resonance = Number((0.5 + v * 19.5).toFixed(2));
        } else if (cc === 10) {
          state.params.crossfade = v;
        } else if (cc === 73) {
          state.params.ampEnv.attack = Number((0.002 + v * 1.5).toFixed(3));
        } else if (cc === 72) {
          state.params.ampEnv.release = Number((0.02 + v * 2.5).toFixed(3));
        } else {
          return;
        }
        syncAudioNodesFromParams(false);
        renderUI();
      },

      getState() {
        return {
          currentPresetIndex: state.currentPresetIndex,
          visualizerMode: state.visualizerMode,
          sequencerEnabled: state.sequencerEnabled,
          params: cloneDeep(state.params),
          steps: state.steps.map((s) => ({ ...s })),
        };
      },

      setState(patch) {
        if (!patch || typeof patch !== 'object') return;
        const prevDecay = state.params.effects.reverb.decay;
        if (typeof patch.currentPresetIndex === 'number') state.currentPresetIndex = patch.currentPresetIndex;
        if (patch.visualizerMode === 'oscilloscope' || patch.visualizerMode === 'spectrum') {
          state.visualizerMode = patch.visualizerMode;
        }
        if (patch.sequencerEnabled !== undefined) state.sequencerEnabled = Boolean(patch.sequencerEnabled);
        if (patch.params && typeof patch.params === 'object') {
          mergeDeep(state.params, patch.params);
        }
        if (Array.isArray(patch.steps)) {
          state.steps = Array.from({ length: 16 }, (_, idx) => {
            const src = patch.steps[idx];
            return {
              active: Boolean(src?.active),
              note: clamp(Number(src?.note ?? 60), 24, 96),
              vel: clamp(Number(src?.vel ?? 0.85), 0.1, 1.0),
              gate: clamp(Number(src?.gate ?? 0.85), 0.1, 2.0),
            };
          });
        }
        syncAudioNodesFromParams(Math.abs(prevDecay - state.params.effects.reverb.decay) > 0.05);
        renderUI();
      },

      getWebMCPTools() {
        return [
          {
            name: 'get_state',
            description: 'Get full AURORA-X synthesizer parameters, active voice count, preset info, and 16-step pattern.',
            inputSchema: { type: 'object', properties: {} },
            annotations: { readOnlyHint: true },
            handler: () => ({
              ...this.getState(),
              activeVoiceCount: activeVoices.size,
              audioState: ctx?.state || 'uninitialized',
            }),
          },
          {
            name: 'set_params',
            description:
              'Update AURORA-X dual-oscillator, crossfade, dual-filter, ADSR envelopes, LFO, voiceMode, or on-board FX parameters via partial deep-merge.',
            inputSchema: {
              type: 'object',
              properties: {
                voiceMode: { type: 'string', enum: ['poly', 'mono'] },
                glideTime: { type: 'number', minimum: 0.001, maximum: 0.5 },
                crossfade: { type: 'number', minimum: 0, maximum: 1 },
                sequencerEnabled: { type: 'boolean' },
                osc1: {
                  type: 'object',
                  properties: {
                    type: { type: 'string', enum: ['sine', 'square', 'sawtooth', 'noise'] },
                    octave: { type: 'integer', minimum: -2, maximum: 2 },
                    semi: { type: 'integer', minimum: -12, maximum: 12 },
                    fine: { type: 'number', minimum: -50, maximum: 50 },
                    gain: { type: 'number', minimum: 0, maximum: 1 },
                    enabled: { type: 'boolean' },
                  },
                },
                osc2: {
                  type: 'object',
                  properties: {
                    type: { type: 'string', enum: ['sine', 'square', 'sawtooth', 'noise'] },
                    octave: { type: 'integer', minimum: -2, maximum: 2 },
                    semi: { type: 'integer', minimum: -12, maximum: 12 },
                    fine: { type: 'number', minimum: -50, maximum: 50 },
                    gain: { type: 'number', minimum: 0, maximum: 1 },
                    enabled: { type: 'boolean' },
                  },
                },
                filter: {
                  type: 'object',
                  properties: {
                    option: { type: 'string', enum: ['optionA', 'optionB', 'bandpass'] },
                    cutoff: { type: 'number', minimum: 20, maximum: 20000 },
                    resonance: { type: 'number', minimum: 0.5, maximum: 24 },
                    envAmount: { type: 'number', minimum: -8000, maximum: 8000 },
                    keyTrack: { type: 'number', minimum: 0, maximum: 1 },
                  },
                },
                ampEnv: {
                  type: 'object',
                  properties: {
                    attack: { type: 'number', minimum: 0.001, maximum: 5 },
                    decay: { type: 'number', minimum: 0.01, maximum: 5 },
                    sustain: { type: 'number', minimum: 0, maximum: 1 },
                    release: { type: 'number', minimum: 0.01, maximum: 10 },
                  },
                },
                filterEnv: {
                  type: 'object',
                  properties: {
                    attack: { type: 'number', minimum: 0.001, maximum: 5 },
                    decay: { type: 'number', minimum: 0.01, maximum: 5 },
                    sustain: { type: 'number', minimum: 0, maximum: 1 },
                    release: { type: 'number', minimum: 0.01, maximum: 10 },
                  },
                },
                lfo: {
                  type: 'object',
                  properties: {
                    type: { type: 'string', enum: ['sine', 'triangle', 'sawtooth', 'square'] },
                    rate: { type: 'number', minimum: 0.1, maximum: 25 },
                    depth: { type: 'number', minimum: 0, maximum: 1 },
                    target: { type: 'string', enum: ['filter', 'pitch', 'amp'] },
                    enabled: { type: 'boolean' },
                  },
                },
                effects: {
                  type: 'object',
                  properties: {
                    distortion: {
                      type: 'object',
                      properties: {
                        enabled: { type: 'boolean' },
                        drive: { type: 'number', minimum: 0, maximum: 100 },
                        mix: { type: 'number', minimum: 0, maximum: 1 },
                      },
                    },
                    delay: {
                      type: 'object',
                      properties: {
                        enabled: { type: 'boolean' },
                        time: { type: 'number', minimum: 0.02, maximum: 1.5 },
                        feedback: { type: 'number', minimum: 0, maximum: 0.9 },
                        mix: { type: 'number', minimum: 0, maximum: 1 },
                      },
                    },
                    reverb: {
                      type: 'object',
                      properties: {
                        enabled: { type: 'boolean' },
                        decay: { type: 'number', minimum: 0.1, maximum: 8 },
                        mix: { type: 'number', minimum: 0, maximum: 1 },
                      },
                    },
                  },
                },
              },
            },
            handler: (args = {}) => {
              const patch = args.params && typeof args.params === 'object' ? args.params : args;
              const prevDecay = state.params.effects.reverb.decay;
              if (patch.sequencerEnabled !== undefined) {
                state.sequencerEnabled = Boolean(patch.sequencerEnabled);
              }
              const { sequencerEnabled: _ignore, ...audioPatch } = patch;
              mergeDeep(state.params, audioPatch);
              state.currentPresetIndex = -1;
              syncAudioNodesFromParams(Math.abs(prevDecay - state.params.effects.reverb.decay) > 0.05);
              renderUI();
              return { ok: true, params: cloneDeep(state.params) };
            },
          },
          {
            name: 'note_on',
            description: 'Trigger a live MIDI note on AURORA-X.',
            inputSchema: {
              type: 'object',
              properties: {
                note: { type: 'integer', minimum: 0, maximum: 127 },
                velocity: { type: 'number', minimum: 0.05, maximum: 1.0, default: 0.85 },
              },
              required: ['note'],
            },
            handler: async ({ note, velocity = 0.85 }) => {
              if (ctx?.state === 'suspended') await ctx.resume().catch(() => {});
              noteOn(note, velocity);
              return { ok: true, note, velocity, activeVoices: activeVoices.size };
            },
          },
          {
            name: 'note_off',
            description: 'Release a sounding MIDI note on AURORA-X.',
            inputSchema: {
              type: 'object',
              properties: {
                note: { type: 'integer', minimum: 0, maximum: 127 },
              },
              required: ['note'],
            },
            handler: ({ note }) => {
              noteOff(note, false);
              return { ok: true, note, activeVoices: activeVoices.size };
            },
          },
          {
            name: 'play_sequence',
            description: 'Play a timed sequence or chord progression directly on AURORA-X.',
            inputSchema: {
              type: 'object',
              properties: {
                notes: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      note: { type: 'integer', minimum: 0, maximum: 127 },
                      velocity: { type: 'number', minimum: 0.05, maximum: 1.0 },
                      duration: { type: 'number', minimum: 0.02, maximum: 15 },
                      time: { type: 'number', minimum: 0 },
                    },
                    required: ['note'],
                  },
                },
              },
              required: ['notes'],
            },
            handler: async ({ notes = [] }) => {
              if (!Array.isArray(notes)) throw new Error('notes must be an array.');
              if (notes.length > MAX_SEQUENCE_NOTES) {
                throw new Error(`Sequence exceeds maximum length (${MAX_SEQUENCE_NOTES} notes).`);
              }
              if (ctx?.state === 'suspended') await ctx.resume().catch(() => {});
              const baseTime = ctx.currentTime + 0.02;
              let cursor = 0;
              for (const item of notes) {
                const startOffset = item.time !== undefined ? Math.max(0, item.time) : cursor;
                const dur = clamp(item.duration ?? 0.35, 0.03, 15);
                const vel = clamp(item.velocity ?? 0.85, 0.05, 1.0);
                noteOn(item.note, vel, baseTime + startOffset);
                noteOff(item.note, false, baseTime + startOffset + dur);
                if (item.time === undefined) cursor += dur + 0.02;
              }
              return { ok: true, scheduledNotes: notes.length };
            },
          },
          {
            name: 'set_pattern',
            description: 'Program the clock-synced 16-step rack sequencer on AURORA-X (indices 0-15).',
            inputSchema: {
              type: 'object',
              properties: {
                steps: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      index: { type: 'integer', minimum: 0, maximum: 15 },
                      active: { type: 'boolean' },
                      note: { type: 'integer', minimum: 24, maximum: 96 },
                      velocity: { type: 'number', minimum: 0.1, maximum: 1.0 },
                      gate: { type: 'number', minimum: 0.1, maximum: 2.0 },
                    },
                    required: ['index', 'active'],
                  },
                },
              },
              required: ['steps'],
            },
            handler: ({ steps = [] }) => {
              let updated = 0;
              for (const s of steps) {
                const idx = Number(s.index);
                if (!Number.isInteger(idx) || idx < 0 || idx >= 16) continue;
                state.steps[idx] = {
                  active: Boolean(s.active),
                  note: s.note !== undefined ? clamp(Number(s.note), 24, 96) : state.steps[idx].note,
                  vel: s.velocity !== undefined ? clamp(Number(s.velocity), 0.1, 1.0) : state.steps[idx].vel,
                  gate: s.gate !== undefined ? clamp(Number(s.gate), 0.1, 2.0) : state.steps[idx].gate,
                };
                updated++;
              }
              state.sequencerEnabled = true;
              renderUI();
              return { ok: true, updatedSteps: updated };
            },
          },
          {
            name: 'clear_pattern',
            description: 'Clear all 16 steps of the AURORA-X rack sequencer.',
            inputSchema: { type: 'object', properties: {} },
            handler: () => {
              state.steps.forEach((s) => {
                s.active = false;
              });
              renderUI();
              return { ok: true };
            },
          },
          {
            name: 'list_presets',
            description: 'List all 8 built-in AURORA-X factory presets with index and category.',
            inputSchema: { type: 'object', properties: {} },
            annotations: { readOnlyHint: true },
            handler: () => ({
              currentPresetIndex: state.currentPresetIndex,
              presets: AURORA_FACTORY_PRESETS.map((p, index) => ({
                index,
                name: p.name,
                category: p.category,
              })),
            }),
          },
          {
            name: 'load_preset',
            description: 'Load an AURORA-X factory preset by index (0-7) or substring name.',
            inputSchema: {
              type: 'object',
              properties: {
                index: { type: 'integer', minimum: 0, maximum: AURORA_FACTORY_PRESETS.length - 1 },
                name: { type: 'string' },
              },
            },
            handler: ({ index, name } = {}) => {
              let target = -1;
              if (typeof index === 'number' && index >= 0 && index < AURORA_FACTORY_PRESETS.length) {
                target = index;
              } else if (typeof name === 'string') {
                const q = name.toLowerCase().trim();
                target = AURORA_FACTORY_PRESETS.findIndex((p) => p.name.toLowerCase().includes(q));
              }
              if (target === -1) {
                throw new Error(`AURORA-X preset not found: ${JSON.stringify({ index, name })}`);
              }
              applyPreset(target);
              return { ok: true, loadedIndex: target, name: AURORA_FACTORY_PRESETS[target].name };
            },
          },
          {
            name: 'randomize_patch',
            description: 'Generate a randomized AURORA-X patch across oscillators, filter, envelopes, and LFO.',
            inputSchema: { type: 'object', properties: {} },
            handler: () => {
              randomizePatch();
              return { ok: true, params: cloneDeep(state.params) };
            },
          },
          {
            name: 'snapshot',
            description: 'Capture the AURORA-X CRT visualizer canvas as a PNG data URL.',
            inputSchema: { type: 'object', properties: {} },
            annotations: { readOnlyHint: true },
            handler: () => {
              if (!scopeCanvas || typeof scopeCanvas.toDataURL !== 'function') {
                throw new Error('Visualizer canvas unavailable');
              }
              return {
                ok: true,
                mimeType: 'image/png',
                width: scopeCanvas.width,
                height: scopeCanvas.height,
                dataUrl: scopeCanvas.toDataURL('image/png'),
              };
            },
          },
        ];
      },

      dispose() {
        if (scopeRafId !== null) {
          cancelAnimationFrame(scopeRafId);
          scopeRafId = null;
        }
        for (const tId of scheduledTimeouts) clearTimeout(tId);
        scheduledTimeouts.clear();
        allNotesOff();
        for (const k of allKnobs) k.destroy();
        allKnobs = [];
        try {
          lfoNode?.stop();
          lfoNode?.disconnect();
          lfoGain?.disconnect();
          fxInput?.disconnect();
          fxOutput?.disconnect();
          dryGain?.disconnect();
          distortionNode?.disconnect();
          distortionGain?.disconnect();
          delayNodeL?.disconnect();
          delayNodeR?.disconnect();
          delayFeedbackL?.disconnect();
          delayFeedbackR?.disconnect();
          delayDamp?.disconnect();
          delayMerger?.disconnect();
          delayGain?.disconnect();
          convolver?.disconnect();
          reverbGain?.disconnect();
          analyser?.disconnect();
        } catch {
          // ignore
        }
        if (container) container.innerHTML = '';
      },
    };
  },
};
