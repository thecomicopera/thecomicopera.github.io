/**
 * @fileoverview PR-01 Multi-Track Polyphonic Piano Roll & Control Router UI.
 *
 * Features:
 * - Routes polyphonic clips (notes with startBeat, duration, velocity) to any
 *   racked instrument via `core/router.js` (`noteOn`/`noteOff`)
 * - Automatically switches to labeled Drum Map mode for instruments providing
 *   `getNoteMap()` (e.g. WD98) and Piano mode for synths (AURORA-X, MS-01)
 * - Loop lengths (1, 2, 4 bars), Grid Snap (1/4, 1/8, 1/16, 1/8T triplets)
 * - Direct manipulation: click to add, drag to move pitch/time, drag right edge
 *   to resize duration, right-click/dblclick to delete, drag velocity bars
 * - MIDI Channel assignment per instrument (OMNI / Ch 1-16) ready for Web MIDI
 * - Full serialization for localStorage/JSON sessions & WebMCP control
 */

import { clamp, midiToNoteName } from './instrument-contract.js';

const BLACK_KEY_OFFSETS = new Set([1, 3, 6, 8, 10]);
const PIANO_HIGH_MIDI = 83; // B5
const PIANO_LOW_MIDI = 36; // C2
const PIANO_ROW_H = 18;
const DRUM_ROW_H = 22;
const MAX_NOTES_PER_TRACK = 512;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

const SNAP_OPTIONS = [
  { id: '1/4', label: '1/4', beats: 1 },
  { id: '1/8', label: '1/8', beats: 0.5 },
  { id: '1/16', label: '1/16', beats: 0.25 },
  { id: '1/8T', label: '1/8T', beats: 1 / 3 },
];

let nextNoteUid = 1;
function makeNoteId() {
  return `n_${nextNoteUid++}`;
}

/**
 * Starter 2-bar polyphonic chord & melody clip for AURORA-X (in C minor,
 * matching WD98's Golden Era 94 starter bassline in C minor!).
 */
function createDefaultAuroraClip() {
  return {
    loopBars: 2,
    muted: false,
    notes: [
      // Bar 1: Cm7 chord pad/stab + top sparkle
      { id: makeNoteId(), note: 60, startBeat: 0, duration: 1.5, velocity: 0.72 },
      { id: makeNoteId(), note: 63, startBeat: 0, duration: 1.5, velocity: 0.7 },
      { id: makeNoteId(), note: 67, startBeat: 0, duration: 1.5, velocity: 0.74 },
      { id: makeNoteId(), note: 70, startBeat: 0, duration: 1.5, velocity: 0.68 },
      { id: makeNoteId(), note: 74, startBeat: 1.5, duration: 0.5, velocity: 0.82 },
      // Beat 2.5: Fm7 syncopated stab
      { id: makeNoteId(), note: 60, startBeat: 2.5, duration: 1.0, velocity: 0.7 },
      { id: makeNoteId(), note: 65, startBeat: 2.5, duration: 1.0, velocity: 0.74 },
      { id: makeNoteId(), note: 68, startBeat: 2.5, duration: 1.0, velocity: 0.76 },
      { id: makeNoteId(), note: 72, startBeat: 3.5, duration: 0.5, velocity: 0.85 },
      // Bar 2: AbMaj7 -> Bb6 turnaround
      { id: makeNoteId(), note: 56, startBeat: 4.0, duration: 1.5, velocity: 0.7 },
      { id: makeNoteId(), note: 60, startBeat: 4.0, duration: 1.5, velocity: 0.72 },
      { id: makeNoteId(), note: 63, startBeat: 4.0, duration: 1.5, velocity: 0.74 },
      { id: makeNoteId(), note: 67, startBeat: 4.0, duration: 1.5, velocity: 0.7 },
      { id: makeNoteId(), note: 70, startBeat: 5.5, duration: 0.5, velocity: 0.8 },
      { id: makeNoteId(), note: 58, startBeat: 6.5, duration: 1.25, velocity: 0.72 },
      { id: makeNoteId(), note: 62, startBeat: 6.5, duration: 1.25, velocity: 0.74 },
      { id: makeNoteId(), note: 65, startBeat: 6.5, duration: 1.25, velocity: 0.76 },
      { id: makeNoteId(), note: 67, startBeat: 7.5, duration: 0.5, velocity: 0.86 },
    ],
  };
}

export class PianoRoll {
  /**
   * @param {{ containerEl: HTMLElement, clock: import('./clock.js').MasterClock, router: import('./router.js').ControlRouter, rack: import('./rack.js').RackManager }} deps
   */
  constructor({ containerEl, clock, router, rack }) {
    this.containerEl = containerEl;
    this.clock = clock;
    this.router = router;
    this.rack = rack;

    this.collapsed = false;
    this.activeTargetId = null;
    this.snapId = '1/16';
    this.recordArmed = false;
    this.recordQuantize = true;
    this.sceneStartBeat = 0;
    /** @type {Record<string, { loopBars: number, muted: boolean, notes: Array<{ id: string, note: number, startBeat: number, duration: number, velocity: number }> }>} */
    this.tracks = {};

    /** @type {Map<string, { targetId: string, noteObj: any, startSongBeat: number, loopBeats: number }>} */
    this._recordingNotes = new Map();

    // DOM refs
    this._rootEl = null;
    this._chevronEl = null;
    this._targetSelectEl = null;
    this._midiChSelectEl = null;
    this._activityLedEl = null;
    this._recBtnEl = null;
    this._quantBtnEl = null;
    this._muteBtnEl = null;
    this._loopBtns = new Map();
    this._snapBtns = new Map();
    this._noteCountEl = null;
    this._modeBadgeEl = null;
    this._scrollWrapEl = null;
    this._keysRailEl = null;
    this._gridEl = null;
    this._notesLayerEl = null;
    this._playheadEl = null;
    this._rulerEl = null;
    this._velLaneEl = null;

    this._playheadRafId = null;
    this._activityTimeout = null;
    this._rows = []; // [{ note, label, isBlack }]
    this._rowHeight = PIANO_ROW_H;

    // Wire clock lookahead playback, transport/meter changes, & stop cleanup
    this.clock.onBeatWindow((winStart, winEnd, beatToTime) => {
      this._scheduleBeatWindow(winStart, winEnd, beatToTime);
    });
    this.clock.onTransportChange(() => {
      this.render();
    });
    this.clock.onStop(() => {
      this.sceneStartBeat = 0;
      this._finalizeAllRecordingNotes();
      this.router.allNotesOff();
      this._updatePlayheadUI(-1);
    });

    // React to rack & route changes
    this.rack.onRackChange(() => {
      this._syncTargets();
      this.render();
    });
    this.router.onRouteChange(() => {
      this._syncMidiChannelSelect();
    });
    this.router.onActivity((ev) => {
      this._flashActivityLed();
      this._handleLiveRecordEvent(ev);
    });

    this._buildUI();
    this._startPlayheadLoop();
  }

