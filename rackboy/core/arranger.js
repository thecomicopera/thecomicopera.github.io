/**
 * @fileoverview AR-01 Hardware Scene Arranger & Song Mode Engine (`core/arranger.js`).
 *
 * Captures and launches complete rack scenes (Piano Roll clips, instrument
 * patterns/synth states, and channel mutes) with:
 * - Sample-accurate bar-boundary quantized scene launches (works in any meter)
 * - LOOP mode (jam/edit a single scene; click another to queue on next bar)
 * - SONG mode (auto-chains ordered scenes for each scene's configured bar count)
 * - Inline scene creation (+ CAPTURE), update (CAP), duplicate, reorder, rename,
 *   bar-length cycling (1B / 2B / 4B / 8B), and delete
 * - Full session serialization and WebMCP control
 */

import { clamp } from './instrument-contract.js';

const SCENE_COLORS = ['#E0771C', '#6E1A1F', '#5E6233', '#3B3632', '#C9650F', '#842329'];
const BAR_OPTIONS = [1, 2, 4, 8];
const MAX_SCENES = 32;
const SAFE_ID_RE = /^[a-zA-Z0-9_-]{1,32}$/;
const SAFE_HEX_RE = /^#[0-9a-fA-F]{6}$/;

function sanitizeSceneName(name, fallback) {
  const clean = typeof name === 'string' ? name.replace(/[\r\n\t]+/g, ' ').trim() : '';
  return (clean || fallback).toUpperCase().slice(0, 16);
}

function sanitizeSceneColor(color, idx = 0) {
  return typeof color === 'string' && SAFE_HEX_RE.test(color.trim())
    ? color.trim()
    : SCENE_COLORS[idx % SCENE_COLORS.length];
}

let nextSceneNum = 1;
function makeSceneId(existing = []) {
  while (existing.some((s) => s.id === `scene_${nextSceneNum}`)) {
    nextSceneNum += 1;
  }
  return `scene_${nextSceneNum++}`;
}

function cloneDeep(obj) {
  return JSON.parse(JSON.stringify(obj));
}

export class SceneArranger {
  /**
   * @param {{ containerEl: HTMLElement, clock: import('./clock.js').MasterClock, rack: import('./rack.js').RackManager, router: import('./router.js').ControlRouter, pianoRoll: import('./pianoroll.js').PianoRoll }} deps
   */
  constructor({ containerEl, clock, rack, router, pianoRoll }) {
    this.containerEl = containerEl;
    this.clock = clock;
    this.rack = rack;
    this.router = router;
    this.pianoRoll = pianoRoll;

    this.collapsed = false;
    /** @type {'loop' | 'song'} */
    this.mode = 'loop';
    /** @type {Array<{ id: string, name: string, bars: number, color: string, snapshot: { pianoRollTracks: any, instrumentStates: Record<string, any>, mutes: Record<string, boolean> } }>} */
    this.scenes = [];
    this.activeSceneId = null;
    this.queuedSceneId = null;

    this._barsElapsedInScene = 0;
    this._sceneStartSongBeat = 0;

    // DOM refs
    this._rootEl = null;
    this._chevronEl = null;
    this._loopBtnEl = null;
    this._songBtnEl = null;
    this._statusBadgeEl = null;
    this._stripEl = null;
    this._progressEls = new Map();
    this._rafId = null;

    // Wire sample-accurate bar-boundary scene engine
    this.clock.onBarBoundary((bar, songBeat) => {
      this._onBarBoundary(bar, songBeat);
    });

    this.clock.onStop(() => {
      this.queuedSceneId = null;
      this._barsElapsedInScene = 0;
      this._sceneStartSongBeat = 0;
      this.render();
    });

    this._buildUI();
    this._startProgressLoop();
  }

  // === Snapshot Capture & Apply ===

  captureLiveSnapshot() {
    const instrumentStates = {};
    const mutes = {};
    for (const unit of this.rack.list()) {
      try {
        instrumentStates[unit.id] = cloneDeep(unit.instance.getState());
      } catch {
        // ignore
      }
      mutes[unit.id] = Boolean(unit.mixer?.mute);
    }
    return {
      pianoRollTracks: this.pianoRoll ? this.pianoRoll.getTracksSnapshot() : {},
      instrumentStates,
      mutes,
    };
  }

