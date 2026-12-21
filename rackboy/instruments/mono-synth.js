/**
 * @fileoverview MS-01 Compact 16-Step Monophonic Subtractive Synth.
 *
 * Serves two roles in Iteration 1:
 * 1. A musical, compact single-row rack synth proving tight multi-instrument
 *    clock sync, shared FX send routing, and independent WebMCP control.
 * 2. A minimal, readable reference implementation of the Rack Instrument
 *    Contract (`core/instrument-contract.js`) for adapting external WebMCP
 *    synths (such as `synthWeb`) into the rack in later iterations.
 */

import { clamp, createRotaryKnob, midiToFreq, midiToNoteName } from '../core/instrument-contract.js';

const WAVEFORMS = [
  { id: 'sawtooth', label: 'SAW' },
  { id: 'square', label: 'SQR' },
  { id: 'triangle', label: 'TRI' },
  { id: 'sine', label: 'SIN' },
];

const SYNTH_PRESETS = {
  'dub-stabs': {
    label: 'Dub Pulse',
    waveform: 'sawtooth',
    octave: 0,
    cutoff: 920,
    resonance: 4.8,
    envMod: 2100,
    decay: 0.24,
    glide: 0.03,
    steps: [
      { active: true, note: 48, accent: true },
      { active: false, note: 48, accent: false },
      { active: false, note: 51, accent: false },
      { active: true, note: 51, accent: false },
      { active: false, note: 48, accent: false },
      { active: false, note: 55, accent: false },
      { active: true, note: 55, accent: false },
      { active: false, note: 53, accent: false },
      { active: false, note: 48, accent: false },
      { active: true, note: 53, accent: true },
      { active: false, note: 51, accent: false },
      { active: false, note: 48, accent: false },
      { active: true, note: 46, accent: false },
      { active: false, note: 48, accent: false },
      { active: true, note: 51, accent: false },
      { active: false, note: 48, accent: false },
    ],
  },
  'acid-line': {
    label: '303 Acid',
    waveform: 'sawtooth',
    octave: -1,
    cutoff: 480,
    resonance: 10.5,
    envMod: 3200,
    decay: 0.2,
    glide: 0.06,
    steps: [
      { active: true, note: 48, accent: true },
      { active: false, note: 48, accent: false },
      { active: true, note: 48, accent: false },
      { active: true, note: 60, accent: true },
      { active: false, note: 55, accent: false },
      { active: true, note: 51, accent: false },
      { active: true, note: 55, accent: true },
      { active: false, note: 48, accent: false },
      { active: true, note: 48, accent: false },
      { active: false, note: 53, accent: false },
      { active: true, note: 53, accent: true },
      { active: false, note: 51, accent: false },
      { active: true, note: 58, accent: false },
      { active: true, note: 55, accent: false },
      { active: true, note: 51, accent: true },
      { active: false, note: 48, accent: false },
    ],
  },
  'arp-lead': {
    label: 'Minor Arp',
    waveform: 'square',
    octave: 0,
    cutoff: 1400,
    resonance: 2.8,
    envMod: 1800,
    decay: 0.17,
    glide: 0.015,
    steps: [
      { active: true, note: 60, accent: true },
      { active: false, note: 63, accent: false },
      { active: true, note: 63, accent: false },
      { active: false, note: 67, accent: false },
      { active: true, note: 67, accent: false },
      { active: false, note: 70, accent: false },
      { active: true, note: 70, accent: true },
      { active: false, note: 67, accent: false },
      { active: true, note: 72, accent: false },
      { active: false, note: 70, accent: false },
      { active: true, note: 67, accent: false },
      { active: false, note: 63, accent: false },
      { active: true, note: 65, accent: true },
      { active: false, note: 63, accent: false },
      { active: true, note: 60, accent: false },
      { active: false, note: 58, accent: false },
    ],
  },
};

