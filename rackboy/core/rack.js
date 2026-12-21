/**
 * @fileoverview Rack Instrument Registry, Unit Chrome, & Session Persistence.
 *
 * Manages active racked instrument instances (add, remove, reorder, get),
 * renders the uniform hardware rack frame & channel header bar around each
 * unit, synchronizes mixer state with AudioEngine, wires clock + WebMCP
 * lifecycle, and persists full sessions to localStorage and JSON import/export.
 */

import { validateInstrument, createRotaryKnob } from './instrument-contract.js';

const STORAGE_KEY = 'rack01_session_v1';
const MAX_RACK_UNITS = 12;
const SAFE_UNIT_ID_RE = /^[a-zA-Z0-9_-]{1,32}$/;

export class RackManager {
  /**
   * @param {{ containerEl: HTMLElement, engine: import('./engine.js').AudioEngine, clock: import('./clock.js').MasterClock, sampleStore: import('./samples.js').SampleStore }} deps
   */
  constructor({ containerEl, engine, clock, sampleStore }) {
    this.containerEl = containerEl;
    this.engine = engine;
    this.clock = clock;
    this.sampleStore = sampleStore;

    /** @type {import('./webmcp.js').WebMCPRouter | null} */
    this.webmcp = null;
    /** @type {import('./router.js').ControlRouter | null} */
    this.router = null;
    /** @type {import('./pianoroll.js').PianoRoll | null} */
    this.pianoRoll = null;
    /** @type {import('./arranger.js').SceneArranger | null} */
    this.arranger = null;

    /** @type {Map<string, { meta: any, create: () => any }>} */
    this._factories = new Map();
    /** @type {Array<any>} */
    this._units = [];
    /** @type {Map<string, number>} */
    this._idCounters = new Map();

    this._saveTimer = null;
    this._suppressSave = false;

    /** @type {Set<() => void>} */
    this._masterUiListeners = new Set();
    /** @type {Set<() => void>} */
    this._rackChangeListeners = new Set();

    // Wire clock step & visual dispatch to all racked instruments
    this.clock.onStep((stepIndex, time, ctx) => {
      for (const unit of this._units) {
        try {
          unit.instance.onStep(stepIndex, time, ctx);
        } catch (err) {
          console.error(`[Rack] onStep failed on ${unit.id}:`, err);
        }
      }
    });

    this.clock.onVisualStep((stepIndex) => {
      for (const unit of this._units) {
        if (typeof unit.instance.onVisualStep === 'function') {
          try {
            unit.instance.onVisualStep(stepIndex);
          } catch (err) {
            console.error(`[Rack] onVisualStep failed on ${unit.id}:`, err);
          }
        }
      }
    });

    // Keep instruments' bar-length indicators synced when time signature changes while stopped
    this.clock.onTransportChange(() => {
      if (this.clock.isPlaying) return;
      for (const unit of this._units) {
        if (typeof unit.instance.onVisualStep === 'function') {
          try {
            unit.instance.onVisualStep(-1);
          } catch {
            // ignore
          }
        }
      }
    });
  }

  setWebMCP(webmcp) {
    this.webmcp = webmcp;
  }

  setControllers({ router, pianoRoll, arranger }) {
    this.router = router || null;
    this.pianoRoll = pianoRoll || null;
    this.arranger = arranger || null;
  }

  onMasterUiSync(fn) {
    this._masterUiListeners.add(fn);
    return () => this._masterUiListeners.delete(fn);
  }

  emitMasterUiSync() {
    for (const fn of this._masterUiListeners) {
      try {
        fn();
      } catch {
        // ignore
      }
    }
  }

  onRackChange(fn) {
    this._rackChangeListeners.add(fn);
    return () => this._rackChangeListeners.delete(fn);
  }

  _emitRackChange() {
    this._renderEmptyState();
    for (const fn of this._rackChangeListeners) {
      try {
        fn();
      } catch {
        // ignore
      }
    }
  }

  /**
   * Register an instrument type factory.
   * @param {{ meta: import('./instrument-contract.js').InstrumentMeta, create: () => import('./instrument-contract.js').RackInstrument }} def
   */
  registerType(def) {
    if (!def?.meta?.type || typeof def.create !== 'function') {
      throw new Error('Instrument registration requires { meta: { type, displayName }, create() }.');
    }
    this._factories.set(def.meta.type, def);
  }

  getAvailableTypes() {
    return Array.from(this._factories.values()).map((d) => ({ ...d.meta }));
  }