  _applySceneSnapshot(scene) {
    if (!scene?.snapshot) return;
    const snap = scene.snapshot;

    if (this.pianoRoll && snap.pianoRollTracks) {
      this.pianoRoll.applyTracksSnapshot(snap.pianoRollTracks);
    }

    for (const unit of this.rack.list()) {
      const instState = snap.instrumentStates?.[unit.id];
      if (instState) {
        try {
          unit.instance.setState(cloneDeep(instState));
        } catch (err) {
          console.error(`[SceneArranger] Failed applying state to ${unit.id}:`, err);
        }
      }
      if (snap.mutes && snap.mutes[unit.id] !== undefined) {
        this.rack.setMixer(unit.id, { mute: Boolean(snap.mutes[unit.id]) });
      }
    }
  }

  /**
   * Build 4 cohesive starter scenes (INTRO, GROOVE, CHORUS, BREAK) from the
   * current default rack so users can immediately test Song Mode & Scene Launch.
   */
  seedDefaultScenes() {
    const base = this.captureLiveSnapshot();

    // 1. INTRO: Filtered hats + rimshot on WD98, moody filtered Cm7-Fm7 chords on AURORA-X
    const introSnap = cloneDeep(base);
    if (introSnap.instrumentStates.wd98_1) {
      const w = introSnap.instrumentStates.wd98_1;
      w.knobs.cutoff = 2400;
      w.knobs.drive = 0.24;
      for (const t of ['kick', 'snare', 'clap', 'bass', 'oh', 'crash']) {
        if (Array.isArray(w.patterns?.[t])) {
          w.patterns[t].forEach((s) => {
            s.active = false;
          });
        }
      }
    }
    if (introSnap.instrumentStates.aurora_1) {
      introSnap.instrumentStates.aurora_1.params.filter.cutoff = 1150;
      introSnap.instrumentStates.aurora_1.params.filter.resonance = 3.2;
    }

    // 2. GROOVE: Full starter beat + polyphonic chord progression
    const grooveSnap = cloneDeep(base);

    // 3. CHORUS: Brighter AURORA-X + octave melody sparkles + WD98 claps & crash
    const chorusSnap = cloneDeep(base);
    if (chorusSnap.instrumentStates.wd98_1) {
      const w = chorusSnap.instrumentStates.wd98_1;
      w.knobs.cutoff = 16500;
      if (w.patterns?.crash?.[0]) {
        w.patterns.crash[0].active = true;
        w.patterns.crash[0].vel = 0.65;
      }
      for (const idx of [4, 12, 20, 28]) {
        if (w.patterns?.clap?.[idx]) {
          w.patterns.clap[idx].active = true;
          w.patterns.clap[idx].vel = 0.78;
        }
      }
    }
    if (chorusSnap.instrumentStates.aurora_1) {
      chorusSnap.instrumentStates.aurora_1.params.filter.cutoff = 5200;
      chorusSnap.instrumentStates.aurora_1.params.filter.resonance = 5.6;
    }
    if (chorusSnap.pianoRollTracks.aurora_1?.notes) {
      chorusSnap.pianoRollTracks.aurora_1.notes.push(
        { note: 75, startBeat: 0, duration: 0.5, velocity: 0.84 },
        { note: 79, startBeat: 2.0, duration: 0.5, velocity: 0.86 },
        { note: 77, startBeat: 4.0, duration: 0.5, velocity: 0.84 },
        { note: 79, startBeat: 6.0, duration: 0.5, velocity: 0.88 }
      );
    }

    // 4. BREAK: Sparse half-time breakdown + sustained atmospheric chords
    const breakSnap = cloneDeep(base);
    if (breakSnap.instrumentStates.wd98_1) {
      const w = breakSnap.instrumentStates.wd98_1;
      w.knobs.cutoff = 3800;
      for (const t of Object.keys(w.patterns || {})) {
        w.patterns[t].forEach((s) => {
          s.active = false;
          if ('mod' in s) s.mod = 'normal';
        });
      }
      if (w.patterns.kick?.[0]) w.patterns.kick[0].active = true;
      if (w.patterns.kick?.[16]) w.patterns.kick[16].active = true;
      if (w.patterns.snare?.[8]) {
        w.patterns.snare[8].active = true;
        w.patterns.snare[8].mod = 'flam';
      }
      if (w.patterns.snare?.[24]) {
        w.patterns.snare[24].active = true;
        w.patterns.snare[24].mod = 'roll2';
      }
      if (w.patterns.oh?.[14]) w.patterns.oh[14].active = true;
      if (w.patterns.bass?.[0]) {
        w.patterns.bass[0].active = true;
        w.patterns.bass[0].note = 36;
      }
      if (w.patterns.bass?.[16]) {
        w.patterns.bass[16].active = true;
        w.patterns.bass[16].note = 32;
      }
    }
    if (breakSnap.instrumentStates.aurora_1) {
      breakSnap.instrumentStates.aurora_1.params.filter.cutoff = 1750;
      breakSnap.instrumentStates.aurora_1.params.effects.reverb.enabled = true;
      breakSnap.instrumentStates.aurora_1.params.effects.reverb.mix = 0.45;
    }
    if (breakSnap.pianoRollTracks.aurora_1) {
      breakSnap.pianoRollTracks.aurora_1 = {
        loopBars: 2,
        muted: false,
        notes: [
          { note: 60, startBeat: 0, duration: 3.5, velocity: 0.72 },
          { note: 63, startBeat: 0, duration: 3.5, velocity: 0.7 },
          { note: 67, startBeat: 0, duration: 3.5, velocity: 0.72 },
          { note: 56, startBeat: 4, duration: 3.5, velocity: 0.72 },
          { note: 60, startBeat: 4, duration: 3.5, velocity: 0.7 },
          { note: 67, startBeat: 4, duration: 3.5, velocity: 0.74 },
        ],
      };
    }

    nextSceneNum = 5;
    this.scenes = [
      { id: 'scene_1', name: 'INTRO', bars: 2, color: SCENE_COLORS[0], snapshot: introSnap },
      { id: 'scene_2', name: 'GROOVE', bars: 2, color: SCENE_COLORS[1], snapshot: grooveSnap },
      { id: 'scene_3', name: 'CHORUS', bars: 2, color: SCENE_COLORS[2], snapshot: chorusSnap },
      { id: 'scene_4', name: 'BREAK', bars: 2, color: SCENE_COLORS[3], snapshot: breakSnap },
    ];
    this.mode = 'loop';
    this.activeSceneId = 'scene_2'; // Start ready on full GROOVE
    this.queuedSceneId = null;
    this._barsElapsedInScene = 0;
    this._sceneStartSongBeat = 0;
    this.render();
  }

