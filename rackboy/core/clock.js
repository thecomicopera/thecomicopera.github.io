/**
 * @fileoverview Master Lookahead Sequencer Clock.
 *
 * Single source of truth for BPM (40-240), Swing (50%-75%), Play/Stop state,
 * and 16th-note step scheduling (0-31 cycle) using requestAnimationFrame +
 * Web Audio currentTime lookahead (~100ms) with a background safety timer.
 */

import { clamp } from './instrument-contract.js';

export const SUPPORTED_TIME_SIGNATURES = [
  { id: '4/4', num: 4, den: 4 },
  { id: '3/4', num: 3, den: 4 },
  { id: '5/4', num: 5, den: 4 },
  { id: '6/8', num: 6, den: 8 },
  { id: '7/8', num: 7, den: 8 },
  { id: '12/8', num: 12, den: 8 },
];

export class MasterClock {
  /**
   * @param {import('./engine.js').AudioEngine} engine
   */
  constructor(engine) {
    this.engine = engine;
    this.bpm = 94;
    this.swing = 54; // 50% (straight) to 75% (heavy dotted shuffle)
    this.timeSignature = { num: 4, den: 4 };
    this.isPlaying = false;
    this.lookaheadSec = 0.1;

    this._totalSteps = 0; // Monotonic 16th-note step counter
    this._sceneStepOffset = 0; // Resettable step anchor for clean Bank A alignment on scene switch
    this._songBeat = 0; // Continuous quarter-note beat counter (0, 0.25, 0.5, ...)
    this._nextStepTime = 0;
    this._visualAnchor = { beat: 0, time: 0, beatDuration: 60 / 94 };
    this._rafId = null;
    this._bgTimerId = null;

    /** @type {Array<{ step: number, sceneStep: number, stepInBar: number, bar: number, beat: number, subStep: number, beatPos: number, beatDuration: number, time: number }>} */
    this._visualQueue = [];
    this._lastVisualStep = -1;

    /** @type {Set<(bar: number, songBeat: number, time: number, ctx: any) => void>} */
    this._barBoundaryListeners = new Set();
    /** @type {Set<(stepIndex: number, time: number, ctx: any) => void>} */
    this._stepListeners = new Set();
    /** @type {Set<(startBeat: number, endBeat: number, beatToTime: (beat: number) => number, ctx: any) => void>} */
    this._beatWindowListeners = new Set();
    /** @type {Set<(stepIndex: number, bar: number) => void>} */
    this._visualListeners = new Set();
    /** @type {Set<(state: { isPlaying: boolean, bpm: number, swing: number }) => void>} */
    this._transportListeners = new Set();
    /** @type {Set<() => void>} */
    this._stopListeners = new Set();

    /** @type {number[]} */
    this._tapTimes = [];
  }

  onStep(fn) {
    this._stepListeners.add(fn);
    return () => this._stepListeners.delete(fn);
  }

  /**
   * Fires right BEFORE `onStep` and `onBeatWindow` on beat 1 of every bar,
   * enabling sample-accurate Scene Arranger transitions without losing beat 1.
   */
  onBarBoundary(fn) {
    this._barBoundaryListeners.add(fn);
    return () => this._barBoundaryListeners.delete(fn);
  }

  /**
   * Re-anchors the scene-relative step counter to 0 at the current lookahead tick.
   */
  resetSceneStepPhase() {
    this._sceneStepOffset = this._totalSteps;
  }

  /**
   * Subscribe to continuous beat lookahead slices `[startBeat, endBeat)` with
   * a swing-aware `beatToTime(beat)` converter for Piano Roll / MIDI clip playback.
   */
  onBeatWindow(fn) {
    this._beatWindowListeners.add(fn);
    return () => this._beatWindowListeners.delete(fn);
  }

  onStop(fn) {
    this._stopListeners.add(fn);
    return () => this._stopListeners.delete(fn);
  }

  /**
   * Smooth interpolated beat position for 60fps Piano Roll playhead rendering.
   * Returns -1 when stopped.
   */
  getPlayheadBeat() {
    if (!this.isPlaying || !this.engine.ctx) return -1;
    const elapsed = this.engine.ctx.currentTime - this._visualAnchor.time;
    return Math.max(0, this._visualAnchor.beat + elapsed / this._visualAnchor.beatDuration);
  }

  onVisualStep(fn) {
    this._visualListeners.add(fn);
    return () => this._visualListeners.delete(fn);
  }

  onTransportChange(fn) {
    this._transportListeners.add(fn);
    return () => this._transportListeners.delete(fn);
  }

  get unitBeats() {
    return 4 / this.timeSignature.den;
  }

  get beatsPerBar() {
    return this.timeSignature.num * this.unitBeats;
  }

  get stepsPerBar() {
    return Math.round(this.beatsPerBar * 4);
  }