  _generateId(type, shortPrefix) {
    const prefix = shortPrefix || type.replace(/[^a-z0-9]/gi, '').toLowerCase();
    let n = (this._idCounters.get(prefix) || 0) + 1;
    while (this._units.some((u) => u.id === `${prefix}_${n}`)) {
      n += 1;
    }
    this._idCounters.set(prefix, n);
    return `${prefix}_${n}`;
  }

  _trackExistingId(id) {
    const match = /^([a-z0-9-]+)_(\d+)$/i.exec(id);
    if (match) {
      const prefix = match[1];
      const num = parseInt(match[2], 10);
      const prev = this._idCounters.get(prefix) || 0;
      if (num > prev) this._idCounters.set(prefix, num);
    }
  }

  /**
   * Instantiate and mount an instrument into the rack.
   * @param {string} type
   * @param {Object} [options]
   * @param {string} [options.id]
   * @param {string} [options.name]
   * @param {boolean} [options.collapsed]
   * @param {Object} [options.mixer]
   * @param {Object} [options.state]
   */
  add(type, options = {}) {
    if (this._units.length >= MAX_RACK_UNITS) {
      throw new Error(`Rack limit reached (maximum ${MAX_RACK_UNITS} mounted instruments).`);
    }
    const def = this._factories.get(type);
    if (!def) {
      throw new Error(`Unknown instrument type "${type}".`);
    }

    const audioCtx = this.engine.init();
    const requestedId =
      typeof options.id === 'string' && SAFE_UNIT_ID_RE.test(options.id) && !this.get(options.id)
        ? options.id
        : null;
    const id = requestedId || this._generateId(type, def.meta.shortPrefix);
    this._trackExistingId(id);

    const instance = validateInstrument(def.create());
    const rawName = typeof options.name === 'string' ? options.name.replace(/[\r\n\t]+/g, ' ').trim().slice(0, 40) : '';
    const name = rawName || def.meta.displayName;
    const collapsed = Boolean(options.collapsed);

    const channelStrip = this.engine.createChannelStrip(id, options.mixer || {});
    const mixer = { ...channelStrip.params };

    const { unitEl, bodyEl, controls } = this._buildUnitChrome({
      id,
      type,
      name,
      collapsed,
      accentColor: def.meta.accentColor || 'var(--amber)',
      mixer,
    });

    const unit = {
      id,
      type,
      name,
      collapsed,
      mixer,
      instance,
      channelStrip,
      domEl: unitEl,
      bodyEl,
      headerControls: controls,
    };

    const context = {
      audioCtx,
      outputNode: channelStrip.input,
      reverbSend: this.engine.reverbSend,
      delaySend: this.engine.delaySend,
      sampleStore: this.sampleStore,
      id,
      onStateChange: () => this.scheduleSave(),
      getTransport: () => this.clock.getState(),
    };

    instance.mount(bodyEl, context);

    if (options.state) {
      try {
        instance.setState(options.state);
      } catch (err) {
        console.error(`[Rack] Failed restoring state for ${id}:`, err);
      }
    }

    this._units.push(unit);
    this.containerEl.appendChild(unitEl);

    if (this.webmcp) {
      this.webmcp.registerInstrumentTools(id, instance.getWebMCPTools());
    }

    this._emitRackChange();
    this.scheduleSave();
    return unit;
  }

  /**
   * Remove an instrument from the rack and dispose all resources.
   * @param {string} id
   * @param {{ deleteSamples?: boolean }} [opts]
   */
  remove(id, opts = { deleteSamples: true }) {
    const idx = this._units.findIndex((u) => u.id === id);
    if (idx === -1) return false;

    const [unit] = this._units.splice(idx, 1);

    if (this.webmcp) {
      this.webmcp.unregisterInstrumentTools(id);
    }

    try {
      unit.instance.dispose();
    } catch (err) {
      console.error(`[Rack] Error disposing ${id}:`, err);
    }

    for (const knob of unit.headerControls.knobs) {
      knob.destroy();
    }

    if (this.router) {
      this.router.removeRoute(id);
    }

    this.engine.removeChannelStrip(id);
    unit.domEl.remove();

    if (opts.deleteSamples) {
      this.sampleStore.deleteForInstance(id).catch(() => {});
    }

    this._emitRackChange();
    this.scheduleSave();
    return true;
  }

  /**
   * Move a racked unit up or down (delta -1 or +1, or target index).
   * @param {string} id
   * @param {number} delta
   */
  reorder(id, delta) {
    const idx = this._units.findIndex((u) => u.id === id);
    if (idx === -1) return false;
    const nextIdx = Math.max(0, Math.min(this._units.length - 1, idx + delta));
    if (nextIdx === idx) return false;

    const [unit] = this._units.splice(idx, 1);
    this._units.splice(nextIdx, 0, unit);

    // Re-append DOM nodes in exact order
    for (const u of this._units) {
      this.containerEl.appendChild(u.domEl);
    }

    this.scheduleSave();
    return true;
  }