  // === Playback & Bar-Boundary Transition Engine ===

  _onBarBoundary(bar, songBeat) {
    if (this.scenes.length === 0) return;

    // Bar 1 of playback: anchor scene start without skipping scene 1
    if (bar === 1) {
      this._barsElapsedInScene = 0;
      this._sceneStartSongBeat = songBeat;
      this.pianoRoll?.setSceneStartBeat(songBeat);
      this.clock.resetSceneStepPhase();

      if (this.mode === 'song' && this.scenes.length > 0 && !this.activeSceneId) {
        this.activeSceneId = this.scenes[0].id;
        this._applySceneSnapshot(this.scenes[0]);
      }
      this.render();
      return;
    }

    // 1. Honor manually queued scene first
    if (this.queuedSceneId) {
      const target = this.scenes.find((s) => s.id === this.queuedSceneId);
      this.queuedSceneId = null;
      if (target) {
        this._commitSceneSwitch(target, songBeat, { autoSavePrevious: this.mode === 'loop' });
        return;
      }
    }

    // 2. Song Mode automatic progression across ordered scenes
    const currentIdx = this.scenes.findIndex((s) => s.id === this.activeSceneId);
    const currentScene = currentIdx >= 0 ? this.scenes[currentIdx] : this.scenes[0];
    this._barsElapsedInScene += 1;

    if (this.mode === 'song' && currentScene && this._barsElapsedInScene >= currentScene.bars) {
      const nextIdx = (Math.max(0, currentIdx) + 1) % this.scenes.length;
      const nextScene = this.scenes[nextIdx];
      this._commitSceneSwitch(nextScene, songBeat, { autoSavePrevious: false });
      return;
    }

    this.render();
  }