  get timeSignatureString() {
    return `${this.timeSignature.num}/${this.timeSignature.den}`;
  }

  getState() {
    return {
      isPlaying: this.isPlaying,
      bpm: this.bpm,
      swing: this.swing,
      timeSignature: this.timeSignatureString,
      beatsPerBar: this.beatsPerBar,
      stepsPerBar: this.stepsPerBar,
      currentStep: this._lastVisualStep >= 0 ? this._lastVisualStep : 0,
    };
  }

  /**
   * Set master time signature from string ("3/4", "7/8") or `{ num, den }`.
   * @param {string | { num: number, den: number }} sig
   */
  setTimeSignature(sig) {
    let num = 4;
    let den = 4;
    if (typeof sig === 'string') {
      const m = /^(\d+)\s*\/\s*(\d+)$/.exec(sig.trim());
      if (!m) throw new Error(`Invalid time signature "${sig}". Expected format like "4/4", "3/4", "6/8", "7/8".`);
      num = parseInt(m[1], 10);
      den = parseInt(m[2], 10);
    } else if (sig && typeof sig === 'object') {
      num = parseInt(sig.num, 10);
      den = parseInt(sig.den, 10);
    }
    if (!Number.isInteger(num) || num < 1 || num > 16 || (den !== 4 && den !== 8)) {
      throw new Error(`Unsupported time signature "${num}/${den}". Supported denominators: 4 or 8, numerator 1-16.`);
    }
    if (num === this.timeSignature.num && den === this.timeSignature.den) {
      return this.timeSignatureString;
    }
    this.timeSignature = { num, den };
    this._emitTransport();
    return this.timeSignatureString;
  }

  setBpm(bpm) {
    const next = Math.round(clamp(Number(bpm), 40, 240) * 10) / 10;
    if (next === this.bpm) return this.bpm;
    this.bpm = next;
    this.engine.setBpm(this.bpm);
    this._emitTransport();
    return this.bpm;
  }

  setSwing(swing) {
    const next = Math.round(clamp(Number(swing), 50, 75));
    if (next === this.swing) return this.swing;
    this.swing = next;
    this._emitTransport();
    return this.swing;
  }

  tapTempo() {
    const now = performance.now();
    if (this._tapTimes.length > 0 && now - this._tapTimes[this._tapTimes.length - 1] > 2500) {
      this._tapTimes = [];
    }
    this._tapTimes.push(now);
    if (this._tapTimes.length > 5) {
      this._tapTimes.shift();
    }
    if (this._tapTimes.length >= 2) {
      let total = 0;
      for (let i = 1; i < this._tapTimes.length; i++) {
        total += this._tapTimes[i] - this._tapTimes[i - 1];
      }
      const avgMs = total / (this._tapTimes.length - 1);
      if (avgMs > 0) {
        const bpm = Math.round(clamp(60000 / avgMs, 40, 240));
        this.setBpm(bpm);
      }
    }
    return this.bpm;
  }

  async play() {
    if (this.isPlaying) return;
    const ctx = await this.engine.unlock();
    this.engine.setBpm(this.bpm);

    this.isPlaying = true;
    this._totalSteps = 0;
    this._sceneStepOffset = 0;
    this._songBeat = 0;
    this._visualQueue = [];
    this._lastVisualStep = -1;
    this._nextStepTime = ctx.currentTime + 0.035;
    this._visualAnchor = { beat: 0, time: this._nextStepTime, beatDuration: 60 / this.bpm };

    this._emitTransport();
    this._scheduleLoop();

    // Background fallback timer keeps audio tight if rAF throttles in hidden tab
    if (!this._bgTimerId) {
      this._bgTimerId = window.setInterval(() => {
        if (this.isPlaying) this._scheduleAhead();
      }, 25);
    }
  }