  get(id) {
    return this._units.find((u) => u.id === id) || null;
  }

  list() {
    return [...this._units];
  }

  /**
   * Update mixer controls for an instrument and sync its hardware header UI.
   */
  setMixer(id, patch) {
    const unit = this.get(id);
    if (!unit) return null;

    const updated = this.engine.updateChannel(id, patch);
    if (!updated) return null;

    unit.mixer = updated;
    const hc = unit.headerControls;
    hc.muteBtn.classList.toggle('is-active', updated.mute);
    hc.muteBtn.setAttribute('aria-pressed', String(updated.mute));
    hc.soloBtn.classList.toggle('is-active', updated.solo);
    hc.soloBtn.setAttribute('aria-pressed', String(updated.solo));
    hc.volKnob.setValue(updated.volume, true);
    hc.revKnob.setValue(updated.reverbSend, true);
    hc.dlyKnob.setValue(updated.delaySend, true);

    this.scheduleSave();
    return updated;
  }

  setCollapsed(id, collapsed) {
    const unit = this.get(id);
    if (!unit) return;
    unit.collapsed = Boolean(collapsed);
    unit.domEl.classList.toggle('is-collapsed', unit.collapsed);
    unit.headerControls.collapseBtn.setAttribute('aria-expanded', String(!unit.collapsed));
    unit.headerControls.collapseBtn.textContent = unit.collapsed ? '▸' : '▾';
    this.scheduleSave();
  }

