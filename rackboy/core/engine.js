/**
 * @fileoverview Core AudioContext, Master Bus, Channel Strips, and Shared FX.
 *
 * Provides:
 * - Lazy AudioContext creation & autoplay unlock on first user gesture
 * - Per-instrument channel strips with volume, mute/solo, reverb & delay sends
 * - Shared synthetic impulse-response Reverb send bus
 * - Shared stereo ping-pong feedback Delay send bus (BPM-syncable)
 * - Master bus soft saturation/drive, DynamicsCompressor limiter, and peak analyser
 */

import { clamp } from './instrument-contract.js';

/**
 * Generates a warm stereo synthetic plate/room impulse response.
 * @param {AudioContext} ctx
 * @param {number} durationSec
 * @param {number} decayPower
 * @returns {AudioBuffer}
 */
function createReverbImpulse(ctx, durationSec = 2.1, decayPower = 2.8) {
  const sampleRate = ctx.sampleRate;
  const length = Math.max(1, Math.floor(sampleRate * durationSec));
  const buffer = ctx.createBuffer(2, length, sampleRate);
  const preDelaySamples = Math.floor(sampleRate * 0.012);

  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    let lp = 0;
    const damp = ch === 0 ? 0.28 : 0.25;
    for (let i = 0; i < length; i++) {
      if (i < preDelaySamples) {
        data[i] = 0;
        continue;
      }
      const t = (i - preDelaySamples) / (length - preDelaySamples);
      const env = Math.pow(1 - t, decayPower);
      const white = Math.random() * 2 - 1;
      // Progressive lowpass damping for natural hardware-reverb tail
      lp = lp + (white - lp) * (1 - damp * (0.4 + 0.6 * t));
      data[i] = lp * env * 0.65;
    }
  }
  return buffer;
}

/**
 * Generates a smooth soft-clip saturation curve for the master drive stage.
 * @param {number} amount - 0 (clean) to 1 (warm saturation)
 * @returns {Float32Array}
 */
function createDriveCurve(amount) {
  const samples = 1024;
  const curve = new Float32Array(samples);
  const drive = 1 + clamp(amount, 0, 1) * 7;
  const norm = Math.tanh(drive);

  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / (samples - 1) - 1;
    if (amount <= 0.001) {
      curve[i] = x;
    } else {
      curve[i] = Math.tanh(x * drive) / norm;
    }
  }
  return curve;
}

export class AudioEngine {
  constructor() {
    /** @type {AudioContext | null} */
    this.ctx = null;
    this._initialized = false;
    this._bpm = 94;

    this.state = {
      masterVolume: 0.85,
      reverbReturn: 0.42,
      reverbDecay: 2.1,
      reverbDamp: 4800,
      delayReturn: 0.35,
      delayFeedback: 0.38,
      delayDivision: 0.75, // 0.75 = dotted 8th (3/16), 0.5 = 1/8, 1.0 = 1/4
      masterDrive: 0.12,
      limiterThreshold: -4,
    };

    /** @type {Map<string, { input: GainNode, fader: GainNode, reverbSendGain: GainNode, delaySendGain: GainNode, params: { volume: number, mute: boolean, solo: boolean, reverbSend: number, delaySend: number } }>} */
    this._channels = new Map();
    this._meterData = new Float32Array(256);

    this._installUnlockListeners();
  }

  _installUnlockListeners() {
    const unlockHandler = () => {
      this.unlock().catch(() => {});
    };
    const opts = { passive: true };
    window.addEventListener('pointerdown', unlockHandler, opts);
    window.addEventListener('keydown', unlockHandler, opts);
    window.addEventListener('touchstart', unlockHandler, opts);
  }