  stop() {
    if (!this.isPlaying) return;
    this.isPlaying = false;
    if (this._rafId !== null) {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
    if (this._bgTimerId !== null) {
      clearInterval(this._bgTimerId);
      this._bgTimerId = null;
    }
    this._visualQueue = [];
    this._lastVisualStep = -1;
    this._totalSteps = 0;
    this._sceneStepOffset = 0;
    this._songBeat = 0;
    for (const fn of this._stopListeners) {
      try {
        fn();
      } catch (err) {
        console.error('[MasterClock] onStop listener error:', err);
      }
    }
    this._emitVisual(-1, 0, 1, 1);
    this._emitTransport();
  }

  async toggle() {
    if (this.isPlaying) {
      this.stop();
    } else {
      await this.play();
    }
    return this.isPlaying;
  }

  _scheduleLoop = () => {
    if (!this.isPlaying) return;
    this._scheduleAhead();
    this._drainVisualQueue();
    this._rafId = requestAnimationFrame(this._scheduleLoop);
  };

  _scheduleAhead() {
    const ctx = this.engine.ctx;
    if (!ctx || !this.isPlaying) return;

    const now = ctx.currentTime;
    // Recover gracefully if tab was frozen for a long period
    if (this._nextStepTime < now - 0.25) {
      this._nextStepTime = now + 0.025;
    }

    while (this._nextStepTime < now + this.lookaheadSec) {
      const step = this._totalSteps;
      const stepsPerBar = this.stepsPerBar;
      const unitBeats = this.unitBeats;
      const stepsPerUnit = Math.max(1, Math.round(unitBeats * 4));
      const stepInBar = step % stepsPerBar;

      const beatDuration = 60 / this.bpm;
      const stepDuration = beatDuration / 4;
      const pairDuration = stepDuration * 2;
      // Delay odd 16th steps according to swing (50% = 0 offset, 66.7% = triplet, 75% = dotted)
      const swingOffset = step % 2 === 1 ? ((this.swing - 50) / 100) * pairDuration : 0;
      const scheduledTime = this._nextStepTime + swingOffset;

      const windowStartBeat = this._songBeat;
      const windowEndBeat = this._songBeat + 0.25;
      const sliceBaseTime = this._nextStepTime;
      const swingDepthSec = ((this.swing - 50) / 100) * pairDuration;

      const beatToTime = (beat) => {
        const linear = sliceBaseTime + (beat - windowStartBeat) * beatDuration;
        // Smooth triangular swing curve peaking on odd 16ths (0.25, 0.75, ...)
        const mod = ((beat % 0.5) + 0.5) % 0.5;
        const swingFactor = mod <= 0.25 ? mod / 0.25 : (0.5 - mod) / 0.25;
        return linear + swingFactor * swingDepthSec;
      };

      const bar = Math.floor(step / stepsPerBar) + 1;
      const beat = Math.floor(stepInBar / stepsPerUnit) + 1;
      const subStep = (stepInBar % stepsPerUnit) + 1;

      const stepCtx = {
        bpm: this.bpm,
        swing: this.swing,
        timeSignature: { ...this.timeSignature },
        beatsPerBar: this.beatsPerBar,
        stepsPerBar,
        stepInBar,
        unitBeats,
        beatDuration,
        stepDuration,
        bar,
        beat,
        sixteenth: subStep,
      };

      // Pre-dispatch bar boundary hook (e.g., Scene Arranger transitions) BEFORE notes fire
      if (stepInBar === 0) {
        for (const barListener of this._barBoundaryListeners) {
          try {
            barListener(bar, windowStartBeat, scheduledTime, stepCtx);
          } catch (err) {
            console.error('[MasterClock] onBarBoundary error:', err);
          }
        }
      }

      const sceneStep = Math.max(0, step - this._sceneStepOffset);

      for (const listener of this._stepListeners) {
        try {
          listener(sceneStep, scheduledTime, stepCtx);
        } catch (err) {
          console.error('[MasterClock] Instrument onStep error:', err);
        }
      }

      for (const bwListener of this._beatWindowListeners) {
        try {
          bwListener(windowStartBeat, windowEndBeat, beatToTime, stepCtx);
        } catch (err) {
          console.error('[MasterClock] Beat window listener error:', err);
        }
      }

      this._visualQueue.push({
        step,
        sceneStep,
        stepInBar,
        bar,
        beat,
        subStep,
        beatPos: windowStartBeat,
        beatDuration,
        time: scheduledTime,
      });

      this._nextStepTime += stepDuration;
      this._songBeat += 0.25;
      this._totalSteps += 1;
    }
  }

  _drainVisualQueue() {
    const ctx = this.engine.ctx;
    if (!ctx || this._visualQueue.length === 0) return;
    const now = ctx.currentTime;
    let latest = null;

    while (this._visualQueue.length > 0 && this._visualQueue[0].time <= now + 0.012) {
      latest = this._visualQueue.shift();
    }

    if (latest && latest.step !== this._lastVisualStep) {
      this._lastVisualStep = latest.step;
      this._visualAnchor = {
        beat: latest.beatPos,
        time: latest.time,
        beatDuration: latest.beatDuration,
      };
      this._emitVisual(latest.sceneStep, latest.bar, latest.beat, latest.stepInBar + 1);
    }
  }

  _emitVisual(step, bar, beat = 1, stepInBar = 1) {
    for (const fn of this._visualListeners) {
      try {
        fn(step, bar, beat, stepInBar);
      } catch (err) {
        console.error('[MasterClock] Visual listener error:', err);
      }
    }
  }

  _emitTransport() {
    const snapshot = this.getState();
    for (const fn of this._transportListeners) {
      try {
        fn(snapshot);
      } catch (err) {
        console.error('[MasterClock] Transport listener error:', err);
      }
    }
  }
}