  _getSnapBeats() {
    return SNAP_OPTIONS.find((s) => s.id === this.snapId)?.beats ?? 0.25;
  }

  _snapBeat(beat) {
    const step = this._getSnapBeats();
    return Math.round(beat / step) * step;
  }

  _ensureTrack(targetId) {
    if (!this.tracks[targetId]) {
      this.tracks[targetId] = {
        loopBars: 2,
        muted: false,
        notes: [],
      };
    }
    return this.tracks[targetId];
  }

  seedDefaultClips() {
    const targets = this.router.listTargets();
    const aurora = targets.find((t) => t.type === 'aurora-x');
    if (aurora) {
      this.tracks[aurora.id] = createDefaultAuroraClip();
      this.activeTargetId = aurora.id;
    } else if (targets.length > 0) {
      this.activeTargetId = targets[0].id;
    }
    this._syncTargets();
    this.render();
  }

  _syncTargets() {
    const targets = this.router.listTargets();
    const validIds = new Set(targets.map((t) => t.id));

    // Remove orphaned tracks only when instruments are gone? Keep tracks if user reloads,
    // just make sure activeTargetId points to a live instrument.
    if (!this.activeTargetId || !validIds.has(this.activeTargetId)) {
      const preferred = targets.find((t) => t.type === 'aurora-x' || t.type === 'mono-synth') || targets[0];
      this.activeTargetId = preferred ? preferred.id : null;
    }

    if (this._targetSelectEl) {
      this._targetSelectEl.innerHTML = '';
      if (targets.length === 0) {
        const opt = document.createElement('option');
        opt.value = '';
        opt.textContent = '(No instruments mounted)';
        this._targetSelectEl.appendChild(opt);
      } else {
        for (const t of targets) {
          const opt = document.createElement('option');
          opt.value = t.id;
          const count = this.tracks[t.id]?.notes?.length || 0;
          opt.textContent = `${t.id} — ${t.name}${count > 0 ? ` (${count})` : ''}`;
          this._targetSelectEl.appendChild(opt);
        }
        if (this.activeTargetId) {
          this._targetSelectEl.value = this.activeTargetId;
        }
      }
    }

    this._syncMidiChannelSelect();
  }

  _syncMidiChannelSelect() {
    if (!this._midiChSelectEl || !this.activeTargetId) return;
    const info = this.router.getTargetInfo(this.activeTargetId);
    if (!info) return;
    this._midiChSelectEl.value = info.channel === 'omni' ? 'omni' : String(info.channel);
  }

  _flashActivityLed() {
    if (!this._activityLedEl) return;
    this._activityLedEl.classList.add('hw-led--on');
    if (this._activityTimeout) clearTimeout(this._activityTimeout);
    this._activityTimeout = window.setTimeout(() => {
      this._activityLedEl?.classList.remove('hw-led--on');
    }, 90);
  }

  _getLoopBeats(track) {
    const bpb = this.clock.beatsPerBar || 4;
    return Math.max(bpb, (track?.loopBars || 2) * bpb);
  }

  _handleLiveRecordEvent(ev) {
    if (!this.recordArmed || !this.clock.isPlaying) return;
    if (!ev || ev.source === 'pianoroll') return;
    if (ev.type !== 'noteOn' && ev.type !== 'noteOff') return;

    const targetId = ev.targetId;
    if (!targetId || !this.rack.get(targetId)) return;
    const track = this._ensureTrack(targetId);
    const loopBeats = this._getLoopBeats(track);
    const key = `${targetId}:${ev.note}`;

    if (ev.type === 'noteOn') {
      if (track.notes.length >= MAX_NOTES_PER_TRACK) return;
      const songBeat = Math.max(0, this.clock.getPlayheadBeat());
      const relBeat = Math.max(0, songBeat - this.sceneStartBeat);
      let startBeat = ((relBeat % loopBeats) + loopBeats) % loopBeats;
      const snap = this._getSnapBeats();
      if (this.recordQuantize) {
        startBeat = Math.round(startBeat / snap) * snap;
        if (startBeat >= loopBeats) startBeat = 0;
      }

      const info = this.router.getTargetInfo(targetId);
      const defaultDur = info?.isDrumMap ? Math.min(0.25, snap) : Math.max(0.25, snap);
      const noteObj = {
        id: makeNoteId(),
        note: ev.note,
        startBeat: Number(startBeat.toFixed(4)),
        duration: Number(Math.min(defaultDur, Math.max(0.0625, loopBeats - startBeat)).toFixed(4)),
        velocity: Number(clamp(ev.velocity ?? 0.85, 0.1, 1.0).toFixed(2)),
      };

      track.notes.push(noteObj);
      this._recordingNotes.set(key, {
        targetId,
        noteObj,
        startSongBeat: songBeat,
        loopBeats,
      });

      if (this.activeTargetId === targetId) {
        this.render();
      } else {
        this._syncTargets();
      }
      this.rack.scheduleSave();
    } else if (ev.type === 'noteOff') {
      const pending = this._recordingNotes.get(key);
      if (!pending) return;
      this._recordingNotes.delete(key);

      const info = this.router.getTargetInfo(targetId);
      if (!info?.isDrumMap) {
        const endSongBeat = Math.max(pending.startSongBeat, this.clock.getPlayheadBeat());
        let dur = endSongBeat - pending.startSongBeat;
        if (this.recordQuantize) {
          const snap = this._getSnapBeats();
          dur = Math.max(snap, Math.round(dur / snap) * snap);
        }
        const maxDur = Math.max(0.0625, pending.loopBeats - pending.noteObj.startBeat);
        pending.noteObj.duration = Number(clamp(dur, 0.0625, maxDur).toFixed(4));
        if (this.activeTargetId === targetId) {
          this.render();
        }
        this.rack.scheduleSave();
      }
    }
  }