export const monoSynthInstrument = {
  meta: {
    type: 'mono-synth',
    displayName: 'MS-01 Mono Synth',
    defaultHeight: 165,
    shortPrefix: 'synth',
    accentColor: 'var(--olive)',
  },

  create() {
    let ctx = null;
    let context = null;
    let container = null;

    // Persistent monophonic voice nodes (zero garbage per step!)
    let osc = null;
    let filter = null;
    let vca = null;
    let lastFreq = midiToFreq(48);

    const initial = SYNTH_PRESETS['dub-stabs'];
    let state = {
      waveform: initial.waveform,
      octave: initial.octave,
      cutoff: initial.cutoff,
      resonance: initial.resonance,
      envMod: initial.envMod,
      decay: initial.decay,
      glide: initial.glide,
      syncToBar: true,
      steps: initial.steps.map((s) => ({ ...s })),
    };

    // UI refs
    let lcdEl = null;
    let waveButtons = new Map();
    let octaveLabelEl = null;
    let presetSelectEl = null;
    let syncBarBtn = null;
    let stepEls = [];
    let knobs = {};
    let currentPlayhead = -1;

    function updateLCD() {
      if (!lcdEl) return;
      const activeCount = state.steps.filter((s) => s.active).length;
      const octStr = state.octave > 0 ? `+${state.octave}` : `${state.octave}`;
      lcdEl.textContent = `${state.waveform.slice(0, 3).toUpperCase()}  OCT:${octStr}  CUT:${Math.round(state.cutoff)}Hz  STEPS:${activeCount}/16`;
    }

    function applyOscWaveform() {
      if (osc) osc.type = state.waveform;
    }

    function triggerNote(midiNote, time, accent = false, stepDuration = 0.16) {
      if (!ctx || !osc || !filter || !vca) return;
      const shiftedMidi = clamp(midiNote + state.octave * 12, 24, 96);
      const targetFreq = midiToFreq(shiftedMidi);

      // Pitch with optional portamento glide
      osc.frequency.cancelScheduledValues(time);
      if (state.glide > 0.004) {
        osc.frequency.setValueAtTime(lastFreq, time);
        osc.frequency.exponentialRampToValueAtTime(targetFreq, time + state.glide);
      } else {
        osc.frequency.setValueAtTime(targetFreq, time);
      }
      lastFreq = targetFreq;

      // Filter envelope
      const baseCut = clamp(state.cutoff, 80, 12000);
      const modAmt = clamp(state.envMod, 0, 8000) * (accent ? 1.4 : 1.0);
      const peakCut = clamp(baseCut + modAmt, 100, 16000);
      const decayTime = clamp(state.decay, 0.05, 1.2);
      const gate = Math.max(stepDuration * 0.85, decayTime);

      filter.Q.setValueAtTime(clamp(state.resonance * (accent ? 1.2 : 1.0), 0.5, 18), time);
      filter.frequency.cancelScheduledValues(time);
      filter.frequency.setValueAtTime(peakCut, time);
      filter.frequency.exponentialRampToValueAtTime(Math.max(60, baseCut), time + decayTime);

      // VCA envelope
      const peakAmp = accent ? 0.44 : 0.3;
      vca.gain.cancelScheduledValues(time);
      vca.gain.setValueAtTime(0.0005, time);
      vca.gain.linearRampToValueAtTime(peakAmp, time + 0.005);
      vca.gain.exponentialRampToValueAtTime(0.0005, time + gate);
    }

    function getEffectiveLength() {
      if (!state.syncToBar) return 16;
      const stepsPerBar = context?.getTransport?.()?.stepsPerBar || 16;
      return Math.min(16, Math.max(4, stepsPerBar));
    }

    function renderUI() {
      const effLen = getEffectiveLength();
      for (const [wId, btn] of waveButtons.entries()) {
        btn.classList.toggle('is-active', state.waveform === wId);
      }
      if (octaveLabelEl) {
        octaveLabelEl.textContent = `OCT ${state.octave > 0 ? `+${state.octave}` : state.octave}`;
      }
      if (syncBarBtn) {
        syncBarBtn.classList.toggle('is-active', Boolean(state.syncToBar));
        syncBarBtn.textContent = state.syncToBar ? `SYNC:${effLen}` : 'FREE:16';
      }
      if (knobs.cutoff) knobs.cutoff.setValue(state.cutoff, true);
      if (knobs.resonance) knobs.resonance.setValue(state.resonance, true);
      if (knobs.envMod) knobs.envMod.setValue(state.envMod, true);
      if (knobs.decay) knobs.decay.setValue(state.decay, true);
      if (knobs.glide) knobs.glide.setValue(state.glide, true);

      for (let i = 0; i < 16; i++) {
        const el = stepEls[i];
        const step = state.steps[i];
        if (!el || !step) continue;
        el.classList.toggle('is-active', step.active);
        el.classList.toggle('is-accent', step.active && Boolean(step.accent));
        el.classList.toggle('is-playhead', currentPlayhead === i);
        el.classList.toggle('is-out-of-meter', i >= effLen);
        const noteEl = el.querySelector('.ms01-step__note');
        if (noteEl) {
          noteEl.textContent = step.active ? midiToNoteName(step.note + state.octave * 12) : '---';
        }
      }
      updateLCD();
    }

    return {
      meta: monoSynthInstrument.meta,

      mount(containerEl, instContext) {
        container = containerEl;
        context = instContext;
        ctx = instContext.audioCtx;

        // Initialize continuous mono-synth voice graph
        osc = ctx.createOscillator();
        osc.type = state.waveform;
        osc.frequency.value = lastFreq;

        filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = state.cutoff;
        filter.Q.value = state.resonance;

        vca = ctx.createGain();
        vca.gain.value = 0.0001;

        osc.connect(filter);
        filter.connect(vca);
        vca.connect(instContext.outputNode);
        osc.start();

        // === Build Compact Single-Row Faceplate ===
        const panel = document.createElement('div');
        panel.className = 'ms01-panel';

        const controlsRow = document.createElement('div');
        controlsRow.className = 'ms01-controls-row';

        // Left: Mini LCD + Waveform + Octave + Preset
        const leftBlock = document.createElement('div');
        leftBlock.className = 'ms01-left-block';

        lcdEl = document.createElement('div');
        lcdEl.className = 'hw-lcd hw-lcd--teal ms01-lcd';

        const waveRow = document.createElement('div');
        waveRow.className = 'ms01-wave-row';
        for (const w of WAVEFORMS) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'hw-btn hw-btn--xs';
          btn.textContent = w.label;
          btn.addEventListener('click', () => {
            state.waveform = w.id;
            applyOscWaveform();
            renderUI();
            context.onStateChange();
          });
          waveButtons.set(w.id, btn);
          waveRow.appendChild(btn);
        }

        const octDown = document.createElement('button');
        octDown.type = 'button';
        octDown.className = 'hw-btn hw-btn--xs';
        octDown.textContent = '−';
        octDown.title = 'Octave down';
        octDown.addEventListener('click', () => {
          state.octave = clamp(state.octave - 1, -2, 2);
          renderUI();
          context.onStateChange();
        });

        octaveLabelEl = document.createElement('span');
        octaveLabelEl.className = 'ms01-oct-label';

        const octUp = document.createElement('button');
        octUp.type = 'button';
        octUp.className = 'hw-btn hw-btn--xs';
        octUp.textContent = '+';
        octUp.title = 'Octave up';
        octUp.addEventListener('click', () => {
          state.octave = clamp(state.octave + 1, -2, 2);
          renderUI();
          context.onStateChange();
        });

        presetSelectEl = document.createElement('select');
        presetSelectEl.className = 'hw-select ms01-preset-select';
        for (const [pKey, pDef] of Object.entries(SYNTH_PRESETS)) {
          const opt = document.createElement('option');
          opt.value = pKey;
          opt.textContent = pDef.label;
          presetSelectEl.appendChild(opt);
        }
        presetSelectEl.addEventListener('change', () => {
          const p = SYNTH_PRESETS[presetSelectEl.value];
          if (!p) return;
          state.waveform = p.waveform;
          state.octave = p.octave;
          state.cutoff = p.cutoff;
          state.resonance = p.resonance;
          state.envMod = p.envMod;
          state.decay = p.decay;
          state.glide = p.glide;
          state.steps = p.steps.map((s) => ({ ...s }));
          applyOscWaveform();
          renderUI();
          context.onStateChange();
        });

        const clrBtn = document.createElement('button');
        clrBtn.type = 'button';
        clrBtn.className = 'hw-btn hw-btn--xs';
        clrBtn.textContent = 'CLR';
        clrBtn.addEventListener('click', () => {
          state.steps.forEach((s) => {
            s.active = false;
            s.accent = false;
          });
          renderUI();
          context.onStateChange();
        });

        syncBarBtn = document.createElement('button');
        syncBarBtn.type = 'button';
        syncBarBtn.className = 'hw-btn hw-btn--xs';
        syncBarBtn.title = 'Sync step length to master time signature';
        syncBarBtn.addEventListener('click', () => {
          state.syncToBar = !state.syncToBar;
          renderUI();
          context.onStateChange();
        });

        waveRow.append(octDown, octaveLabelEl, octUp, presetSelectEl, syncBarBtn, clrBtn);
        leftBlock.append(lcdEl, waveRow);

        // Right: 5 Synth Parameter Knobs
        const knobsRow = document.createElement('div');
        knobsRow.className = 'ms01-knobs-row';

        knobs.cutoff = createRotaryKnob({
          label: 'CUTOFF',
          min: 100,
          max: 8000,
          value: state.cutoff,
          defaultValue: 920,
          step: 20,
          size: 'sm',
          accent: 'teal',
          format: (v) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : `${Math.round(v)}`),
          onChange: (v) => {
            state.cutoff = v;
            updateLCD();
            context.onStateChange();
          },
        });

        knobs.resonance = createRotaryKnob({
          label: 'RESO',
          min: 0.5,
          max: 16,
          value: state.resonance,
          defaultValue: 4.8,
          step: 0.1,
          size: 'sm',
          accent: 'teal',
          format: (v) => v.toFixed(1),
          onChange: (v) => {
            state.resonance = v;
            context.onStateChange();
          },
        });

        knobs.envMod = createRotaryKnob({
          label: 'ENV',
          min: 0,
          max: 6000,
          value: state.envMod,
          defaultValue: 2100,
          step: 50,
          size: 'sm',
          accent: 'teal',
          format: (v) => `${Math.round((v / 6000) * 100)}%`,
          onChange: (v) => {
            state.envMod = v;
            context.onStateChange();
          },
        });

        knobs.decay = createRotaryKnob({
          label: 'DECAY',
          min: 0.06,
          max: 0.9,
          value: state.decay,
          defaultValue: 0.24,
          step: 0.01,
          size: 'sm',
          accent: 'teal',
          format: (v) => `${Math.round(v * 1000)}ms`,
          onChange: (v) => {
            state.decay = v;
            context.onStateChange();
          },
        });

        knobs.glide = createRotaryKnob({
          label: 'GLIDE',
          min: 0,
          max: 0.2,
          value: state.glide,
          defaultValue: 0.03,
          step: 0.005,
          size: 'sm',
          accent: 'teal',
          format: (v) => `${Math.round(v * 1000)}ms`,
          onChange: (v) => {
            state.glide = v;
            context.onStateChange();
          },
        });

        knobsRow.append(knobs.cutoff.el, knobs.resonance.el, knobs.envMod.el, knobs.decay.el, knobs.glide.el);
        controlsRow.append(leftBlock, knobsRow);

        // Compact 16-Step Note Strip
        const stepsRow = document.createElement('div');
        stepsRow.className = 'ms01-steps-grid';
        stepEls = [];

        for (let i = 0; i < 16; i++) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = `ms01-step${i % 4 === 0 ? ' is-beat-start' : ''}`;
          btn.title = 'Click: toggle step • Scroll: change note • Right-click: toggle accent';
          btn.innerHTML = `
            <span class="ms01-step__led"></span>
            <span class="ms01-step__note">---</span>
            <span class="ms01-step__idx">${i + 1}</span>
          `;

          btn.addEventListener('click', () => {
            const s = state.steps[i];
            s.active = !s.active;
            if (s.active && ctx.state === 'running') {
              triggerNote(s.note, ctx.currentTime + 0.005, s.accent, 0.16);
            }
            renderUI();
            context.onStateChange();
          });

          btn.addEventListener('contextmenu', (e) => {
            e.preventDefault();
            const s = state.steps[i];
            s.active = true;
            s.accent = !s.accent;
            renderUI();
            context.onStateChange();
          });

          btn.addEventListener(
            'wheel',
            (e) => {
              e.preventDefault();
              const s = state.steps[i];
              const dir = e.deltaY < 0 ? 1 : -1;
              s.active = true;
              s.note = clamp(s.note + dir, 36, 72);
              renderUI();
              context.onStateChange();
            },
            { passive: false }
          );

          stepEls.push(btn);
          stepsRow.appendChild(btn);
        }

        panel.append(controlsRow, stepsRow);
        container.appendChild(panel);
        renderUI();
      },

      onStep(stepIndex, time, stepCtx) {
        const localStep = stepIndex % getEffectiveLength();
        const cell = state.steps[localStep];
        if (cell && cell.active) {
          triggerNote(cell.note, time, Boolean(cell.accent), stepCtx.stepDuration);
        }
      },

      onVisualStep(stepIndex) {
        currentPlayhead = stepIndex < 0 ? -1 : stepIndex % getEffectiveLength();
        renderUI();
      },

      noteOn(midiNote, velocity = 0.85, time) {
        if (!ctx || !osc || !filter || !vca) return;
        const t = Math.max(ctx.currentTime, time ?? ctx.currentTime);
        const shiftedMidi = clamp(midiNote + state.octave * 12, 24, 96);
        const targetFreq = midiToFreq(shiftedMidi);

        osc.frequency.cancelScheduledValues(t);
        if (state.glide > 0.004) {
          osc.frequency.setValueAtTime(lastFreq, t);
          osc.frequency.exponentialRampToValueAtTime(targetFreq, t + state.glide);
        } else {
          osc.frequency.setValueAtTime(targetFreq, t);
        }
        lastFreq = targetFreq;

        const accent = velocity > 0.9;
        const baseCut = clamp(state.cutoff, 80, 12000);
        const peakCut = clamp(baseCut + clamp(state.envMod, 0, 8000) * (accent ? 1.35 : 1.0), 100, 16000);
        const dec = clamp(state.decay, 0.05, 1.2);

        filter.Q.setValueAtTime(clamp(state.resonance, 0.5, 18), t);
        filter.frequency.cancelScheduledValues(t);
        filter.frequency.setValueAtTime(peakCut, t);
        filter.frequency.exponentialRampToValueAtTime(Math.max(60, baseCut), t + dec);

        const peakAmp = clamp(velocity, 0.1, 1.0) * 0.42;
        vca.gain.cancelScheduledValues(t);
        vca.gain.setValueAtTime(0.0005, t);
        vca.gain.linearRampToValueAtTime(peakAmp, t + 0.006);
        vca.gain.exponentialRampToValueAtTime(Math.max(0.001, peakAmp * 0.55), t + dec);
      },

      noteOff(_midiNote, time) {
        if (!ctx || !vca) return;
        const t = Math.max(ctx.currentTime, time ?? ctx.currentTime);
        vca.gain.cancelScheduledValues(t);
        vca.gain.setTargetAtTime(0.0001, t, 0.03);
      },

      allNotesOff() {
        if (!ctx || !vca) return;
        vca.gain.cancelScheduledValues(ctx.currentTime);
        vca.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.015);
      },

      onControlChange(cc, value) {
        const v = clamp(Number(value), 0, 1);
        if (cc === 74) {
          state.cutoff = Math.round(100 * Math.pow(8000 / 100, v));
        } else if (cc === 71) {
          state.resonance = Number((0.5 + v * 15.5).toFixed(2));
        } else if (cc === 75) {
          state.decay = Number((0.06 + v * 0.84).toFixed(2));
        } else if (cc === 1) {
          state.envMod = Math.round(v * 6000);
        } else {
          return;
        }
        renderUI();
      },

      getState() {
        return {
          waveform: state.waveform,
          octave: state.octave,
          cutoff: state.cutoff,
          resonance: state.resonance,
          envMod: state.envMod,
          decay: state.decay,
          glide: state.glide,
          syncToBar: Boolean(state.syncToBar),
          steps: state.steps.map((s) => ({ ...s })),
        };
      },

      setState(patch) {
        if (!patch || typeof patch !== 'object') return;
        if (WAVEFORMS.some((w) => w.id === patch.waveform)) {
          state.waveform = patch.waveform;
          applyOscWaveform();
        }
        if (patch.octave !== undefined) state.octave = Math.round(clamp(Number(patch.octave), -2, 2));
        if (patch.cutoff !== undefined) state.cutoff = clamp(Number(patch.cutoff), 100, 8000);
        if (patch.resonance !== undefined) state.resonance = clamp(Number(patch.resonance), 0.5, 16);
        if (patch.envMod !== undefined) state.envMod = clamp(Number(patch.envMod), 0, 6000);
        if (patch.decay !== undefined) state.decay = clamp(Number(patch.decay), 0.06, 0.9);
        if (patch.glide !== undefined) state.glide = clamp(Number(patch.glide), 0, 0.2);
        if (patch.syncToBar !== undefined) state.syncToBar = Boolean(patch.syncToBar);
        if (Array.isArray(patch.steps)) {
          state.steps = Array.from({ length: 16 }, (_, idx) => {
            const src = patch.steps[idx];
            return {
              active: Boolean(src?.active),
              note: clamp(Number(src?.note ?? 48), 24, 84),
              accent: Boolean(src?.accent),
            };
          });
        }
        renderUI();
      },

      getWebMCPTools() {
        return [
          {
            name: 'set_pattern',
            description: 'Program 16-step notes and accents on the MS-01 monophonic synth (indices 0-15).',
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
                      note: { type: 'integer', minimum: 24, maximum: 84, description: 'MIDI note number (e.g. 48 = C3).' },
                      accent: { type: 'boolean' },
                    },
                    required: ['index', 'active'],
                  },
                },
              },
              required: ['steps'],
            },
            handler: ({ steps }) => {
              let updated = 0;
              for (const s of steps || []) {
                const idx = Number(s.index);
                if (!Number.isInteger(idx) || idx < 0 || idx >= 16) continue;
                state.steps[idx] = {
                  active: Boolean(s.active),
                  note: s.note !== undefined ? clamp(Number(s.note), 24, 84) : state.steps[idx].note,
                  accent: s.accent !== undefined ? Boolean(s.accent) : state.steps[idx].accent,
                };
                updated++;
              }
              renderUI();
              return { ok: true, updatedSteps: updated };
            },
          },
          {
            name: 'clear_pattern',
            description: 'Clears all 16 sequencer steps on the MS-01 mono-synth.',
            inputSchema: { type: 'object', properties: {} },
            handler: () => {
              state.steps.forEach((s) => {
                s.active = false;
                s.accent = false;
              });
              renderUI();
              return { ok: true };
            },
          },
          {
            name: 'set_params',
            description: 'Adjusts MS-01 synth oscillator, octave, filter, envelope, and glide parameters.',
            inputSchema: {
              type: 'object',
              properties: {
                waveform: { type: 'string', enum: ['sawtooth', 'square', 'triangle', 'sine'] },
                octave: { type: 'integer', minimum: -2, maximum: 2 },
                cutoff: { type: 'number', minimum: 100, maximum: 8000 },
                resonance: { type: 'number', minimum: 0.5, maximum: 16 },
                envMod: { type: 'number', minimum: 0, maximum: 6000 },
                decay: { type: 'number', minimum: 0.06, maximum: 0.9 },
                glide: { type: 'number', minimum: 0, maximum: 0.2 },
              },
            },
            handler: (params) => {
              this.setState(params);
              return { ok: true, state: this.getState() };
            },
          },
          {
            name: 'get_state',
            description: 'Returns the full state of this MS-01 mono-synth unit.',
            inputSchema: { type: 'object', properties: {} },
            annotations: { readOnlyHint: true },
            handler: () => this.getState(),
          },
        ];
      },

      dispose() {
        Object.values(knobs).forEach((k) => k.destroy());
        knobs = {};
        try {
          osc?.stop();
          osc?.disconnect();
          filter?.disconnect();
          vca?.disconnect();
        } catch {
          // ignore
        }
        if (container) container.innerHTML = '';
      },
    };
  },
};
