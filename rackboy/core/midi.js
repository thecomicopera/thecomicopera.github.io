/**
 * @fileoverview Live Web MIDI Input Manager (`core/midi.js`).
 *
 * Connects USB / Bluetooth hardware MIDI keyboards and pad controllers via
 * `navigator.requestMIDIAccess()` directly into `core/router.js`
 * (`router.handleMidiMessage`), supporting hot-plug device detection,
 * input port filtering, and graceful degradation when Web MIDI is unavailable.
 */

export class MidiManager {
  /**
   * @param {{ engine: import('./engine.js').AudioEngine, router: import('./router.js').ControlRouter }} deps
   */
  constructor({ engine, router }) {
    this.engine = engine;
    this.router = router;

    this.supported = typeof navigator !== 'undefined' && typeof navigator.requestMIDIAccess === 'function';
    this.connected = false;
    this.error = null;
    this.selectedInputId = 'all';

    /** @type {MIDIAccess | null} */
    this._access = null;
    /** @type {Array<{ id: string, name: string, manufacturer: string, state: string }>} */
    this._inputs = [];
    /** @type {Set<() => void>} */
    this._listeners = new Set();
  }

  onChange(fn) {
    this._listeners.add(fn);
    return () => this._listeners.delete(fn);
  }

  _emitChange() {
    for (const fn of this._listeners) {
      try {
        fn();
      } catch {
        // ignore
      }
    }
  }

  async init() {
    if (!this.supported) {
      this.connected = false;
      this.error = 'Web MIDI API not supported in this browser.';
      this._emitChange();
      return false;
    }

    try {
      this._access = await navigator.requestMIDIAccess({ sysex: false });
      this.connected = true;
      this.error = null;
      this._access.onstatechange = () => this._refreshInputs();
      this._refreshInputs();
      return true;
    } catch (err) {
      this.connected = false;
      this.error = err?.message || 'MIDI access denied or unavailable.';
      this._emitChange();
      return false;
    }
  }

  setSelectedInput(inputId) {
    this.selectedInputId = inputId || 'all';
    this._bindInputHandlers();
    this._emitChange();
  }

  _refreshInputs() {
    if (!this._access) return;
    const list = [];
    for (const input of this._access.inputs.values()) {
      list.push({
        id: input.id,
        name: input.name || 'MIDI Input',
        manufacturer: input.manufacturer || '',
        state: input.state || 'connected',
      });
    }
    this._inputs = list;

    if (this.selectedInputId !== 'all' && !list.some((i) => i.id === this.selectedInputId)) {
      this.selectedInputId = 'all';
    }

    this._bindInputHandlers();
    this._emitChange();
  }

  _bindInputHandlers() {
    if (!this._access) return;
    for (const input of this._access.inputs.values()) {
      const enabled = this.selectedInputId === 'all' || input.id === this.selectedInputId;
      if (enabled) {
        input.onmidimessage = (event) => this._onMidiMessage(event);
      } else {
        input.onmidimessage = null;
      }
    }
  }

  _onMidiMessage(event) {
    const data = event?.data;
    if (!data || data.length === 0) return;

    // Ignore System Realtime clock/active-sensing spam (0xF8..0xFF)
    if (data[0] >= 0xf8) return;

    // Ensure AudioContext is unlocked on live MIDI note input
    if (this.engine.ctx && this.engine.ctx.state === 'suspended') {
      this.engine.unlock().catch(() => {});
    }

    this.router.handleMidiMessage(data, undefined, undefined, 'midi');
  }

  getStatus() {
    return {
      supported: this.supported,
      connected: this.connected,
      error: this.error,
      selectedInputId: this.selectedInputId,
      inputs: this._inputs.map((i) => ({ ...i })),
    };
  }
}