  _commitSceneSwitch(scene, songBeat, { autoSavePrevious = false } = {}) {
    if (autoSavePrevious && this.activeSceneId && this.activeSceneId !== scene.id) {
      const prev = this.scenes.find((s) => s.id === this.activeSceneId);
      if (prev) prev.snapshot = this.captureLiveSnapshot();
    }

    this.router?.allNotesOff();
    this.activeSceneId = scene.id;
    this._barsElapsedInScene = 0;
    this._sceneStartSongBeat = songBeat;
    this.clock.resetSceneStepPhase();
    this.pianoRoll?.setSceneStartBeat(songBeat);
    this._applySceneSnapshot(scene);
    this.render();
  }

  // === Public & WebMCP Operations ===

  setMode(mode) {
    if (mode !== 'loop' && mode !== 'song') {
      throw new Error(`Invalid arranger mode "${mode}". Use "loop" or "song".`);
    }
    this.mode = mode;
    if (mode === 'song' && !this.clock.isPlaying && this.scenes.length > 0) {
      // Optionally keep active scene ready; user can launch from any scene
    }
    this.render();
    this.rack.scheduleSave();
    return { mode: this.mode, activeSceneId: this.activeSceneId };
  }

  launchScene(sceneId, { immediate = false } = {}) {
    const target = this.scenes.find((s) => s.id === sceneId);
    if (!target) throw new Error(`Scene "${sceneId}" not found.`);

    if (this.clock.isPlaying && !immediate) {
      if (sceneId === this.activeSceneId) {
        this.queuedSceneId = null;
      } else {
        this.queuedSceneId = sceneId;
      }
      this.render();
      return { ok: true, status: 'queued', activeSceneId: this.activeSceneId, queuedSceneId: this.queuedSceneId };
    }

    const curBeat = this.clock.isPlaying ? Math.max(0, this.clock.getPlayheadBeat()) : 0;
    this.queuedSceneId = null;
    this._commitSceneSwitch(target, curBeat, { autoSavePrevious: !this.clock.isPlaying || this.mode === 'loop' });
    this.rack.scheduleSave();
    return { ok: true, status: 'active', activeSceneId: this.activeSceneId };
  }

  captureScene({ sceneId, name, bars, color } = {}) {
    const snapshot = this.captureLiveSnapshot();

    if (sceneId) {
      const existing = this.scenes.find((s) => s.id === sceneId);
      if (!existing) throw new Error(`Scene "${sceneId}" not found.`);
      existing.snapshot = snapshot;
      if (name !== undefined && String(name).trim()) existing.name = sanitizeSceneName(name, existing.name);
      if (BAR_OPTIONS.includes(Number(bars))) existing.bars = Number(bars);
      if (color) existing.color = sanitizeSceneColor(color);
      this.render();
      this.rack.scheduleSave();
      return { ok: true, updated: true, scene: this._summarizeScene(existing) };
    }

    if (this.scenes.length >= MAX_SCENES) {
      throw new Error(`Maximum scene limit (${MAX_SCENES}) reached.`);
    }

    const id = makeSceneId(this.scenes);
    const scene = {
      id,
      name: sanitizeSceneName(name, `SCENE ${this.scenes.length + 1}`),
      bars: BAR_OPTIONS.includes(Number(bars)) ? Number(bars) : 2,
      color: sanitizeSceneColor(color, this.scenes.length),
      snapshot,
    };
    this.scenes.push(scene);
    this.activeSceneId = id;
    this.render();
    this.rack.scheduleSave();
    return { ok: true, created: true, scene: this._summarizeScene(scene) };
  }

  updateScene(sceneId, { name, bars, color } = {}) {
    const scene = this.scenes.find((s) => s.id === sceneId);
    if (!scene) throw new Error(`Scene "${sceneId}" not found.`);
    if (name !== undefined && String(name).trim()) scene.name = sanitizeSceneName(name, scene.name);
    if (BAR_OPTIONS.includes(Number(bars))) scene.bars = Number(bars);
    if (color) scene.color = sanitizeSceneColor(color);
    this.render();
    this.rack.scheduleSave();
    return { ok: true, scene: this._summarizeScene(scene) };
  }