  _buildUnitChrome({ id, type, name, collapsed, accentColor, mixer }) {
    const unitEl = document.createElement('section');
    unitEl.className = `rack-unit rack-unit--${type}${collapsed ? ' is-collapsed' : ''}`;
    unitEl.dataset.unitId = id;
    unitEl.style.setProperty('--unit-accent', accentColor);

    // Left & right rack mounting ears with realistic corner screws
    const leftEar = document.createElement('div');
    leftEar.className = 'rack-unit__ear rack-unit__ear--left';
    leftEar.innerHTML = '<span class="rack-screw"></span><span class="rack-screw"></span>';

    const rightEar = document.createElement('div');
    rightEar.className = 'rack-unit__ear rack-unit__ear--right';
    rightEar.innerHTML = '<span class="rack-screw"></span><span class="rack-screw"></span>';

    const chassis = document.createElement('div');
    chassis.className = 'rack-unit__chassis';

    // Header Bar
    const header = document.createElement('header');
    header.className = 'rack-unit__header';

    const leftGroup = document.createElement('div');
    leftGroup.className = 'rack-unit__title-group';

    const collapseBtn = document.createElement('button');
    collapseBtn.type = 'button';
    collapseBtn.className = 'hw-icon-btn rack-unit__collapse';
    collapseBtn.title = 'Collapse / Expand unit';
    collapseBtn.setAttribute('aria-expanded', String(!collapsed));
    collapseBtn.textContent = collapsed ? '▸' : '▾';
    collapseBtn.addEventListener('click', () => {
      const u = this.get(id);
      if (u) this.setCollapsed(id, !u.collapsed);
    });

    const powerLed = document.createElement('span');
    powerLed.className = 'hw-led hw-led--on';
    powerLed.style.setProperty('--led-color', accentColor);

    const titleEl = document.createElement('h2');
    titleEl.className = 'rack-unit__name';
    titleEl.textContent = name;

    const idBadge = document.createElement('span');
    idBadge.className = 'rack-unit__id';
    idBadge.textContent = id;
    idBadge.title = `WebMCP namespace: ${id}.*`;

    const reorderWrap = document.createElement('div');
    reorderWrap.className = 'rack-unit__reorder';

    const upBtn = document.createElement('button');
    upBtn.type = 'button';
    upBtn.className = 'hw-icon-btn';
    upBtn.textContent = '▲';
    upBtn.title = 'Move unit up in rack';
    upBtn.addEventListener('click', () => this.reorder(id, -1));

    const downBtn = document.createElement('button');
    downBtn.type = 'button';
    downBtn.className = 'hw-icon-btn';
    downBtn.textContent = '▼';
    downBtn.title = 'Move unit down in rack';
    downBtn.addEventListener('click', () => this.reorder(id, 1));

    reorderWrap.append(upBtn, downBtn);
    leftGroup.append(collapseBtn, powerLed, titleEl, idBadge, reorderWrap);

    // Right Header Controls: MUTE, SOLO, VOL, REV, DLY, REMOVE
    const rightGroup = document.createElement('div');
    rightGroup.className = 'rack-unit__mixer-strip';

    const muteBtn = document.createElement('button');
    muteBtn.type = 'button';
    muteBtn.className = `hw-toggle-btn hw-toggle-btn--mute${mixer.mute ? ' is-active' : ''}`;
    muteBtn.textContent = 'M';
    muteBtn.title = 'Mute channel';
    muteBtn.setAttribute('aria-pressed', String(mixer.mute));
    muteBtn.addEventListener('click', () => {
      const u = this.get(id);
      if (u) this.setMixer(id, { mute: !u.mixer.mute });
    });

    const soloBtn = document.createElement('button');
    soloBtn.type = 'button';
    soloBtn.className = `hw-toggle-btn hw-toggle-btn--solo${mixer.solo ? ' is-active' : ''}`;
    soloBtn.textContent = 'S';
    soloBtn.title = 'Solo channel';
    soloBtn.setAttribute('aria-pressed', String(mixer.solo));
    soloBtn.addEventListener('click', () => {
      const u = this.get(id);
      if (u) this.setMixer(id, { solo: !u.mixer.solo });
    });

    const volKnob = createRotaryKnob({
      label: 'VOL',
      min: 0,
      max: 1.25,
      value: mixer.volume,
      defaultValue: 0.85,
      step: 0.01,
      size: 'sm',
      accent: 'amber',
      showValue: false,
      format: (v) => `${Math.round(v * 100)}%`,
      onChange: (v) => this.setMixer(id, { volume: v }),
    });

    const revKnob = createRotaryKnob({
      label: 'REV',
      min: 0,
      max: 1,
      value: mixer.reverbSend,
      defaultValue: 0.15,
      step: 0.01,
      size: 'sm',
      accent: 'teal',
      showValue: false,
      format: (v) => `${Math.round(v * 100)}%`,
      onChange: (v) => this.setMixer(id, { reverbSend: v }),
    });

    const dlyKnob = createRotaryKnob({
      label: 'DLY',
      min: 0,
      max: 1,
      value: mixer.delaySend,
      defaultValue: 0.08,
      step: 0.01,
      size: 'sm',
      accent: 'teal',
      showValue: false,
      format: (v) => `${Math.round(v * 100)}%`,
      onChange: (v) => this.setMixer(id, { delaySend: v }),
    });

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'hw-icon-btn hw-icon-btn--danger';
    removeBtn.textContent = '×';
    removeBtn.title = `Remove ${name} from rack`;
    removeBtn.addEventListener('click', () => {
      this.remove(id, { deleteSamples: true });
    });

    rightGroup.append(muteBtn, soloBtn, volKnob.el, revKnob.el, dlyKnob.el, removeBtn);
    header.append(leftGroup, rightGroup);

    // Body container where the instrument mounts its faceplate
    const bodyEl = document.createElement('div');
    bodyEl.className = 'rack-unit__body';

    chassis.append(header, bodyEl);
    unitEl.append(leftEar, chassis, rightEar);

    return {
      unitEl,
      bodyEl,
      controls: {
        collapseBtn,
        muteBtn,
        soloBtn,
        volKnob,
        revKnob,
        dlyKnob,
        knobs: [volKnob, revKnob, dlyKnob],
      },
    };
  }

  _renderEmptyState() {
    const existing = this.containerEl.querySelector('.rack-empty');
    if (this._units.length === 0) {
      if (!existing) {
        const empty = document.createElement('div');
        empty.className = 'rack-empty';
        empty.innerHTML = `
          <div class="rack-empty__plate">
            <div class="rack-empty__title">RACK EMPTY — NO MODULES MOUNTED</div>
            <div class="rack-empty__sub">Use <strong>+ ADD INSTRUMENT</strong> in the top transport bar or call <code>host_add_instrument</code> via WebMCP.</div>
          </div>
        `;
        this.containerEl.appendChild(empty);
      }
    } else if (existing) {
      existing.remove();
    }
  }

  /**
   * Serialize the complete rack session to a plain JSON-safe object.
   */
  serializeSession() {
    const transport = this.clock.getState();
    return {
      version: 2,
      savedAt: new Date().toISOString(),
      transport: {
        bpm: transport.bpm,
        swing: transport.swing,
        timeSignature: transport.timeSignature,
      },
      master: this.engine.getMasterState(),
      routing: this.router ? this.router.getState() : null,
      pianoRoll: this.pianoRoll ? this.pianoRoll.getState() : null,
      arranger: this.arranger ? this.arranger.getState() : null,
      units: this._units.map((u) => ({
        id: u.id,
        type: u.type,
        name: u.name,
        collapsed: u.collapsed,
        mixer: { ...u.mixer },
        state: u.instance.getState(),
      })),
    };
  }

