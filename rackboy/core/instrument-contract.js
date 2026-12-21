/**
 * @fileoverview Instrument Contract & Shared Hardware UI Primitives.
 *
 * Every instrument module dropped into the rack must export a factory function
 * or object adhering to the Instrument Contract below so the host rack, master
 * clock, mixer, session serializer, and WebMCP router can manage it uniformly.
 *
 * @typedef {Object} InstrumentMeta
 * @property {string} type - Unique machine identifier (e.g. "wd98", "mono-synth").
 * @property {string} displayName - Human-readable hardware unit name.
 * @property {number} defaultHeight - Approximate panel height in pixels.
 * @property {string} [shortPrefix] - Optional prefix for instance IDs (e.g. "synth").
 * @property {string} [accentColor] - Optional CSS color accent for unit header LED.
 *
 * @typedef {Object} InstrumentContext
 * @property {AudioContext} audioCtx - Shared Web Audio API context.
 * @property {AudioNode} outputNode - Channel strip input GainNode routed to master/sends.
 * @property {AudioNode} reverbSend - Shared reverb bus input (for direct instrument sends).
 * @property {AudioNode} delaySend - Shared delay bus input (for direct instrument sends).
 * @property {import('./samples.js').SampleStore} sampleStore - Local IndexedDB sample store.
 * @property {string} id - Unique instance ID in the rack (e.g. "wd98_1").
 * @property {() => void} onStateChange - Notify host to persist session changes.
 * @property {() => { bpm: number, swing: number, isPlaying: boolean }} getTransport - Current clock info.
 *
 * @typedef {Object} StepContext
 * @property {number} bpm - Current tempo in BPM.
 * @property {number} swing - Current swing percentage (50-75).
 * @property {number} stepDuration - Duration of a single unswung 16th note in seconds.
 * @property {number} bar - 1-based bar counter.
 * @property {number} beat - 1-based beat within bar (1-4).
 * @property {number} sixteenth - 1-based 16th within beat (1-4).
 *
 * @typedef {Object} WebMCPToolDescriptor
 * @property {string} name - Local tool name (registered as `${instanceId}.${name}`).
 * @property {string} description - Clear description for AI agents.
 * @property {Object} inputSchema - JSON Schema object for tool arguments.
 * @property {Object} [annotations] - Optional MCP annotations (e.g. `{ readOnlyHint: true }`).
 * @property {(args: Record<string, any>) => any | Promise<any>} handler - Execution function.
 *
 * @typedef {Object} RackInstrument
 * @property {InstrumentMeta} meta
 * @property {(containerEl: HTMLElement, context: InstrumentContext) => void} mount
 * @property {(stepIndex: number, time: number, ctx: StepContext) => void} onStep
 * @property {(stepIndex: number) => void} [onVisualStep]
 * @property {(midiNote: number, velocity: number, time?: number) => void} [noteOn] - Optional MIDI/Piano Roll note trigger.
 * @property {(midiNote: number, time?: number) => void} [noteOff] - Optional MIDI/Piano Roll note release.
 * @property {() => void} [allNotesOff] - Optional panic / transport-stop voice release.
 * @property {(cc: number, value: number, time?: number) => void} [onControlChange] - Optional MIDI CC (0-127, value 0..1).
 * @property {() => Array<{ note: number, label: string, short?: string }>} [getNoteMap] - Optional drum/key map for Piano Roll.
 * @property {() => Record<string, any>} getState
 * @property {(patch: Record<string, any>) => void} setState
 * @property {() => WebMCPToolDescriptor[]} getWebMCPTools
 * @property {() => void} dispose
 */

export const REQUIRED_INSTRUMENT_METHODS = [
  'mount',
  'onStep',
  'getState',
  'setState',
  'getWebMCPTools',
  'dispose',
];

/**
 * Validates that an instantiated instrument satisfies the rack contract.
 * @param {any} instance
 * @returns {RackInstrument}
 */
export function validateInstrument(instance) {
  if (!instance || typeof instance !== 'object') {
    throw new Error('Instrument factory must return an object instance.');
  }
  if (!instance.meta || typeof instance.meta.type !== 'string' || typeof instance.meta.displayName !== 'string') {
    throw new Error('Instrument must define meta: { type, displayName, defaultHeight }.');
  }
  for (const method of REQUIRED_INSTRUMENT_METHODS) {
    if (typeof instance[method] !== 'function') {
      throw new Error(`Instrument "${instance.meta.type}" is missing required method "${method}()".`);
    }
  }
  return instance;
}

/**
 * Clamp a numeric value within [min, max].
 * @param {number} value
 * @param {number} min
 * @param {number} max
 * @returns {number}
 */
export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, Number.isFinite(value) ? value : min));
}

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

/**
 * Convert MIDI note number (0-127) to frequency in Hz.
 * @param {number} midi
 * @returns {number}
 */
export function midiToFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/**
 * Convert MIDI note number to human-readable note name (e.g. 36 -> "C2").
 * @param {number} midi
 * @returns {string}
 */
export function midiToNoteName(midi) {
  const n = Math.round(clamp(midi, 0, 127));
  const octave = Math.floor(n / 12) - 1;
  return `${NOTE_NAMES[n % 12]}${octave}`;
}

/**
 * Create a tactile hardware rotary knob control with pointer drag, wheel,
 * Shift-fine adjustment, double-click reset, and keyboard/ARIA accessibility.
 *
 * @param {Object} opts
 * @param {string} opts.label - Short hardware silkscreen label.
 * @param {number} opts.min
 * @param {number} opts.max
 * @param {number} opts.value
 * @param {number} [opts.defaultValue]
 * @param {number} [opts.step]
 * @param {'sm'|'md'|'lg'} [opts.size='md']
 * @param {'amber'|'teal'|'red'} [opts.accent='amber']
 * @param {(val: number) => string} [opts.format]
 * @param {(val: number) => void} [opts.onChange]
 * @returns {{ el: HTMLElement, getValue: () => number, setValue: (v: number, silent?: boolean) => void, destroy: () => void }}
 */