  _finalizeAllRecordingNotes() {
    this._recordingNotes.clear();
  }

  setRecordOptions({ armed, quantize } = {}) {
    if (armed !== undefined) {
      this.recordArmed = Boolean(armed);
      if (!this.recordArmed) this._finalizeAllRecordingNotes();
    }
    if (quantize !== undefined) {
      this.recordQuantize = Boolean(quantize);
    }
    this.render();
    return { armed: this.recordArmed, quantize: this.recordQuantize };
  }

  setSceneStartBeat(beat = 0) {
    this.sceneStartBeat = Math.max(0, Number(beat) || 0);
  }

  /**
   * Snapshot only the clips/tracks state for Scene Arranger storage.
   */
  getTracksSnapshot() {
    const out = {};
    for (const [id, tr] of Object.entries(this.tracks)) {
      out[id] = {
        loopBars: tr.loopBars,
        muted: Boolean(tr.muted),
        notes: tr.notes.map(({ note, startBeat, duration, velocity }) => ({
          note,
          startBeat,
          duration,
          velocity,
        })),
      };
    }
    return out;
  }

  /**
   * Restore clips/tracks state from a Scene Arranger snapshot without altering collapse/UI focus.
   */
  applyTracksSnapshot(tracksData) {
    this.tracks = Object.create(null);
    if (tracksData && typeof tracksData === 'object') {
      for (const [id, tr] of Object.entries(tracksData)) {
        if (FORBIDDEN_KEYS.has(id) || !tr || typeof tr !== 'object') continue;
        const loopBars = tr.loopBars === 1 || tr.loopBars === 2 || tr.loopBars === 4 ? tr.loopBars : 2;
        this.tracks[id] = {
          loopBars,
          muted: Boolean(tr.muted),
          notes: Array.isArray(tr.notes)
            ? tr.notes.slice(0, MAX_NOTES_PER_TRACK).map((n) => ({
                id: makeNoteId(),
                note: Math.round(clamp(Number(n.note ?? 60), 0, 127)),
                startBeat: Math.max(0, Number(n.startBeat ?? 0)),
                duration: Math.max(0.0625, Number(n.duration ?? 0.25)),
                velocity: clamp(Number(n.velocity ?? 0.85), 0.1, 1.0),
              }))
            : [],
        };
      }
    }
    this._syncTargets();
    this.render();
  }

  // === Clock Lookahead Playback ===

  _scheduleBeatWindow(winStart, winEnd, beatToTime) {
    const sliceLen = winEnd - winStart;
    const relWinStart = Math.max(0, winStart - this.sceneStartBeat);
    for (const unit of this.rack.list()) {
      const track = this.tracks[unit.id];
      if (!track || track.muted || !track.notes || track.notes.length === 0) continue;

      const loopBeats = this._getLoopBeats(track);
      const loopStart = ((relWinStart % loopBeats) + loopBeats) % loopBeats;
      const loopEnd = loopStart + sliceLen;

      for (const n of track.notes) {
        const sb = n.startBeat;
        const wrappedHit = loopEnd > loopBeats && sb < loopEnd - loopBeats - 1e-6;
        const inSlice = (sb >= loopStart - 1e-6 && sb < loopEnd - 1e-6) || wrappedHit;
        if (inSlice) {
          const deltaFromStart = wrappedHit ? loopBeats - loopStart + sb : sb - loopStart;
          const absStart = winStart + deltaFromStart;
          const onTime = beatToTime(absStart);
          const durBeats = Math.max(0.06, n.duration || 0.25);
          const offTime = beatToTime(absStart + durBeats);
          this.router.noteOn(unit.id, n.note, n.velocity ?? 0.85, onTime, 'pianoroll');
          this.router.noteOff(unit.id, n.note, offTime, 'pianoroll');
        }
      }
    }
  }

  _startPlayheadLoop() {
    const tick = () => {
      this._playheadRafId = requestAnimationFrame(tick);
      if (this.collapsed || !this.clock.isPlaying) return;
      const beat = this.clock.getPlayheadBeat();
      this._updatePlayheadUI(beat);
    };
    this._playheadRafId = requestAnimationFrame(tick);
  }

  _updatePlayheadUI(songBeat) {
    if (!this._playheadEl) return;
    if (songBeat < 0 || !this.activeTargetId) {
      this._playheadEl.style.opacity = '0';
      return;
    }
    const track = this._ensureTrack(this.activeTargetId);
    const loopBeats = this._getLoopBeats(track);
    const relBeat = Math.max(0, songBeat - this.sceneStartBeat);
    const pct = ((relBeat % loopBeats) / loopBeats) * 100;
    this._playheadEl.style.opacity = '1';
    this._playheadEl.style.left = `${pct.toFixed(3)}%`;
  }