  duplicateScene(sceneId, name) {
    if (this.scenes.length >= MAX_SCENES) {
      throw new Error(`Maximum scene limit (${MAX_SCENES}) reached.`);
    }
    const src = this.scenes.find((s) => s.id === sceneId);
    if (!src) throw new Error(`Scene "${sceneId}" not found.`);
    const id = makeSceneId(this.scenes);
    const copy = {
      id,
      name: sanitizeSceneName(name, `${src.name} B`),
      bars: src.bars,
      color: SCENE_COLORS[this.scenes.length % SCENE_COLORS.length],
      snapshot: cloneDeep(src.snapshot),
    };
    const idx = this.scenes.indexOf(src);
    this.scenes.splice(idx + 1, 0, copy);
    this.render();
    this.rack.scheduleSave();
    return { ok: true, scene: this._summarizeScene(copy) };
  }

  deleteScene(sceneId) {
    if (this.scenes.length <= 1) {
      throw new Error('Cannot delete the last remaining scene.');
    }
    const idx = this.scenes.findIndex((s) => s.id === sceneId);
    if (idx === -1) throw new Error(`Scene "${sceneId}" not found.`);
    this.scenes.splice(idx, 1);
    if (this.queuedSceneId === sceneId) this.queuedSceneId = null;
    if (this.activeSceneId === sceneId) {
      const next = this.scenes[Math.min(idx, this.scenes.length - 1)];
      this.activeSceneId = next.id;
      this._applySceneSnapshot(next);
    }
    this.render();
    this.rack.scheduleSave();
    return { ok: true, removedId: sceneId, activeSceneId: this.activeSceneId };
  }

  moveScene(sceneId, delta) {
    const idx = this.scenes.findIndex((s) => s.id === sceneId);
    if (idx === -1) return false;
    const nextIdx = clamp(idx + delta, 0, this.scenes.length - 1);
    if (nextIdx === idx) return false;
    const [item] = this.scenes.splice(idx, 1);
    this.scenes.splice(nextIdx, 0, item);
    this.render();
    this.rack.scheduleSave();
    return true;
  }

  reorderScenes(orderIds) {
    if (!Array.isArray(orderIds)) throw new Error('order must be an array of scene IDs.');
    const byId = new Map(this.scenes.map((s) => [s.id, s]));
    const reordered = [];
    for (const id of orderIds) {
      if (byId.has(id)) {
        reordered.push(byId.get(id));
        byId.delete(id);
      }
    }
    // Append any omitted scenes so nothing is silently lost
    for (const leftover of byId.values()) reordered.push(leftover);
    this.scenes = reordered;
    this.render();
    this.rack.scheduleSave();
    return { ok: true, order: this.scenes.map((s) => s.id) };
  }

  _summarizeScene(scene) {
    const noteCounts = {};
    for (const [tId, tr] of Object.entries(scene.snapshot?.pianoRollTracks || {})) {
      if (tr?.notes?.length) noteCounts[tId] = tr.notes.length;
    }
    return {
      id: scene.id,
      name: scene.name,
      bars: scene.bars,
      color: scene.color,
      noteCounts,
      mutes: scene.snapshot?.mutes || {},
    };
  }

  getSummaryState() {
    return {
      mode: this.mode,
      activeSceneId: this.activeSceneId,
      queuedSceneId: this.queuedSceneId,
      barInScene: this._barsElapsedInScene + 1,
      totalBars: this.scenes.reduce((acc, s) => acc + s.bars, 0),
      scenes: this.scenes.map((s) => this._summarizeScene(s)),
    };
  }

  getState() {
    // Refresh active scene snapshot in LOOP mode when stopped so saved sessions stay current
    if (!this.clock.isPlaying && this.activeSceneId) {
      const active = this.scenes.find((s) => s.id === this.activeSceneId);
      if (active) active.snapshot = this.captureLiveSnapshot();
    }
    return {
      collapsed: this.collapsed,
      mode: this.mode,
      activeSceneId: this.activeSceneId,
      scenes: cloneDeep(this.scenes),
    };
  }