  /**
   * Ensures the AudioContext and master bus graph exist.
   * Safe to call before user gesture (context will start suspended until unlock).
   */
  init() {
    if (this._initialized && this.ctx) return this.ctx;

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AudioCtx({ latencyHint: 'interactive' });

    // Master summing node
    this.masterInput = this.ctx.createGain();
    this.masterInput.gain.value = 1.0;

    // Master Drive (warm soft-clip waveshaper)
    this.driveShaper = this.ctx.createWaveShaper();
    this.driveShaper.oversample = '2x';
    this.driveShaper.curve = createDriveCurve(this.state.masterDrive);

    // Master Limiter / Glue Compressor
    this.limiter = this.ctx.createDynamicsCompressor();
    this.limiter.threshold.value = this.state.limiterThreshold;
    this.limiter.knee.value = 6;
    this.limiter.ratio.value = 12;
    this.limiter.attack.value = 0.003;
    this.limiter.release.value = 0.14;

    // Master Output Gain
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.state.masterVolume;

    // Analyser for hardware LED VU meter
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 256;
    this.analyser.smoothingTimeConstant = 0.65;

    // Wire Master Chain
    this.masterInput.connect(this.driveShaper);
    this.driveShaper.connect(this.limiter);
    this.limiter.connect(this.masterGain);
    this.masterGain.connect(this.analyser);
    this.analyser.connect(this.ctx.destination);

    // === Shared Reverb Send Bus ===
    this.reverbSend = this.ctx.createGain();
    this.reverbSend.gain.value = 1.0;

    this.reverbConvolver = this.ctx.createConvolver();
    this.reverbConvolver.buffer = createReverbImpulse(this.ctx, this.state.reverbDecay, 2.8);

    this.reverbFilter = this.ctx.createBiquadFilter();
    this.reverbFilter.type = 'lowpass';
    this.reverbFilter.frequency.value = this.state.reverbDamp;

    this.reverbReturnGain = this.ctx.createGain();
    this.reverbReturnGain.gain.value = this.state.reverbReturn;

    this.reverbSend.connect(this.reverbConvolver);
    this.reverbConvolver.connect(this.reverbFilter);
    this.reverbFilter.connect(this.reverbReturnGain);
    this.reverbReturnGain.connect(this.masterInput);

    // === Shared Stereo Ping-Pong Delay Send Bus ===
    this.delaySend = this.ctx.createGain();
    this.delaySend.gain.value = 1.0;

    this.delayFilter = this.ctx.createBiquadFilter();
    this.delayFilter.type = 'bandpass';
    this.delayFilter.frequency.value = 1800;
    this.delayFilter.Q.value = 0.55;

    this.delayLeft = this.ctx.createDelay(2.0);
    this.delayRight = this.ctx.createDelay(2.0);

    this.delayFeedbackL = this.ctx.createGain();
    this.delayFeedbackR = this.ctx.createGain();
    this.delayFeedbackL.gain.value = this.state.delayFeedback;
    this.delayFeedbackR.gain.value = this.state.delayFeedback;

    this.delayMerger = this.ctx.createChannelMerger(2);
    this.delayReturnGain = this.ctx.createGain();
    this.delayReturnGain.gain.value = this.state.delayReturn;

    // Ping-pong topology: input -> filter -> L -> R -> L
    this.delaySend.connect(this.delayFilter);
    this.delayFilter.connect(this.delayLeft);
    this.delayLeft.connect(this.delayFeedbackL);
    this.delayFeedbackL.connect(this.delayRight);
    this.delayRight.connect(this.delayFeedbackR);
    this.delayFeedbackR.connect(this.delayLeft);

    this.delayLeft.connect(this.delayMerger, 0, 0);
    this.delayRight.connect(this.delayMerger, 0, 1);
    this.delayMerger.connect(this.delayReturnGain);
    this.delayReturnGain.connect(this.masterInput);

    this._updateDelayTime();
    this._initialized = true;
    return this.ctx;
  }

  /**
   * Unlocks/resumes the AudioContext.
   */
  async unlock() {
    this.init();
    if (this.ctx && this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }
    return this.ctx;
  }

  /**
   * Keeps BPM-synced delay times locked to the master clock.
   * @param {number} bpm
   */
  setBpm(bpm) {
    this._bpm = clamp(bpm, 40, 240);
    this._updateDelayTime();
  }

  _updateDelayTime() {
    if (!this.ctx || !this.delayLeft || !this.delayRight) return;
    const beatSec = 60 / this._bpm;
    const timeL = clamp(beatSec * this.state.delayDivision, 0.04, 1.8);
    // Subtle stereo offset for classic width
    const timeR = clamp(timeL * 0.992, 0.04, 1.8);
    const now = this.ctx.currentTime;
    this.delayLeft.delayTime.setTargetAtTime(timeL, now, 0.03);
    this.delayRight.delayTime.setTargetAtTime(timeR, now, 0.03);
  }

  /**
   * Creates an isolated mixer channel strip for a racked instrument.
   * @param {string} id
   * @param {Partial<{ volume: number, mute: boolean, solo: boolean, reverbSend: number, delaySend: number }>} [initial]
   */
  createChannelStrip(id, initial = {}) {
    this.init();
    const params = {
      volume: clamp(initial.volume ?? 0.85, 0, 1.25),
      mute: Boolean(initial.mute),
      solo: Boolean(initial.solo),
      reverbSend: clamp(initial.reverbSend ?? 0.15, 0, 1),
      delaySend: clamp(initial.delaySend ?? 0.08, 0, 1),
    };

    const input = this.ctx.createGain();
    input.gain.value = 1.0;

    const fader = this.ctx.createGain();
    const reverbSendGain = this.ctx.createGain();
    const delaySendGain = this.ctx.createGain();

    input.connect(fader);
    fader.connect(this.masterInput);

    // Post-fader FX sends so muting/soloing or lowering fader respects sends
    fader.connect(reverbSendGain);
    reverbSendGain.connect(this.reverbSend);

    fader.connect(delaySendGain);
    delaySendGain.connect(this.delaySend);

    const strip = { input, fader, reverbSendGain, delaySendGain, params };
    this._channels.set(id, strip);
    this._applyChannelGains();
    return strip;
  }