  // === UI Construction ===

  _buildUI() {
    const root = document.createElement('section');
    root.className = 'rack-unit rack-unit--pianoroll';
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

    // Header Bar
    const header = document.createElement('header');
    header.className = 'rack-unit__header pr-header';

    const leftGroup = document.createElement('div');
    leftGroup.className = 'rack-unit__title-group';

    const collapseBtn = document.createElement('button');
    collapseBtn.type = 'button';
    collapseBtn.className = 'hw-icon-btn';
    collapseBtn.title = 'Collapse / Expand Piano Roll';
    collapseBtn.setAttribute('aria-expanded', 'true');
    collapseBtn.textContent = '▾';
    this._chevronEl = collapseBtn;
    collapseBtn.addEventListener('click', () => {
      this.setCollapsed(!this.collapsed);
    });

    this._activityLedEl = document.createElement('span');
    this._activityLedEl.className = 'hw-led';
    this._activityLedEl.style.setProperty('--led-color', 'var(--amber)');
    this._activityLedEl.title = 'Control Router MIDI/Note activity LED';

    const titleEl = document.createElement('h2');
    titleEl.className = 'rack-unit__name';
    titleEl.textContent = 'PR-01 PIANO ROLL & ROUTER';

    this._modeBadgeEl = document.createElement('span');
    this._modeBadgeEl.className = 'rack-unit__id';
    this._modeBadgeEl.textContent = 'POLY KEYS';

    leftGroup.append(collapseBtn, this._activityLedEl, titleEl, this._modeBadgeEl);

    // Routing & Clip Controls
    const rightGroup = document.createElement('div');
    rightGroup.className = 'pr-toolbar';

    // Target Instrument Dropdown
    const targetWrap = document.createElement('label');
    targetWrap.className = 'hw-select-wrap';
    targetWrap.innerHTML = '<span>ROUTE</span>';
    this._targetSelectEl = document.createElement('select');
    this._targetSelectEl.className = 'hw-select pr-target-select';
    this._targetSelectEl.addEventListener('change', () => {
      this.activeTargetId = this._targetSelectEl.value || null;
      this._syncMidiChannelSelect();
      this.render();
      this._scrollToMiddle();
    });
    targetWrap.appendChild(this._targetSelectEl);

    // MIDI Channel Dropdown (future Web MIDI routing)
    const chWrap = document.createElement('label');
    chWrap.className = 'hw-select-wrap';
    chWrap.title = 'MIDI input channel assignment for target instrument (ready for Web MIDI)';
    chWrap.innerHTML = '<span>MIDI CH</span>';
    this._midiChSelectEl = document.createElement('select');
    this._midiChSelectEl.className = 'hw-select';
    const omniOpt = document.createElement('option');
    omniOpt.value = 'omni';
    omniOpt.textContent = 'OMNI';
    this._midiChSelectEl.appendChild(omniOpt);
    for (let ch = 1; ch <= 16; ch++) {
      const opt = document.createElement('option');
      opt.value = String(ch);
      opt.textContent = `CH ${ch}`;
      this._midiChSelectEl.appendChild(opt);
    }
    this._midiChSelectEl.addEventListener('change', () => {
      if (!this.activeTargetId) return;
      const val = this._midiChSelectEl.value === 'omni' ? 'omni' : Number(this._midiChSelectEl.value);
      this.router.setRoute(this.activeTargetId, { channel: val });
    });
    chWrap.appendChild(this._midiChSelectEl);

    // Loop Bars buttons
    const loopGroup = document.createElement('div');
    loopGroup.className = 'pr-btn-group';
    for (const bars of [1, 2, 4]) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'hw-btn hw-btn--xs';
      btn.textContent = `${bars}B`;
      btn.title = `Set track loop length to ${bars} bar${bars > 1 ? 's' : ''}`;
      btn.addEventListener('click', () => {
        if (!this.activeTargetId) return;
        const track = this._ensureTrack(this.activeTargetId);
        track.loopBars = bars;
        this.render();
        this.rack.scheduleSave();
      });
      this._loopBtns.set(bars, btn);
      loopGroup.appendChild(btn);
    }

    // Grid Snap buttons
    const snapGroup = document.createElement('div');
    snapGroup.className = 'pr-btn-group';
    for (const s of SNAP_OPTIONS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'hw-btn hw-btn--xs';
      btn.textContent = s.label;
      btn.title = `Grid snap: ${s.label}`;
      btn.addEventListener('click', () => {
        this.snapId = s.id;
        this.render();
        this.rack.scheduleSave();
      });
      this._snapBtns.set(s.id, btn);
      snapGroup.appendChild(btn);
    }

    // Live Record Arm & Input Quantize
    this._recBtnEl = document.createElement('button');
    this._recBtnEl.type = 'button';
    this._recBtnEl.className = 'hw-btn hw-btn--xs pr-rec-btn';
    this._recBtnEl.innerHTML = '<span class="hw-led" style="--led-color:var(--oxblood);"></span><span>REC</span>';
    this._recBtnEl.title = 'Arm live MIDI / keyboard recording into Piano Roll while playing';
    this._recBtnEl.addEventListener('click', () => {
      this.setRecordOptions({ armed: !this.recordArmed });
    });

    this._quantBtnEl = document.createElement('button');
    this._quantBtnEl.type = 'button';
    this._quantBtnEl.className = 'hw-btn hw-btn--xs';
    this._quantBtnEl.textContent = 'Q';
    this._quantBtnEl.title = 'Auto-quantize live recorded notes to current grid snap';
    this._quantBtnEl.addEventListener('click', () => {
      this.setRecordOptions({ quantize: !this.recordQuantize });
    });