  /**
   * Restore a complete session snapshot without destroying persisted IndexedDB samples.
   * @param {any} data
   */
  loadSession(data) {
    if (!data || typeof data !== 'object' || !Array.isArray(data.units)) {
      throw new Error('Invalid session JSON format.');
    }

    const wasPlaying = this.clock.isPlaying;
    if (wasPlaying) this.clock.stop();

    this._suppressSave = true;
    try {
      // Clear current units without deleting IndexedDB samples
      const existingIds = this._units.map((u) => u.id);
      for (const id of existingIds) {
        this.remove(id, { deleteSamples: false });
      }
      this._idCounters.clear();

      if (data.transport) {
        if (data.transport.bpm !== undefined) this.clock.setBpm(data.transport.bpm);
        if (data.transport.swing !== undefined) this.clock.setSwing(data.transport.swing);
        if (data.transport.timeSignature !== undefined) {
          this.clock.setTimeSignature(data.transport.timeSignature);
        }
      }

      if (data.master) {
        this.engine.setMasterState(data.master);
        this.emitMasterUiSync();
      }

      for (const unitData of data.units.slice(0, MAX_RACK_UNITS)) {
        if (!unitData || typeof unitData !== 'object') continue;
        const resolvedType = unitData.type === 'dr202' ? 'wd98' : unitData.type;
        if (!this._factories.has(resolvedType)) {
          console.warn(`[Rack] Skipping unknown instrument type "${unitData.type}"`);
          continue;
        }
        const resolvedName =
          unitData.type === 'dr202' && unitData.name === 'DR-202 Dr. Groove' ? 'WD98' : unitData.name;
        this.add(resolvedType, {
          id: unitData.id,
          name: resolvedName,
          collapsed: unitData.collapsed,
          mixer: unitData.mixer,
          state: unitData.state,
        });
      }

      if (this.router && data.routing) {
        this.router.setState(data.routing);
      }
      if (this.pianoRoll) {
        if (data.pianoRoll) {
          this.pianoRoll.setState(data.pianoRoll);
        } else {
          this.pianoRoll.seedDefaultClips();
        }
      }
      if (this.arranger) {
        if (data.arranger) {
          this.arranger.setState(data.arranger);
        } else {
          this.arranger.seedDefaultScenes();
        }
      }
    } finally {
      this._suppressSave = false;
    }

    this.saveToStorage();
    this._emitRackChange();
  }

  /**
   * Boot default starter rack: 1 WD98 Groovebox + 1 AURORA-X Synth.
   */
  loadDefaultSession() {
    this.loadSession({
      version: 1,
      transport: { bpm: 94, swing: 55, timeSignature: '4/4' },
      master: {
        masterVolume: 0.86,
        reverbReturn: 0.38,
        reverbDecay: 2.0,
        reverbDamp: 4600,
        delayReturn: 0.32,
        delayFeedback: 0.36,
        delayDivision: 0.75,
        masterDrive: 0.14,
        limiterThreshold: -4,
      },
      units: [
        {
          id: 'wd98_1',
          type: 'wd98',
          name: 'WD98',
          collapsed: false,
          mixer: { volume: 0.9, mute: false, solo: false, reverbSend: 0.16, delaySend: 0.08 },
        },
        {
          id: 'aurora_1',
          type: 'aurora-x',
          name: 'AURORA-X Synth',
          collapsed: false,
          mixer: { volume: 0.64, mute: false, solo: false, reverbSend: 0.18, delaySend: 0.14 },
        },
      ],
    });
  }

  scheduleSave() {
    if (this._suppressSave) return;
    if (this._saveTimer) clearTimeout(this._saveTimer);
    this._saveTimer = window.setTimeout(() => {
      this.saveToStorage();
    }, 250);
  }

  saveToStorage() {
    if (this._suppressSave) return;
    try {
      const json = JSON.stringify(this.serializeSession());
      localStorage.setItem(STORAGE_KEY, json);
    } catch (err) {
      console.warn('[Rack] Failed to save session to localStorage:', err);
    }
  }

  restoreFromStorage() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return false;
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.units) && parsed.units.length > 0) {
        this.loadSession(parsed);
        return true;
      }
    } catch (err) {
      console.warn('[Rack] Failed to restore session from localStorage:', err);
    }
    return false;
  }

  exportSessionJSON() {
    return JSON.stringify(this.serializeSession(), null, 2);
  }
}