  setState(data) {
    if (!data || typeof data !== 'object' || !Array.isArray(data.scenes) || data.scenes.length === 0) {
      this.seedDefaultScenes();
      return;
    }
    this.setCollapsed(Boolean(data.collapsed));
    this.mode = data.mode === 'song' ? 'song' : 'loop';

    const seenIds = new Set();
    const sanitizedScenes = [];
    for (const raw of data.scenes.slice(0, MAX_SCENES)) {
      if (!raw || typeof raw !== 'object') continue;
      const rawId = typeof raw.id === 'string' && SAFE_ID_RE.test(raw.id) ? raw.id : null;
      const id = rawId && !seenIds.has(rawId) ? rawId : makeSceneId(sanitizedScenes);
      seenIds.add(id);

      const barsNum = Number(raw.bars);
      const bars = BAR_OPTIONS.includes(barsNum) ? barsNum : 2;
      sanitizedScenes.push({
        id,
        name: sanitizeSceneName(raw.name, `SCENE ${sanitizedScenes.length + 1}`),
        bars,
        color: sanitizeSceneColor(raw.color, sanitizedScenes.length),
        snapshot: raw.snapshot && typeof raw.snapshot === 'object' ? cloneDeep(raw.snapshot) : this.captureLiveSnapshot(),
      });
    }

    if (sanitizedScenes.length === 0) {
      this.seedDefaultScenes();
      return;
    }

    this.scenes = sanitizedScenes;
    this.activeSceneId = this.scenes.some((s) => s.id === data.activeSceneId) ? data.activeSceneId : this.scenes[0].id;
    this.queuedSceneId = null;
    this._barsElapsedInScene = 0;
    this._sceneStartSongBeat = 0;
    this.render();
  }

  // === UI Construction & Smooth Progress Loop ===

  setCollapsed(collapsed) {
    this.collapsed = Boolean(collapsed);
    this._rootEl?.classList.toggle('is-collapsed', this.collapsed);
    if (this._chevronEl) {
      this._chevronEl.textContent = this.collapsed ? '▸' : '▾';
      this._chevronEl.setAttribute('aria-expanded', String(!this.collapsed));
    }
    this.rack.scheduleSave();
  }