    // Track Mute & Clear
    this._muteBtnEl = document.createElement('button');
    this._muteBtnEl.type = 'button';
    this._muteBtnEl.className = 'hw-toggle-btn hw-toggle-btn--mute';
    this._muteBtnEl.textContent = 'M';
    this._muteBtnEl.title = 'Mute Piano Roll clip for this target';
    this._muteBtnEl.addEventListener('click', () => {
      if (!this.activeTargetId) return;
      const track = this._ensureTrack(this.activeTargetId);
      track.muted = !track.muted;
      this.render();
      this.rack.scheduleSave();
    });

    const clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.className = 'hw-btn hw-btn--xs';
    clearBtn.textContent = 'CLR';
    clearBtn.title = 'Clear notes on active Piano Roll track';
    clearBtn.addEventListener('click', () => {
      if (!this.activeTargetId) return;
      this.clearTrack(this.activeTargetId);
    });

    this._noteCountEl = document.createElement('span');
    this._noteCountEl.className = 'pr-note-count';
    this._noteCountEl.textContent = '0 NOTES';

    rightGroup.append(
      targetWrap,
      chWrap,
      loopGroup,
      snapGroup,
      this._recBtnEl,
      this._quantBtnEl,
      this._muteBtnEl,
      clearBtn,
      this._noteCountEl
    );
    header.append(leftGroup, rightGroup);

    // Body
    const body = document.createElement('div');
    body.className = 'rack-unit__body pr-body';

    // Top Beat Ruler
    const rulerRow = document.createElement('div');
    rulerRow.className = 'pr-ruler-row';
    const corner = document.createElement('div');
    corner.className = 'pr-ruler-corner';
    corner.textContent = 'KEY / LANE';
    this._rulerEl = document.createElement('div');
    this._rulerEl.className = 'pr-ruler';
    rulerRow.append(corner, this._rulerEl);

    // Scrollable Keys + Note Grid
    this._scrollWrapEl = document.createElement('div');
    this._scrollWrapEl.className = 'pr-scroll-wrap';

    this._keysRailEl = document.createElement('div');
    this._keysRailEl.className = 'pr-keys-rail';

    this._gridEl = document.createElement('div');
    this._gridEl.className = 'pr-grid';

    this._notesLayerEl = document.createElement('div');
    this._notesLayerEl.className = 'pr-notes-layer';

    this._playheadEl = document.createElement('div');
    this._playheadEl.className = 'pr-playhead';

    this._gridEl.append(this._notesLayerEl, this._playheadEl);
    this._scrollWrapEl.append(this._keysRailEl, this._gridEl);

    // Click empty grid to insert note
    this._gridEl.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      if (e.target.closest('.pr-note')) return;
      if (!this.activeTargetId || this._rows.length === 0) return;

      const rect = this._gridEl.getBoundingClientRect();
      const x = clamp(e.clientX - rect.left, 0, rect.width);
      const y = clamp(e.clientY - rect.top, 0, rect.height - 1);

      const track = this._ensureTrack(this.activeTargetId);
      if (track.notes.length >= MAX_NOTES_PER_TRACK) return;
      const loopBeats = this._getLoopBeats(track);
      const rawBeat = (x / rect.width) * loopBeats;
      const snap = this._getSnapBeats();
      const startBeat = clamp(Math.floor(rawBeat / snap) * snap, 0, Math.max(0, loopBeats - snap));
      const rowIdx = clamp(Math.floor(y / this._rowHeight), 0, this._rows.length - 1);
      const row = this._rows[rowIdx];
      if (!row) return;

      const newNote = {
        id: makeNoteId(),
        note: row.note,
        startBeat: Number(startBeat.toFixed(4)),
        duration: Number(Math.min(snap, loopBeats - startBeat).toFixed(4)),
        velocity: 0.84,
      };
      track.notes.push(newNote);