export function createRotaryKnob(opts) {
  const min = opts.min ?? 0;
  const max = opts.max ?? 1;
  const step = opts.step ?? (max - min) / 100;
  const defaultValue = opts.defaultValue ?? opts.value ?? min;
  const size = opts.size ?? 'md';
  const accent = opts.accent ?? 'amber';
  const format = opts.format ?? ((v) => (max <= 2 ? `${Math.round(((v - min) / (max - min)) * 100)}%` : `${Math.round(v)}`));

  let currentValue = clamp(opts.value ?? defaultValue, min, max);

  const root = document.createElement('div');
  root.className = `hw-knob hw-knob--${size} hw-knob--${accent}`;

  const dial = document.createElement('div');
  dial.className = 'hw-knob__dial';
  dial.tabIndex = 0;
  dial.setAttribute('role', 'slider');
  dial.setAttribute('aria-label', opts.label || 'Knob');
  dial.setAttribute('aria-valuemin', String(min));
  dial.setAttribute('aria-valuemax', String(max));

  const ring = document.createElement('div');
  ring.className = 'hw-knob__ring';

  const cap = document.createElement('div');
  cap.className = 'hw-knob__cap';

  const indicator = document.createElement('div');
  indicator.className = 'hw-knob__indicator';

  cap.appendChild(indicator);
  dial.appendChild(ring);
  dial.appendChild(cap);

  const valueEl = document.createElement('div');
  valueEl.className = 'hw-knob__value';

  const labelEl = document.createElement('div');
  labelEl.className = 'hw-knob__label';
  labelEl.textContent = opts.label || '';

  root.appendChild(dial);
  if (opts.showValue !== false) {
    root.appendChild(valueEl);
  }
  if (opts.label) {
    root.appendChild(labelEl);
  }

  function render() {
    const norm = max === min ? 0 : (currentValue - min) / (max - min);
    const angle = -135 + norm * 270;
    cap.style.transform = `rotate(${angle.toFixed(1)}deg)`;
    ring.style.setProperty('--knob-norm', norm.toFixed(4));
    const formatted = format(currentValue);
    valueEl.textContent = formatted;
    dial.setAttribute('aria-valuenow', String(Number(currentValue.toFixed(4))));
    dial.setAttribute('aria-valuetext', formatted);
    dial.title = `${opts.label || 'Control'}: ${formatted} (Drag, scroll, or double-click to reset)`;
  }

  function setValue(nextVal, silent = false) {
    const snapped = step > 0 ? Math.round((nextVal - min) / step) * step + min : nextVal;
    const clamped = clamp(Number(snapped.toFixed(6)), min, max);
    if (clamped === currentValue && silent) return;
    const changed = clamped !== currentValue;
    currentValue = clamped;
    render();
    if (!silent && changed && typeof opts.onChange === 'function') {
      opts.onChange(currentValue);
    }
  }

  let dragStartY = 0;
  let dragStartVal = 0;
  let dragging = false;

  function onPointerDown(e) {
    if (e.button !== 0) return;
    e.preventDefault();
    dragging = true;
    dragStartY = e.clientY;
    dragStartVal = currentValue;
    dial.classList.add('is-dragging');
    dial.focus();
    dial.setPointerCapture(e.pointerId);
  }

  function onPointerMove(e) {
    if (!dragging) return;
    const dy = dragStartY - e.clientY;
    const sensitivity = e.shiftKey ? 500 : 140;
    const delta = (dy / sensitivity) * (max - min);
    setValue(dragStartVal + delta, false);
  }

  function onPointerUp(e) {
    if (!dragging) return;
    dragging = false;
    dial.classList.remove('is-dragging');
    if (dial.hasPointerCapture(e.pointerId)) {
      dial.releasePointerCapture(e.pointerId);
    }
  }

  function onDoubleClick(e) {
    e.preventDefault();
    setValue(defaultValue, false);
  }

  function onWheel(e) {
    e.preventDefault();
    const dir = e.deltaY < 0 ? 1 : -1;
    const mult = e.shiftKey ? 1 : 3;
    setValue(currentValue + dir * step * mult, false);
  }

  function onKeyDown(e) {
    let handled = true;
    const mult = e.shiftKey ? 5 : 1;
    if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
      setValue(currentValue + step * mult, false);
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
      setValue(currentValue - step * mult, false);
    } else if (e.key === 'Home') {
      setValue(min, false);
    } else if (e.key === 'End') {
      setValue(max, false);
    } else {
      handled = false;
    }
    if (handled) e.preventDefault();
  }

  dial.addEventListener('pointerdown', onPointerDown);
  dial.addEventListener('pointermove', onPointerMove);
  dial.addEventListener('pointerup', onPointerUp);
  dial.addEventListener('pointercancel', onPointerUp);
  dial.addEventListener('dblclick', onDoubleClick);
  dial.addEventListener('wheel', onWheel, { passive: false });
  dial.addEventListener('keydown', onKeyDown);

  render();

  return {
    el: root,
    getValue: () => currentValue,
    setValue,
    destroy() {
      dial.removeEventListener('pointerdown', onPointerDown);
      dial.removeEventListener('pointermove', onPointerMove);
      dial.removeEventListener('pointerup', onPointerUp);
      dial.removeEventListener('pointercancel', onPointerUp);
      dial.removeEventListener('dblclick', onDoubleClick);
      dial.removeEventListener('wheel', onWheel);
      dial.removeEventListener('keydown', onKeyDown);
    },
  };
}