  /**
   * Update mixer parameters for an instrument channel strip.
   * @param {string} id
   * @param {Partial<{ volume: number, mute: boolean, solo: boolean, reverbSend: number, delaySend: number }>} patch
   */
  updateChannel(id, patch) {
    const strip = this._channels.get(id);
    if (!strip) return null;

    if (patch.volume !== undefined) strip.params.volume = clamp(Number(patch.volume), 0, 1.25);
    if (patch.mute !== undefined) strip.params.mute = Boolean(patch.mute);
    if (patch.solo !== undefined) strip.params.solo = Boolean(patch.solo);
    if (patch.reverbSend !== undefined) strip.params.reverbSend = clamp(Number(patch.reverbSend), 0, 1);
    if (patch.delaySend !== undefined) strip.params.delaySend = clamp(Number(patch.delaySend), 0, 1);

    this._applyChannelGains();
    return { ...strip.params };
  }

  /**
   * Remove and disconnect a channel strip.
   * @param {string} id
   */
  removeChannelStrip(id) {
    const strip = this._channels.get(id);
    if (!strip) return;
    try {
      strip.input.disconnect();
      strip.fader.disconnect();
      strip.reverbSendGain.disconnect();
      strip.delaySendGain.disconnect();
    } catch {
      // Ignore already disconnected nodes
    }
    this._channels.delete(id);
    this._applyChannelGains();
  }

  _applyChannelGains() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    let anySolo = false;
    for (const strip of this._channels.values()) {
      if (strip.params.solo) {
        anySolo = true;
        break;
      }
    }

    for (const strip of this._channels.values()) {
      const audible = anySolo ? strip.params.solo && !strip.params.mute : !strip.params.mute;
      const gainVal = audible ? strip.params.volume : 0;
      strip.fader.gain.setTargetAtTime(gainVal, now, 0.012);
      strip.reverbSendGain.gain.setTargetAtTime(strip.params.reverbSend, now, 0.015);
      strip.delaySendGain.gain.setTargetAtTime(strip.params.delaySend, now, 0.015);
    }
  }

  /**
   * Update master mixer / shared FX parameters.
   * @param {Partial<typeof this.state>} patch
   */
  setMasterState(patch) {
    this.init();
    const now = this.ctx.currentTime;

    if (patch.masterVolume !== undefined) {
      this.state.masterVolume = clamp(Number(patch.masterVolume), 0, 1.25);
      this.masterGain.gain.setTargetAtTime(this.state.masterVolume, now, 0.015);
    }
    if (patch.reverbReturn !== undefined) {
      this.state.reverbReturn = clamp(Number(patch.reverbReturn), 0, 1.2);
      this.reverbReturnGain.gain.setTargetAtTime(this.state.reverbReturn, now, 0.02);
    }
    if (patch.reverbDecay !== undefined) {
      const nextDecay = clamp(Number(patch.reverbDecay), 0.4, 5.0);
      if (Math.abs(nextDecay - this.state.reverbDecay) > 0.05) {
        this.state.reverbDecay = nextDecay;
        this.reverbConvolver.buffer = createReverbImpulse(this.ctx, this.state.reverbDecay, 2.8);
      }
    }
    if (patch.reverbDamp !== undefined) {
      this.state.reverbDamp = clamp(Number(patch.reverbDamp), 800, 14000);
      this.reverbFilter.frequency.setTargetAtTime(this.state.reverbDamp, now, 0.02);
    }
    if (patch.delayReturn !== undefined) {
      this.state.delayReturn = clamp(Number(patch.delayReturn), 0, 1.2);
      this.delayReturnGain.gain.setTargetAtTime(this.state.delayReturn, now, 0.02);
    }
    if (patch.delayFeedback !== undefined) {
      this.state.delayFeedback = clamp(Number(patch.delayFeedback), 0, 0.85);
      this.delayFeedbackL.gain.setTargetAtTime(this.state.delayFeedback, now, 0.02);
      this.delayFeedbackR.gain.setTargetAtTime(this.state.delayFeedback, now, 0.02);
    }
    if (patch.delayDivision !== undefined) {
      this.state.delayDivision = clamp(Number(patch.delayDivision), 0.25, 2.0);
      this._updateDelayTime();
    }
    if (patch.masterDrive !== undefined) {
      this.state.masterDrive = clamp(Number(patch.masterDrive), 0, 1);
      this.driveShaper.curve = createDriveCurve(this.state.masterDrive);
    }
    if (patch.limiterThreshold !== undefined) {
      this.state.limiterThreshold = clamp(Number(patch.limiterThreshold), -24, 0);
      this.limiter.threshold.setTargetAtTime(this.state.limiterThreshold, now, 0.02);
    }

    return { ...this.state };
  }

  getMasterState() {
    return { ...this.state };
  }

  /**
   * Returns current master peak level (0..1) and limiter gain reduction in dB.
   */
  getMeterData() {
    if (!this.analyser || !this.ctx || this.ctx.state !== 'running') {
      return { peak: 0, reduction: 0 };
    }
    this.analyser.getFloatTimeDomainData(this._meterData);
    let peak = 0;
    for (let i = 0; i < this._meterData.length; i++) {
      const abs = Math.abs(this._meterData[i]);
      if (abs > peak) peak = abs;
    }
    return {
      peak: clamp(peak, 0, 1),
      reduction: this.limiter ? Math.abs(this.limiter.reduction || 0) : 0,
    };
  }
}