      // Audition new note
      this._auditionNote(this.activeTargetId, newNote.note, newNote.velocity);
      this.render();
      this.rack.scheduleSave();
    });

    // Bottom Velocity Lane
    const velRow = document.createElement('div');
    velRow.className = 'pr-vel-row';
    const velLabel = document.createElement('div');
    velLabel.className = 'pr-vel-label';
    velLabel.textContent = 'VELOCITY';
    this._velLaneEl = document.createElement('div');
    this._velLaneEl.className = 'pr-vel-lane';
    velRow.append(velLabel, this._velLaneEl);

    const hint = document.createElement('div');
    hint.className = 'pr-hint';
    hint.textContent =
      'Click grid: add note • Drag bar: move pitch/time • Drag right edge: resize length • Right-click or double-click: delete • Drag velocity stems below';

    body.append(rulerRow, this._scrollWrapEl, velRow, hint);
    chassis.append(header, body);
    root.append(leftEar, chassis, rightEar);
    this.containerEl.appendChild(root);

    this._syncTargets();
    this.render();
    this._scrollToMiddle();
  }

  _scrollToMiddle() {
    if (!this._scrollWrapEl) return;
    const info = this.activeTargetId ? this.router.getTargetInfo(this.activeTargetId) : null;
    if (info?.isDrumMap) {
      this._scrollWrapEl.scrollTop = 0;
    } else {
      // Center around C4 (MIDI 60)
      const c4Idx = PIANO_HIGH_MIDI - 60;
      this._scrollWrapEl.scrollTop = Math.max(0, c4Idx * PIANO_ROW_H - 90);
    }
  }

  _auditionNote(targetId, midiNote, velocity = 0.85) {
    const ctx = this.clock.engine.init();
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    const now = ctx.currentTime + 0.005;
    this.router.noteOn(targetId, midiNote, velocity, now);
    this.router.noteOff(targetId, midiNote, now + 0.22);
  }

  setCollapsed(collapsed) {
    this.collapsed = Boolean(collapsed);
    this._rootEl?.classList.toggle('is-collapsed', this.collapsed);
    if (this._chevronEl) {
      this._chevronEl.textContent = this.collapsed ? '▸' : '▾';
      this._chevronEl.setAttribute('aria-expanded', String(!this.collapsed));
    }
    this.rack.scheduleSave();
  }

  // === Full Rendering ===

  render() {
    if (!this._rootEl) return;
    const targetId = this.activeTargetId;
    const info = targetId ? this.router.getTargetInfo(targetId) : null;
    const track = targetId ? this._ensureTrack(targetId) : { loopBars: 2, muted: false, notes: [] };

    // Update toolbar controls
    for (const [bars, btn] of this._loopBtns.entries()) {
      btn.classList.toggle('is-active', track.loopBars === bars);
    }
    for (const [snapId, btn] of this._snapBtns.entries()) {
      btn.classList.toggle('is-active', this.snapId === snapId);
    }
    if (this._muteBtnEl) {
      this._muteBtnEl.classList.toggle('is-active', Boolean(track.muted));
    }
    if (this._recBtnEl) {
      this._recBtnEl.classList.toggle('is-armed', this.recordArmed);
      const led = this._recBtnEl.querySelector('.hw-led');
      if (led) led.classList.toggle('hw-led--on', this.recordArmed);
    }
    if (this._quantBtnEl) {
      this._quantBtnEl.classList.toggle('is-active', this.recordQuantize);
    }
    if (this._noteCountEl) {
      this._noteCountEl.textContent = `${track.notes.length} NOTE${track.notes.length === 1 ? '' : 'S'}`;
    }
    if (this._modeBadgeEl) {
      const meter = this.clock.timeSignatureString;
      this._modeBadgeEl.textContent = `${info?.isDrumMap ? 'DRUM MAP' : 'POLY KEYS'} · ${meter}`;
    }

    // Build rows (highest MIDI at top)
    if (info?.isDrumMap && Array.isArray(info.noteMap)) {
      this._rowHeight = DRUM_ROW_H;
      this._rows = [...info.noteMap]
        .sort((a, b) => b.note - a.note)
        .map((m) => ({ note: m.note, label: m.label, isBlack: false, isDrum: true }));
    } else {
      this._rowHeight = PIANO_ROW_H;
      this._rows = [];
      for (let midi = PIANO_HIGH_MIDI; midi >= PIANO_LOW_MIDI; midi--) {
        this._rows.push({
          note: midi,
          label: midi % 12 === 0 ? midiToNoteName(midi) : '',
          isBlack: BLACK_KEY_OFFSETS.has(midi % 12),
          isDrum: false,
        });
      }
    }

    const totalHeight = this._rows.length * this._rowHeight;
    const loopBeats = this._getLoopBeats(track);
    const tsNum = this.clock.timeSignature.num;
    const tsDen = this.clock.timeSignature.den;
    const totalPulses = track.loopBars * tsNum;

    // Render Ruler (bar & beat/pulse markers matching active time signature)
    this._rulerEl.innerHTML = '';
    for (let p = 0; p < totalPulses; p++) {
      const cell = document.createElement('div');
      const isBar = p % tsNum === 0;
      const isCompoundAccent = tsDen === 8 && tsNum % 3 === 0 && p % 3 === 0 && !isBar;
      cell.className = `pr-ruler__beat${isBar ? ' is-bar' : ''}${isCompoundAccent ? ' is-accent' : ''}`;
      cell.textContent = isBar ? `BAR ${p / tsNum + 1}` : `${(p % tsNum) + 1}`;
      this._rulerEl.appendChild(cell);
    }

    // Render Left Keys / Drum Lanes Rail
    this._keysRailEl.innerHTML = '';
    this._keysRailEl.style.height = `${totalHeight}px`;
    for (const row of this._rows) {
      const keyBtn = document.createElement('button');
      keyBtn.type = 'button';
      keyBtn.className = `pr-key${row.isBlack ? ' is-black' : ''}${row.isDrum ? ' is-drum' : ''}${row.note % 12 === 0 && !row.isDrum ? ' is-c' : ''}`;
      keyBtn.style.height = `${this._rowHeight}px`;
      keyBtn.textContent = row.label || (row.isDrum ? String(row.note) : '');
      keyBtn.title = `${midiToNoteName(row.note)} (MIDI ${row.note})`;
      keyBtn.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 || !targetId) return;
        e.preventDefault();
        const ctx = this.clock.engine.init();
        if (ctx.state === 'suspended') ctx.resume().catch(() => {});
        keyBtn.setPointerCapture(e.pointerId);
        keyBtn.classList.add('is-pressed');
        this.router.noteOn(targetId, row.note, 0.88);
      });
      const rel = () => {
        keyBtn.classList.remove('is-pressed');
        if (targetId) this.router.noteOff(targetId, row.note);
      };
      keyBtn.addEventListener('pointerup', rel);
      keyBtn.addEventListener('pointercancel', rel);
      this._keysRailEl.appendChild(keyBtn);
    }

    // Configure Note Grid dimensions & background grid lines
    this._gridEl.style.height = `${totalHeight}px`;
    this._gridEl.style.setProperty('--pr-beats', String(totalPulses));
    this._gridEl.style.setProperty('--pr-subdivs', String(Math.max(1, Math.round(loopBeats / this._getSnapBeats()))));
    this._gridEl.style.setProperty('--pr-row-h', `${this._rowHeight}px`);

    // Render horizontal row lane shading + Notes
    this._notesLayerEl.innerHTML = '';
    for (let idx = 0; idx < this._rows.length; idx++) {
      const row = this._rows[idx];
      if (row.isBlack || row.note % 12 === 0 || row.isDrum) {
        const lane = document.createElement('div');
        lane.className = `pr-lane${row.isBlack ? ' is-black' : ''}${row.note % 12 === 0 && !row.isDrum ? ' is-c' : ''}${row.isDrum && idx % 2 === 1 ? ' is-alt' : ''}`;
        lane.style.top = `${idx * this._rowHeight}px`;
        lane.style.height = `${this._rowHeight}px`;
        this._notesLayerEl.appendChild(lane);
      }
    }

    const rowIndexByMidi = new Map(this._rows.map((r, i) => [r.note, i]));

    for (const noteObj of track.notes) {
      if (noteObj.startBeat >= loopBeats) continue;
      const rowIdx = rowIndexByMidi.get(noteObj.note);
      if (rowIdx === undefined) continue;

      const noteEl = document.createElement('div');
      noteEl.className = `pr-note${info?.isDrumMap ? ' pr-note--drum' : ''}`;
      const leftPct = (noteObj.startBeat / loopBeats) * 100;
      const clampedDur = Math.min(noteObj.duration, loopBeats - noteObj.startBeat);
      const widthPct = Math.max(1.2, (clampedDur / loopBeats) * 100);

      noteEl.style.left = `${leftPct}%`;
      noteEl.style.width = `${widthPct}%`;
      noteEl.style.top = `${rowIdx * this._rowHeight + 1}px`;
      noteEl.style.height = `${this._rowHeight - 2}px`;
      noteEl.style.setProperty('--vel-alpha', (0.45 + clamp(noteObj.velocity ?? 0.85, 0.1, 1) * 0.55).toFixed(2));

      const labelSpan = document.createElement('span');
      labelSpan.className = 'pr-note__label';
      labelSpan.textContent = info?.isDrumMap ? this._rows[rowIdx].label.split(' ')[0] : midiToNoteName(noteObj.note);

      const handle = document.createElement('div');
      handle.className = 'pr-note__resize';
      handle.title = 'Drag to resize note duration';

      noteEl.append(labelSpan, handle);

      // Right-click or double-click deletes note
      noteEl.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        this._deleteNote(targetId, noteObj.id);
      });
      noteEl.addEventListener('dblclick', (e) => {
        e.preventDefault();
        this._deleteNote(targetId, noteObj.id);
      });

      // Drag body to move pitch/startBeat OR drag handle to resize duration
      noteEl.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();

        const isResize = e.target === handle;
        const rect = this._gridEl.getBoundingClientRect();
        const startX = e.clientX;
        const startY = e.clientY;
        const origStart = noteObj.startBeat;
        const origDur = noteObj.duration;
        const origRowIdx = rowIdx;
        let lastPreviewNote = noteObj.note;

        noteEl.setPointerCapture(e.pointerId);
        noteEl.classList.add('is-dragging');

        const onMove = (me) => {
          const dxBeats = ((me.clientX - startX) / rect.width) * loopBeats;
          const snap = this._getSnapBeats();

          if (isResize) {
            const nextDur = clamp(this._snapBeat(origDur + dxBeats), snap, loopBeats - noteObj.startBeat);
            noteObj.duration = Number(Math.max(snap, nextDur).toFixed(4));
            noteEl.style.width = `${Math.max(1.2, (noteObj.duration / loopBeats) * 100)}%`;
          } else {
            const nextStart = clamp(this._snapBeat(origStart + dxBeats), 0, Math.max(0, loopBeats - snap));
            const dyRows = Math.round((me.clientY - startY) / this._rowHeight);
            const nextRowIdx = clamp(origRowIdx + dyRows, 0, this._rows.length - 1);
            const nextRow = this._rows[nextRowIdx];

            noteObj.startBeat = Number(nextStart.toFixed(4));
            noteObj.note = nextRow.note;

            noteEl.style.left = `${(noteObj.startBeat / loopBeats) * 100}%`;
            noteEl.style.top = `${nextRowIdx * this._rowHeight + 1}px`;
            labelSpan.textContent = info?.isDrumMap ? nextRow.label.split(' ')[0] : midiToNoteName(noteObj.note);

            if (noteObj.note !== lastPreviewNote) {
              lastPreviewNote = noteObj.note;
              this._auditionNote(targetId, noteObj.note, noteObj.velocity);
            }
          }
        };

        const onUp = () => {
          noteEl.classList.remove('is-dragging');
          noteEl.removeEventListener('pointermove', onMove);
          noteEl.removeEventListener('pointerup', onUp);
          noteEl.removeEventListener('pointercancel', onUp);
          this.render();
          this.rack.scheduleSave();
        };

        noteEl.addEventListener('pointermove', onMove);
        noteEl.addEventListener('pointerup', onUp);
        noteEl.addEventListener('pointercancel', onUp);
      });

      this._notesLayerEl.appendChild(noteEl);
    }

    // Render Velocity Lane
    this._renderVelocityLane(targetId, track, loopBeats);
  }

  _renderVelocityLane(targetId, track, loopBeats) {
    if (!this._velLaneEl) return;
    this._velLaneEl.innerHTML = '';

    for (const noteObj of track.notes) {
      if (noteObj.startBeat >= loopBeats) continue;
      const stem = document.createElement('div');
      stem.className = 'pr-vel-stem';
      stem.style.left = `${(noteObj.startBeat / loopBeats) * 100}%`;
      const fill = document.createElement('div');
      fill.className = 'pr-vel-stem__fill';
      fill.style.height = `${Math.round(clamp(noteObj.velocity ?? 0.85, 0.1, 1) * 100)}%`;
      stem.title = `${midiToNoteName(noteObj.note)} vel: ${Math.round((noteObj.velocity ?? 0.85) * 127)}`;
      stem.appendChild(fill);

      stem.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        stem.setPointerCapture(e.pointerId);
        const laneRect = this._velLaneEl.getBoundingClientRect();

        const updateVel = (clientY) => {
          const norm = clamp(1 - (clientY - laneRect.top) / laneRect.height, 0.1, 1.0);
          noteObj.velocity = Number(norm.toFixed(2));
          fill.style.height = `${Math.round(norm * 100)}%`;
        };
        updateVel(e.clientY);

        const onMove = (me) => updateVel(me.clientY);
        const onUp = () => {
          stem.removeEventListener('pointermove', onMove);
          stem.removeEventListener('pointerup', onUp);
          stem.removeEventListener('pointercancel', onUp);
          this.render();
          this.rack.scheduleSave();
        };
        stem.addEventListener('pointermove', onMove);
        stem.addEventListener('pointerup', onUp);
        stem.addEventListener('pointercancel', onUp);
      });

      this._velLaneEl.appendChild(stem);
    }
  }

  _deleteNote(targetId, noteId) {
    const track = this.tracks[targetId];
    if (!track) return;
    track.notes = track.notes.filter((n) => n.id !== noteId);
    this._syncTargets();
    this.render();
    this.rack.scheduleSave();
  }

  // === Programmatic / WebMCP API ===

  setNotes(targetId, notes, { mode = 'replace', loopBars } = {}) {
    const unit = this.rack.get(targetId);
    if (!unit) throw new Error(`Piano Roll target "${targetId}" not found in rack.`);
    const track = this._ensureTrack(targetId);
    if (loopBars === 1 || loopBars === 2 || loopBars === 4) {
      track.loopBars = loopBars;
    }
    const maxBeats = this._getLoopBeats(track);
    const sanitized = (notes || []).slice(0, MAX_NOTES_PER_TRACK).map((n) => {
      const startBeat = clamp(Number(n.startBeat ?? 0), 0, Math.max(0, maxBeats - 0.0625));
      const duration = clamp(Number(n.duration ?? 0.25), 0.0625, maxBeats - startBeat);
      return {
        id: makeNoteId(),
        note: Math.round(clamp(Number(n.note), 0, 127)),
        startBeat: Number(startBeat.toFixed(4)),
        duration: Number(duration.toFixed(4)),
        velocity: Number(clamp(Number(n.velocity ?? 0.85), 0.1, 1.0).toFixed(2)),
      };
    });

    if (mode === 'merge') {
      const remaining = Math.max(0, MAX_NOTES_PER_TRACK - track.notes.length);
      track.notes.push(...sanitized.slice(0, remaining));
    } else {
      track.notes = sanitized;
    }

    this.activeTargetId = targetId;
    this._syncTargets();
    this.render();
    this.rack.scheduleSave();
    return { targetId, loopBars: track.loopBars, noteCount: track.notes.length };
  }

  setTrackOptions(targetId, { muted, loopBars } = {}) {
    const unit = this.rack.get(targetId);
    if (!unit) throw new Error(`Piano Roll target "${targetId}" not found in rack.`);
    const track = this._ensureTrack(targetId);
    if (muted !== undefined) track.muted = Boolean(muted);
    if (loopBars === 1 || loopBars === 2 || loopBars === 4) track.loopBars = loopBars;
    this.render();
    this.rack.scheduleSave();
    return { targetId, muted: track.muted, loopBars: track.loopBars };
  }

  clearTrack(targetId) {
    if (targetId) {
      if (this.tracks[targetId]) {
        this.tracks[targetId].notes = [];
      }
    } else {
      for (const t of Object.values(this.tracks)) {
        t.notes = [];
      }
    }
    this._syncTargets();
    this.render();
    this.rack.scheduleSave();
  }

  getState() {
    const tracksCopy = {};
    for (const [id, tr] of Object.entries(this.tracks)) {
      tracksCopy[id] = {
        loopBars: tr.loopBars,
        muted: Boolean(tr.muted),
        notes: tr.notes.map(({ note, startBeat, duration, velocity }) => ({
          note,
          startBeat,
          duration,
          velocity,
        })),
      };
    }
    return {
      collapsed: this.collapsed,
      activeTargetId: this.activeTargetId,
      snapId: this.snapId,
      recordArmed: this.recordArmed,
      recordQuantize: this.recordQuantize,
      timeSignature: this.clock.timeSignatureString,
      tracks: tracksCopy,
    };
  }

  setState(data) {
    if (!data || typeof data !== 'object') return;
    if (data.collapsed !== undefined) this.setCollapsed(Boolean(data.collapsed));
    if (SNAP_OPTIONS.some((s) => s.id === data.snapId)) this.snapId = data.snapId;
    this.tracks = Object.create(null);
    if (data.tracks && typeof data.tracks === 'object') {
      for (const [id, tr] of Object.entries(data.tracks)) {
        if (FORBIDDEN_KEYS.has(id) || !tr || typeof tr !== 'object') continue;
        const loopBars = tr.loopBars === 1 || tr.loopBars === 2 || tr.loopBars === 4 ? tr.loopBars : 2;
        this.tracks[id] = {
          loopBars,
          muted: Boolean(tr.muted),
          notes: Array.isArray(tr.notes)
            ? tr.notes.slice(0, MAX_NOTES_PER_TRACK).map((n) => ({
                id: makeNoteId(),
                note: Math.round(clamp(Number(n.note ?? 60), 0, 127)),
                startBeat: Math.max(0, Number(n.startBeat ?? 0)),
                duration: Math.max(0.0625, Number(n.duration ?? 0.25)),
                velocity: clamp(Number(n.velocity ?? 0.85), 0.1, 1.0),
              }))
            : [],
        };
      }
    }
    if (data.activeTargetId) this.activeTargetId = data.activeTargetId;
    this._syncTargets();
    this.render();
    this._scrollToMiddle();
  }
}