  _buildUI() {
    const root = document.createElement('section');
    root.className = 'rack-unit rack-unit--arranger';
    root.style.setProperty('--unit-accent', 'var(--amber)');
    this._rootEl = root;

    const leftEar = document.createElement('div');
    leftEar.className = 'rack-unit__ear rack-unit__ear--left';
    leftEar.innerHTML = '<span class="rack-screw"></span><span class="rack-screw"></span>';

    const rightEar = document.createElement('div');
    rightEar.className = 'rack-unit__ear rack-unit__ear--right';
    rightEar.innerHTML = '<span class="rack-screw"></span><span class="rack-screw"></span>';

    const chassis = document.createElement('div');
    chassis.className = 'rack-unit__chassis';

    // Header
    const header = document.createElement('header');
    header.className = 'rack-unit__header arr-header';

    const leftGroup = document.createElement('div');
    leftGroup.className = 'rack-unit__title-group';

    const collapseBtn = document.createElement('button');
    collapseBtn.type = 'button';
    collapseBtn.className = 'hw-icon-btn';
    collapseBtn.textContent = '▾';
    collapseBtn.title = 'Collapse / Expand Scene Arranger';
    collapseBtn.setAttribute('aria-expanded', 'true');
    collapseBtn.addEventListener('click', () => this.setCollapsed(!this.collapsed));
    this._chevronEl = collapseBtn;

    const led = document.createElement('span');
    led.className = 'hw-led hw-led--on';
    led.style.setProperty('--led-color', 'var(--amber)');

    const titleEl = document.createElement('h2');
    titleEl.className = 'rack-unit__name';
    titleEl.textContent = 'AR-01 SCENE ARRANGER';

    this._statusBadgeEl = document.createElement('span');
    this._statusBadgeEl.className = 'rack-unit__id';
    this._statusBadgeEl.textContent = 'LOOP · 0/0';

    leftGroup.append(collapseBtn, led, titleEl, this._statusBadgeEl);

    // Right Controls: LOOP / SONG + CAP + +NEW
    const rightGroup = document.createElement('div');
    rightGroup.className = 'arr-toolbar';

    const modeGroup = document.createElement('div');
    modeGroup.className = 'pr-btn-group';

    this._loopBtnEl = document.createElement('button');
    this._loopBtnEl.type = 'button';
    this._loopBtnEl.className = 'hw-btn hw-btn--xs';
    this._loopBtnEl.textContent = 'LOOP';
    this._loopBtnEl.title = 'Loop active scene (click another scene to queue launch on next bar)';
    this._loopBtnEl.addEventListener('click', () => this.setMode('loop'));

    this._songBtnEl = document.createElement('button');
    this._songBtnEl.type = 'button';
    this._songBtnEl.className = 'hw-btn hw-btn--xs';
    this._songBtnEl.textContent = 'SONG';
    this._songBtnEl.title = 'Play scenes sequentially in arrangement order';
    this._songBtnEl.addEventListener('click', () => this.setMode('song'));

    modeGroup.append(this._loopBtnEl, this._songBtnEl);

    const updateActiveBtn = document.createElement('button');
    updateActiveBtn.type = 'button';
    updateActiveBtn.className = 'hw-btn hw-btn--xs';
    updateActiveBtn.textContent = 'UPDATE SCENE';
    updateActiveBtn.title = 'Overwrite active scene snapshot with current live rack & Piano Roll state';
    updateActiveBtn.addEventListener('click', () => {
      if (this.activeSceneId) {
        this.captureScene({ sceneId: this.activeSceneId });
      }
    });

    const newSceneBtn = document.createElement('button');
    newSceneBtn.type = 'button';
    newSceneBtn.className = 'hw-btn hw-btn--xs hw-btn--accent';
    newSceneBtn.textContent = '+ CAPTURE SCENE';
    newSceneBtn.title = 'Capture current rack & Piano Roll state as a new scene';
    newSceneBtn.addEventListener('click', () => {
      this.captureScene({});
    });

    rightGroup.append(modeGroup, updateActiveBtn, newSceneBtn);
    header.append(leftGroup, rightGroup);

    // Body: Horizontal Scene Pads Strip
    const body = document.createElement('div');
    body.className = 'rack-unit__body arr-body';

    this._stripEl = document.createElement('div');
    this._stripEl.className = 'arr-strip';

    body.appendChild(this._stripEl);
    chassis.append(header, body);
    root.append(leftEar, chassis, rightEar);
    this.containerEl.appendChild(root);
  }

  _startProgressLoop() {
    const tick = () => {
      this._rafId = requestAnimationFrame(tick);
      if (this.collapsed || !this.clock.isPlaying || !this.activeSceneId) return;
      const scene = this.scenes.find((s) => s.id === this.activeSceneId);
      const barEl = this._progressEls.get(this.activeSceneId);
      if (!scene || !barEl) return;

      const songBeat = Math.max(0, this.clock.getPlayheadBeat());
      const sceneBeats = Math.max(1, scene.bars * this.clock.beatsPerBar);
      const elapsedBeats = Math.max(0, songBeat - this._sceneStartSongBeat);
      const pct = ((elapsedBeats % sceneBeats) / sceneBeats) * 100;
      barEl.style.width = `${pct.toFixed(1)}%`;
    };
    this._rafId = requestAnimationFrame(tick);
  }

  render() {
    if (!this._stripEl) return;

    this._loopBtnEl?.classList.toggle('is-active', this.mode === 'loop');
    this._songBtnEl?.classList.toggle('is-active', this.mode === 'song');

    const activeIdx = this.scenes.findIndex((s) => s.id === this.activeSceneId);
    const activeScene = activeIdx >= 0 ? this.scenes[activeIdx] : null;
    const totalBars = this.scenes.reduce((sum, s) => sum + s.bars, 0);

    if (this._statusBadgeEl) {
      if (activeScene) {
        const barNum = Math.min(activeScene.bars, this._barsElapsedInScene + 1);
        this._statusBadgeEl.textContent = `${this.mode.toUpperCase()} · ${activeIdx + 1}/${this.scenes.length} · BAR ${barNum}/${activeScene.bars} (${totalBars}B SONG)`;
      } else {
        this._statusBadgeEl.textContent = `${this.mode.toUpperCase()} · NO SCENES`;
      }
    }

    this._stripEl.innerHTML = '';
    this._progressEls.clear();

    this.scenes.forEach((scene, idx) => {
      const isActive = scene.id === this.activeSceneId;
      const isQueued = scene.id === this.queuedSceneId;

      const card = document.createElement('div');
      card.className = `arr-scene${isActive ? ' is-active' : ''}${isQueued ? ' is-queued' : ''}`;
      card.style.setProperty('--scene-color', sanitizeSceneColor(scene.color, idx));

      const ledBar = document.createElement('div');
      ledBar.className = 'arr-scene__led';

      const mainBtn = document.createElement('button');
      mainBtn.type = 'button';
      mainBtn.className = 'arr-scene__launch';
      mainBtn.title = isActive
        ? `Active scene (${scene.bars} bars). Double-click name to rename.`
        : `Click to launch "${scene.name}" ${this.clock.isPlaying ? 'on next bar' : 'immediately'}`;

      const idxSpan = document.createElement('span');
      idxSpan.className = 'arr-scene__idx';
      idxSpan.textContent = String(idx + 1).padStart(2, '0');

      const nameSpan = document.createElement('span');
      nameSpan.className = 'arr-scene__name';
      nameSpan.textContent = scene.name;

      const tagSpan = document.createElement('span');
      tagSpan.className = 'arr-scene__tag';
      tagSpan.textContent = isQueued ? 'NEXT' : isActive ? 'LIVE' : '';

      mainBtn.append(idxSpan, nameSpan, tagSpan);
      mainBtn.addEventListener('click', () => {
        this.launchScene(scene.id);
      });
      mainBtn.addEventListener('dblclick', (e) => {
        e.stopPropagation();
        const nextName = window.prompt('Rename scene:', scene.name);
        if (nextName && nextName.trim()) {
          this.updateScene(scene.id, { name: nextName });
        }
      });

      const footer = document.createElement('div');
      footer.className = 'arr-scene__footer';

      const barsBtn = document.createElement('button');
      barsBtn.type = 'button';
      barsBtn.className = 'arr-mini-btn arr-mini-btn--bars';
      barsBtn.textContent = `${scene.bars}B`;
      barsBtn.title = 'Click to cycle scene bar length (1B / 2B / 4B / 8B)';
      barsBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const nextBars = BAR_OPTIONS[(BAR_OPTIONS.indexOf(scene.bars) + 1) % BAR_OPTIONS.length];
        this.updateScene(scene.id, { bars: nextBars });
      });

      const leftBtn = document.createElement('button');
      leftBtn.type = 'button';
      leftBtn.className = 'arr-mini-btn';
      leftBtn.textContent = '◀';
      leftBtn.title = 'Move scene left';
      leftBtn.disabled = idx === 0;
      leftBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.moveScene(scene.id, -1);
      });

      const rightBtn = document.createElement('button');
      rightBtn.type = 'button';
      rightBtn.className = 'arr-mini-btn';
      rightBtn.textContent = '▶';
      rightBtn.title = 'Move scene right';
      rightBtn.disabled = idx === this.scenes.length - 1;
      rightBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.moveScene(scene.id, 1);
      });

      const dupBtn = document.createElement('button');
      dupBtn.type = 'button';
      dupBtn.className = 'arr-mini-btn';
      dupBtn.textContent = '⧉';
      dupBtn.title = 'Duplicate scene';
      dupBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.duplicateScene(scene.id);
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'arr-mini-btn arr-mini-btn--del';
      delBtn.textContent = '×';
      delBtn.title = 'Delete scene';
      delBtn.disabled = this.scenes.length <= 1;
      delBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.deleteScene(scene.id);
      });

      footer.append(barsBtn, leftBtn, rightBtn, dupBtn, delBtn);

      const progWrap = document.createElement('div');
      progWrap.className = 'arr-scene__prog';
      const progFill = document.createElement('div');
      progFill.className = 'arr-scene__prog-fill';
      if (!isActive || !this.clock.isPlaying) progFill.style.width = '0%';
      progWrap.appendChild(progFill);
      this._progressEls.set(scene.id, progFill);

      card.append(ledBar, mainBtn, footer, progWrap);
      this._stripEl.appendChild(card);
    });
  }
}
