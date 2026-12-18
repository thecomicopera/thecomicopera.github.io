/**
 * app.js — Main UI controller & hardware faceplate bindings for the WebDrum WD-98 Groovebox.
 */

import {
  DRUM_TRACKS,
  DRUM_TRACK_MAP,
  KIT_NAMES,
  DEFAULT_KNOBS,
  NOTE_NAMES,
  GrooveAudioEngine,
} from './audio.js';
import { SampleStore, truncateFilename } from './samples.js';
import {
  GrooveSequencer,
  PATTERN_COUNT,
  PRESET_NAMES,
  ROLL_MODES,
  normalizeRoll,
  patternCode,
} from './sequencer.js';
import { initWebMCP } from './webmcp.js';

// ==================== BOOTSTRAP MODULES ====================

const sampleStore = new SampleStore();
const audio = new GrooveAudioEngine(sampleStore);
const sequencer = new GrooveSequencer(audio);

// UI State
const ui = {
  activePart: 'drums',         // 'drums' | 'bass'
  selectedDrumTrack: 'kick',
  selectedBassStep: 0,
  bassOctave: 2,               // 1..3
  barPage: 0,                  // 0 (steps 0..15) | 1 (steps 16..31)
  knobTarget: 'master',        // 'master' | 'drums' | 'bass'
  liveRoll: false,
  playingStep: -1,
  mcpBridge: null,
  mcpActivityText: 'MCP: INIT',
  mcpActivityTimer: null,
  lcdFlashText: null,
  lcdFlashTimer: null,
};

// Live roll hold timer
let liveRollInterval = null;
let heldRollPad = null;

// DOM Cache
const $ = (id) => document.getElementById(id);

const els = {
  srAnnouncer: $('sr-announcer'),
  kitSelect: $('kit-select'),
  preserveSamplesBtn: $('preserve-samples-btn'),
  presetSelect: $('preset-select'),
  audioStatusBtn: $('audio-status-btn'),
  audioLed: $('audio-led'),
  audioStatusText: $('audio-status-text'),
  mcpLed: $('mcp-led'),
  mcpBadgeText: $('mcp-badge-text'),

  // Transport & Bank
  playBtn: $('play-btn'),
  playBtnLabel: $('play-btn-label'),
  stopBtn: $('stop-btn'),
  tapBtn: $('tap-btn'),
  bpmInput: $('bpm-input'),
  bpmDown: $('bpm-down'),
  bpmUp: $('bpm-up'),
  swingRange: $('swing-range'),
  swingVal: $('swing-val'),
  songModeBtn: $('song-mode-btn'),
  bankCodeLabel: $('bank-code-label'),
  patternGrid: $('pattern-grid'),
  muteDrumsBtn: $('mute-drums-btn'),
  soloDrumsBtn: $('solo-drums-btn'),
  muteBassBtn: $('mute-bass-btn'),
  soloBassBtn: $('solo-bass-btn'),

  // LCD
  lcdPattern: $('lcd-pattern'),
  lcdKit: $('lcd-kit'),
  lcdTempo: $('lcd-tempo'),
  lcdTrackTitle: $('lcd-track-title'),
  lcdSubReadout: $('lcd-sub-readout'),
  lcdModeFlag: $('lcd-mode-flag'),
  lcdMcpActivity: $('lcd-mcp-activity'),
  lcdStepReadout: $('lcd-step-readout'),
  lcdMeterBars: Array.from(document.querySelectorAll('#lcd-meter-bars span')),

  // Context Strip (Drum Sample / Bass Step)
  drumContextPanel: $('drum-context-panel'),
  bassContextPanel: $('bass-context-panel'),
  ctxPadName: $('ctx-pad-name'),
  ctxSourcePill: $('ctx-source-pill'),
  padMuteBtn: $('pad-mute-btn'),
  padSoloBtn: $('pad-solo-btn'),
  padFileInput: $('pad-file-input'),
  padRevertBtn: $('pad-revert-btn'),
  smpTrim: $('smp-trim'),
  smpTrimVal: $('smp-trim-val'),
  smpRate: $('smp-rate'),
  smpRateVal: $('smp-rate-val'),
  smpDecay: $('smp-decay'),
  smpDecayVal: $('smp-decay-val'),

  bassStepLabel: $('bass-step-label'),
  bassNotePill: $('bass-note-pill'),
  bassOctDown: $('bass-oct-down'),
  bassOctUp: $('bass-oct-up'),
  bassOctReadout: $('bass-oct-readout'),
  bassSlideBtn: $('bass-slide-btn'),
  bassNoteSelect: $('bass-note-select'),
  bassLenSelect: $('bass-len-select'),
  bassVelRange: $('bass-vel-range'),
  bassVelVal: $('bass-vel-val'),

  // Knobs
  targetBtns: Array.from(document.querySelectorAll('.target-btn')),
  knobs: Array.from(document.querySelectorAll('.knob')),

  // Pads
  partDrumsBtn: $('part-drums-btn'),
  partBassBtn: $('part-bass-btn'),
  liveRollBtn: $('live-roll-btn'),
  padRowTop: $('pad-row-top'),
  padRowBottom: $('pad-row-bottom'),

  // Sequencer
  seqActiveTrack: $('seq-active-track'),
  len16Btn: $('len-16-btn'),
  len32Btn: $('len-32-btn'),
  barABtn: $('bar-a-btn'),
  barBBtn: $('bar-b-btn'),
  copyABBtn: $('copy-a-b-btn'),
  stepRollPaint: $('step-roll-paint'),
  clearTrackBtn: $('clear-track-btn'),
  clearPatternBtn: $('clear-pattern-btn'),
  stepStrip: $('step-strip'),

  // Dialogs
  openSongBtn: $('open-song-btn'),
  songDialog: $('song-dialog'),
  songChainList: $('song-chain-list'),
  chainAddSelect: $('chain-add-select'),
  chainAddBtn: $('chain-add-btn'),
  chainClearBtn: $('chain-clear-btn'),

  openIoBtn: $('open-io-btn'),
  ioDialog: $('io-dialog'),
  ioDownloadBtn: $('io-download-btn'),
  ioCopyBtn: $('io-copy-btn'),
  ioFileInput: $('io-file-input'),
  ioFactoryResetBtn: $('io-factory-reset-btn'),
  ioJsonTextarea: $('io-json-textarea'),
  ioApplyBtn: $('io-apply-btn'),
  ioStatusMsg: $('io-status-msg'),

  openMcpBtn: $('open-mcp-btn'),
  mcpDialog: $('mcp-dialog'),
  mcpStatusBanner: $('mcp-status-banner'),
  mcpToolSelect: $('mcp-tool-select'),
  mcpToolDesc: $('mcp-tool-desc'),
  mcpArgsTextarea: $('mcp-args-textarea'),
  mcpInvokeBtn: $('mcp-invoke-btn'),
  mcpSampleArgsBtn: $('mcp-sample-args-btn'),
  mcpOutputPre: $('mcp-output-pre'),
};

const padElements = new Map();
const stepElements = [];
const patternButtons = [];

// ==================== INITIALIZATION ====================

async function init() {
  populateStaticSelects();
  buildPatternBankButtons();
  buildDrumPads();
  buildSequencerSteps();
  setupDialogLightDismissFallback();
  bindEvents();
  startMeterLoop();

  // Hydrate persisted custom samples from IndexedDB
  await sampleStore.init();

  // Initialize WebMCP (`document.modelContext`)
  ui.mcpBridge = await initWebMCP({
    audio,
    sampleStore,
    sequencer,
    onUiSync: () => renderAll(),
    onActivity: ({ tool, ok, summary }) => {
      ui.mcpActivityText = `${ok ? 'MCP' : 'ERR'}: ${summary}`;
      flashLcd(`WebMCP -> ${tool}: ${summary}`);
      els.mcpLed.classList.add('on-cyan');
      clearTimeout(ui.mcpActivityTimer);
      ui.mcpActivityTimer = setTimeout(() => {
        ui.mcpActivityText = ui.mcpBridge?.status === 'native' ? 'MCP: NATIVE' : 'MCP: READY';
        renderLcd();
      }, 2200);
      renderLcd();
    },
  });

  if (ui.mcpBridge.status === 'native') {
    els.mcpLed.classList.add('on-cyan');
    els.mcpBadgeText.textContent = 'MCP ACTIVE';
    ui.mcpActivityText = 'MCP: NATIVE';
  } else {
    els.mcpLed.classList.add('on-amber');
    els.mcpBadgeText.textContent = 'WebMCP';
    ui.mcpActivityText = 'MCP: READY';
  }
  populateMcpInspector();

  // Audio unlock state listener
  audio.onUnlock(() => {
    renderAudioStatus();
    // Re-render pads in case cached IndexedDB samples finish decoding
    setTimeout(() => renderAll(), 120);
  });

  // Sequencer listeners
  sequencer.on('step', ({ step }) => {
    ui.playingStep = step;
    // Follow bar page automatically when playing a 32-step pattern
    if (step >= 0 && sequencer.activePattern.length === 32) {
      const playingBar = step >= 16 ? 1 : 0;
      if (playingBar !== ui.barPage) {
        ui.barPage = playingBar;
        renderStepStrip();
        renderLengthAndBarButtons();
      }
    }
    updatePlayingStepHighlight(step);
    renderLcdStepOnly();
  });

  sequencer.on('trigger', ({ triggeredDrums, bassNote }) => {
    for (const hit of triggeredDrums) {
      pulsePad(hit.trackId);
    }
    if (bassNote && ui.activePart === 'bass') {
      const noteMatch = bassNote.match(/^([A-G]#?)/i);
      if (noteMatch) {
        const pad = DRUM_TRACKS.find((t) => t.bassLabel === noteMatch[1].toUpperCase());
        if (pad) pulsePad(pad.id);
      }
    }
  });

  sequencer.on('state', () => {
    renderAll();
  });

  // Global first-gesture AudioContext unlock
  const unlockOnce = async () => {
    const ok = await audio.ensureUnlocked();
    if (ok) {
      window.removeEventListener('pointerdown', unlockOnce, true);
      window.removeEventListener('keydown', unlockOnce, true);
      renderAudioStatus();
    }
  };
  window.addEventListener('pointerdown', unlockOnce, true);
  window.addEventListener('keydown', unlockOnce, true);

  renderAll();
}

// ==================== DOM BUILDERS ====================

function populateStaticSelects() {
  // Kits
  els.kitSelect.innerHTML = '';
  for (const name of KIT_NAMES) {
    const opt = document.createElement('option');
    opt.value = name;
    opt.textContent = name;
    els.kitSelect.appendChild(opt);
  }

  // Starter Groove Presets
  for (const name of PRESET_NAMES) {
    const opt = document.createElement('option');
    opt.value = name;
    opt.textContent = name;
    els.presetSelect.appendChild(opt);
  }

  // Bass notes (C1..C4)
  els.bassNoteSelect.innerHTML = '';
  for (let oct = 1; oct <= 3; oct++) {
    for (const n of NOTE_NAMES) {
      const val = `${n}${oct}`;
      const opt = document.createElement('option');
      opt.value = val;
      opt.textContent = val;
      els.bassNoteSelect.appendChild(opt);
    }
  }
  const topC = document.createElement('option');
  topC.value = 'C4';
  topC.textContent = 'C4';
  els.bassNoteSelect.appendChild(topC);

  // Song chain pattern selector
  els.chainAddSelect.innerHTML = '';
  for (let i = 0; i < PATTERN_COUNT; i++) {
    const opt = document.createElement('option');
    opt.value = String(i);
    opt.textContent = `${patternCode(i)} — ${sequencer.patterns[i].name}`;
    els.chainAddSelect.appendChild(opt);
  }
}

function buildPatternBankButtons() {
  els.patternGrid.innerHTML = '';
  patternButtons.length = 0;
  for (let i = 0; i < PATTERN_COUNT; i++) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pat-btn';
    btn.textContent = patternCode(i);
    btn.dataset.patIndex = String(i);
    btn.setAttribute('aria-label', `Select pattern ${patternCode(i)}`);
    btn.addEventListener('click', () => {
      sequencer.setActivePattern(i);
      ui.barPage = 0;
      announce(`Pattern ${patternCode(i)} selected`);
    });
    els.patternGrid.appendChild(btn);
    patternButtons.push(btn);
  }
}

function buildDrumPads() {
  els.padRowTop.innerHTML = '';
  els.padRowBottom.innerHTML = '';
  padElements.clear();

  for (const track of DRUM_TRACKS) {
    const pad = document.createElement('div');
    pad.className = 'drum-pad';
    pad.setAttribute('role', 'button');
    pad.setAttribute('tabindex', '0');
    pad.dataset.track = track.id;
    pad.dataset.slot = `${track.row}-${track.slot}`;
    pad.setAttribute('aria-label', `${track.name} pad, shortcut ${track.key.toUpperCase()}`);

    pad.innerHTML = `
      <span class="pad-led-bar" aria-hidden="true"></span>
      <div class="pad-top-meta">
        <span class="pad-short">${track.short}</span>
        <span class="pad-key">${track.key.toUpperCase()}</span>
      </div>
      <div class="pad-name">${track.name}</div>
      <div class="pad-sample-row">
        <span class="pad-smp-tag"></span>
      </div>
    `;

    // Velocity-sensitive pointer trigger (vertical strike position: top=1.0, bottom=0.45)
    pad.addEventListener('pointerdown', async (e) => {
      if (e.target.closest('.pad-revert-x')) return;
      e.preventDefault();
      await audio.ensureUnlocked();

      const rect = pad.getBoundingClientRect();
      const relY = clamp((e.clientY - rect.top) / Math.max(1, rect.height), 0, 1);
      let vel = 1.0 - relY * 0.52; // top = 1.0, center = 0.74, bottom = 0.48
      if (e.shiftKey) vel = 1.0;
      if (e.altKey) vel = 0.42;

      handlePadTrigger(track, vel, true);

      if (ui.liveRoll && ui.activePart === 'drums') {
        startLiveRoll(track, vel);
      }
    });

    pad.addEventListener('pointerup', stopLiveRoll);
    pad.addEventListener('pointerleave', stopLiveRoll);
    pad.addEventListener('pointercancel', stopLiveRoll);

    // Keyboard activation when focused
    pad.addEventListener('keydown', async (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        await audio.ensureUnlocked();
        handlePadTrigger(track, e.shiftKey ? 1.0 : 0.88, true);
      }
    });

    // Drag-and-Drop Custom Local Audio Sample Slot
    pad.addEventListener('dragover', (e) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      pad.classList.add('drag-over');
    });

    pad.addEventListener('dragleave', () => {
      pad.classList.remove('drag-over');
    });

    pad.addEventListener('drop', async (e) => {
      e.preventDefault();
      pad.classList.remove('drag-over');
      const file = e.dataTransfer?.files?.[0];
      if (!file) return;
      await loadCustomSampleFile(track.id, file);
    });

    if (track.row === 'top') {
      els.padRowTop.appendChild(pad);
    } else {
      els.padRowBottom.appendChild(pad);
    }
    padElements.set(track.id, pad);
  }
}

function buildSequencerSteps() {
  els.stepStrip.innerHTML = '';
  stepElements.length = 0;

  for (let i = 0; i < 16; i++) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'step-key';
    btn.dataset.localStep = String(i);
    btn.dataset.group = String(Math.floor(i / 4));
    btn.innerHTML = `
      <span class="step-led" aria-hidden="true"></span>
      <span class="step-num">${String(i + 1).padStart(2, '0')}</span>
      <span class="step-meta"></span>
      <span class="step-vel-bar" aria-hidden="true"><span class="step-vel-fill"></span></span>
    `;

    btn.addEventListener('click', (e) => handleStepClick(i, e));
    btn.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      handleStepSecondaryAction(i);
    });

    els.stepStrip.appendChild(btn);
    stepElements.push(btn);
  }
}

// ==================== PAD & STEP INTERACTION ====================

function handlePadTrigger(track, velocity = 0.88, selectTrack = true) {
  pulsePad(track.id);

  if (ui.activePart === 'bass') {
    // Chromatic 1-octave Bass keyboard on the 13 pads
    const midi = (ui.bassOctave + 1) * 12 + track.bassSemitone;
    const noteName = `${NOTE_NAMES[midi % 12]}${Math.floor(midi / 12) - 1}`;
    const stepDur = (60 / sequencer.bpm / 4) * 1.5;
    audio.triggerBass(noteName, audio.currentTime, stepDur, velocity, false);

    // Write the played note directly into the currently selected bass step
    const pat = sequencer.activePattern;
    const bStep = pat.bass[ui.selectedBassStep];
    if (bStep) {
      bStep.note = noteName;
      bStep.active = true;
      bStep.velocity = Number(velocity.toFixed(2));
      sequencer._scheduleSave();
    }
    flashLcd(`BASS PLAY: ${noteName} (VEL ${Math.round(velocity * 100)}%)`);
    renderAll();
    return;
  }

  // Drums mode
  if (selectTrack) {
    ui.selectedDrumTrack = track.id;
  }
  audio.triggerDrum(track.id, audio.currentTime, velocity);
  flashLcd(`HIT ${track.name.toUpperCase()} [${track.short}] VEL ${Math.round(velocity * 100)}%`);
  renderAll();
}

function startLiveRoll(track, vel) {
  stopLiveRoll();
  heldRollPad = track.id;
  const intervalMs = Math.max(35, Math.round((60 / sequencer.bpm / 8) * 1000)); // 32nd-note synced roll
  liveRollInterval = setInterval(() => {
    if (!heldRollPad) return;
    audio.triggerDrum(track.id, audio.currentTime, vel * 0.9);
    pulsePad(track.id);
  }, intervalMs);
}

function stopLiveRoll() {
  heldRollPad = null;
  if (liveRollInterval) {
    clearInterval(liveRollInterval);
    liveRollInterval = null;
  }
}

function handleStepClick(localStepIndex, event) {
  const stepIdx = ui.barPage * 16 + localStepIndex;
  const pat = sequencer.activePattern;

  if (ui.activePart === 'bass') {
    const cell = pat.bass[stepIdx];
    if (event.shiftKey) {
      // Shift+click selects bass step for editing without toggling
      ui.selectedBassStep = stepIdx;
    } else {
      cell.active = !cell.active;
      ui.selectedBassStep = stepIdx;
      if (cell.active) {
        audio.ensureUnlocked().then(() => {
          audio.triggerBass(cell.note, audio.currentTime, 0.16, cell.velocity, false);
        });
      }
      sequencer._scheduleSave();
    }
    renderAll();
    return;
  }

  // Drums mode
  const cell = pat.drums[ui.selectedDrumTrack][stepIdx];
  if (event.shiftKey) {
    cycleDrumStepRoll(stepIdx);
    return;
  }

  cell.active = !cell.active;
  if (cell.active) {
    cell.roll = normalizeRoll(els.stepRollPaint.value);
    if (!cell.velocity) cell.velocity = 0.88;
  } else {
    cell.roll = 'off';
  }
  sequencer._scheduleSave();
  renderAll();
}

function handleStepSecondaryAction(localStepIndex) {
  const stepIdx = ui.barPage * 16 + localStepIndex;
  if (ui.activePart === 'bass') {
    // Right-click on bass step toggles Slide/Glide
    const cell = sequencer.activePattern.bass[stepIdx];
    cell.active = true;
    cell.slide = !cell.slide;
    ui.selectedBassStep = stepIdx;
    sequencer._scheduleSave();
    flashLcd(`BASS STEP ${stepIdx + 1} SLIDE ${cell.slide ? 'ON' : 'OFF'}`);
    renderAll();
    return;
  }
  cycleDrumStepRoll(stepIdx);
}

function cycleDrumStepRoll(stepIdx) {
  const cell = sequencer.activePattern.drums[ui.selectedDrumTrack][stepIdx];
  if (!cell.active) {
    cell.active = true;
    cell.roll = 'flam';
  } else {
    const cur = normalizeRoll(cell.roll);
    const nextIdx = (ROLL_MODES.indexOf(cur) + 1) % ROLL_MODES.length;
    cell.roll = ROLL_MODES[nextIdx];
  }
  sequencer._scheduleSave();
  flashLcd(`${ui.selectedDrumTrack.toUpperCase()} STP ${stepIdx + 1} ROLL: ${cell.roll.toUpperCase()}`);
  renderAll();
}

async function loadCustomSampleFile(trackId, file) {
  try {
    await audio.ensureUnlocked();
    const entry = await sampleStore.loadFileForPad(trackId, file, audio.ctx);
    ui.selectedDrumTrack = trackId;
    ui.activePart = 'drums';
    audio.triggerDrum(trackId, audio.currentTime, 0.92);
    pulsePad(trackId);
    flashLcd(`LOADED ${truncateFilename(entry.filename, 18)} -> ${trackId.toUpperCase()}`);
    announce(`Loaded sample ${entry.filename} onto ${trackId}`);
    renderAll();
  } catch (err) {
    console.error('[WD-98] Sample decode error:', err);
    flashLcd(`SAMPLE ERROR: UNSUPPORTED AUDIO`);
    announce('Could not decode audio file.');
  }
}

async function revertPadToSynth(trackId) {
  await sampleStore.clearSample(trackId);
  flashLcd(`PAD ${trackId.toUpperCase()} REVERTED TO SYNTH`);
  announce(`Reverted ${trackId} to synth voice`);
  renderAll();
}

// ==================== EVENT BINDINGS ====================

function bindEvents() {
  // Topbar controls
  els.kitSelect.addEventListener('change', async () => {
    const kit = els.kitSelect.value;
    sequencer.setKit(kit);
    if (!sequencer.preserveSamplesOnKitChange) {
      await sampleStore.setAllSamplesEnabled(false);
    } else {
      await sampleStore.setAllSamplesEnabled(true);
    }
    flashLcd(`KIT LOADED: ${kit.toUpperCase()}`);
    renderAll();
  });

  els.preserveSamplesBtn.addEventListener('click', async () => {
    sequencer.preserveSamplesOnKitChange = !sequencer.preserveSamplesOnKitChange;
    await sampleStore.setAllSamplesEnabled(sequencer.preserveSamplesOnKitChange);
    sequencer._scheduleSave();
    flashLcd(sequencer.preserveSamplesOnKitChange ? 'CUSTOM SAMPLES: ACTIVE' : 'CUSTOM SAMPLES: BYPASSED');
    renderAll();
  });

  els.presetSelect.addEventListener('change', () => {
    const name = els.presetSelect.value;
    if (!name) return;
    const res = sequencer.loadPresetPattern(name);
    if (res.ok) {
      ui.barPage = 0;
      flashLcd(`PRESET: ${res.preset.toUpperCase()} (${res.bpm} BPM)`);
      announce(`Loaded preset ${res.preset}`);
    }
    els.presetSelect.value = '';
    renderAll();
  });

  els.audioStatusBtn.addEventListener('click', async () => {
    await audio.ensureUnlocked();
    renderAudioStatus();
  });

  // Transport
  els.playBtn.addEventListener('click', () => sequencer.togglePlay());
  els.stopBtn.addEventListener('click', () => sequencer.stop());
  els.tapBtn.addEventListener('click', () => {
    const bpm = sequencer.tapTempo();
    flashLcd(`TAP TEMPO: ${bpm} BPM`);
  });

  els.bpmInput.addEventListener('change', () => sequencer.setBpm(els.bpmInput.value));
  els.bpmDown.addEventListener('click', () => sequencer.setBpm(sequencer.bpm - 1));
  els.bpmUp.addEventListener('click', () => sequencer.setBpm(sequencer.bpm + 1));

  els.swingRange.addEventListener('input', () => {
    sequencer.setSwing(els.swingRange.value);
  });

  els.songModeBtn.addEventListener('click', () => {
    sequencer.setSongMode(!sequencer.songMode);
    flashLcd(sequencer.songMode ? 'SONG CHAIN MODE: ON' : 'PATTERN MODE: ON');
  });

  // Part Mute / Solo
  els.muteDrumsBtn.addEventListener('click', () => sequencer.togglePartMute('drums'));
  els.soloDrumsBtn.addEventListener('click', () => sequencer.togglePartSolo('drums'));
  els.muteBassBtn.addEventListener('click', () => sequencer.togglePartMute('bass'));
  els.soloBassBtn.addEventListener('click', () => sequencer.togglePartSolo('bass'));

  // Pad Mute / Solo / Load / Revert
  els.padMuteBtn.addEventListener('click', () => sequencer.toggleDrumMute(ui.selectedDrumTrack));
  els.padSoloBtn.addEventListener('click', () => sequencer.toggleDrumSolo(ui.selectedDrumTrack));

  els.padFileInput.addEventListener('change', async () => {
    const file = els.padFileInput.files?.[0];
    if (file) {
      await loadCustomSampleFile(ui.selectedDrumTrack, file);
    }
    els.padFileInput.value = '';
  });

  els.padRevertBtn.addEventListener('click', () => revertPadToSynth(ui.selectedDrumTrack));

  // Sample Trim / Pitch / Decay sliders
  els.smpTrim.addEventListener('input', async () => {
    const val = Number(els.smpTrim.value) / 100;
    await sampleStore.updateSampleParams(ui.selectedDrumTrack, { startTrim: val });
    els.smpTrimVal.textContent = `${els.smpTrim.value}%`;
  });

  els.smpRate.addEventListener('input', async () => {
    const rate = Number(els.smpRate.value) / 100;
    await sampleStore.updateSampleParams(ui.selectedDrumTrack, { playbackRate: rate });
    els.smpRateVal.textContent = `${rate.toFixed(2)}x`;
  });

  els.smpDecay.addEventListener('input', async () => {
    const dec = Number(els.smpDecay.value) / 100;
    await sampleStore.updateSampleParams(ui.selectedDrumTrack, { decay: dec });
    els.smpDecayVal.textContent = `${els.smpDecay.value}%`;
  });

  // Bass context controls
  els.bassOctDown.addEventListener('click', () => {
    ui.bassOctave = clamp(ui.bassOctave - 1, 1, 3);
    renderBassContext();
    renderPads();
  });

  els.bassOctUp.addEventListener('click', () => {
    ui.bassOctave = clamp(ui.bassOctave + 1, 1, 3);
    renderBassContext();
    renderPads();
  });

  els.bassSlideBtn.addEventListener('click', () => {
    const cell = sequencer.activePattern.bass[ui.selectedBassStep];
    cell.slide = !cell.slide;
    sequencer._scheduleSave();
    renderAll();
  });

  els.bassNoteSelect.addEventListener('change', () => {
    const cell = sequencer.activePattern.bass[ui.selectedBassStep];
    cell.note = els.bassNoteSelect.value;
    cell.active = true;
    sequencer._scheduleSave();
    audio.ensureUnlocked().then(() => audio.triggerBass(cell.note, audio.currentTime, 0.2, cell.velocity, false));
    renderAll();
  });

  els.bassLenSelect.addEventListener('change', () => {
    const cell = sequencer.activePattern.bass[ui.selectedBassStep];
    cell.length = Number(els.bassLenSelect.value);
    sequencer._scheduleSave();
    renderAll();
  });

  els.bassVelRange.addEventListener('input', () => {
    const cell = sequencer.activePattern.bass[ui.selectedBassStep];
    cell.velocity = Number(els.bassVelRange.value) / 100;
    els.bassVelVal.textContent = `${els.bassVelRange.value}%`;
    sequencer._scheduleSave();
    renderStepStrip();
  });

  // Part selector (Drums / Bass) & Live Roll
  els.partDrumsBtn.addEventListener('click', () => {
    ui.activePart = 'drums';
    renderAll();
  });

  els.partBassBtn.addEventListener('click', () => {
    ui.activePart = 'bass';
    renderAll();
  });

  els.liveRollBtn.addEventListener('click', () => {
    ui.liveRoll = !ui.liveRoll;
    renderAll();
  });

  // Sequencer length / Bar A-B / Clear
  els.len16Btn.addEventListener('click', () => {
    sequencer.setPatternLength(16);
    ui.barPage = 0;
    renderAll();
  });

  els.len32Btn.addEventListener('click', () => {
    sequencer.setPatternLength(32);
    renderAll();
  });

  els.barABtn.addEventListener('click', () => {
    ui.barPage = 0;
    renderAll();
  });

  els.barBBtn.addEventListener('click', () => {
    if (sequencer.activePattern.length === 32) {
      ui.barPage = 1;
      renderAll();
    }
  });

  els.copyABBtn.addEventListener('click', () => {
    sequencer.duplicateBarAToB();
    ui.barPage = 1;
    flashLcd('COPIED BAR A -> BAR B (32 STP)');
    renderAll();
  });

  els.clearTrackBtn.addEventListener('click', () => {
    const target = ui.activePart === 'bass' ? 'bass' : ui.selectedDrumTrack;
    sequencer.clearPattern(target);
    flashLcd(`CLEARED TRACK: ${target.toUpperCase()}`);
  });

  els.clearPatternBtn.addEventListener('click', () => {
    sequencer.clearPattern('all');
    flashLcd(`CLEARED PATTERN ${patternCode(sequencer.activePatternIndex)}`);
  });

  // Rotary Knobs + Target switch
  for (const btn of els.targetBtns) {
    btn.addEventListener('click', () => {
      ui.knobTarget = btn.dataset.target;
      renderKnobs();
      flashLcd(`KNOBS TARGET: ${ui.knobTarget.toUpperCase()}`);
    });
  }

  for (const knobEl of els.knobs) {
    bindKnobControl(knobEl);
  }

  // Modals (Song Chain, JSON I/O, WebMCP Inspector)
  els.openSongBtn.addEventListener('click', () => {
    renderSongChainModal();
    els.songDialog.showModal();
  });

  els.chainAddBtn.addEventListener('click', () => {
    const idx = Number(els.chainAddSelect.value);
    sequencer.setSongChain([...sequencer.songChain, idx]);
    renderSongChainModal();
  });

  els.chainClearBtn.addEventListener('click', () => {
    sequencer.setSongChain([]);
    renderSongChainModal();
  });

  els.openIoBtn.addEventListener('click', () => {
    els.ioJsonTextarea.value = sequencer.exportStateJSON();
    els.ioStatusMsg.textContent = '';
    els.ioDialog.showModal();
  });

  els.ioDownloadBtn.addEventListener('click', () => {
    const blob = new Blob([sequencer.exportStateJSON()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `wd98-groovebox-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    els.ioStatusMsg.textContent = 'Exported JSON preset file.';
  });

  els.ioCopyBtn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(sequencer.exportStateJSON());
      els.ioStatusMsg.textContent = 'Copied full state JSON to clipboard.';
    } catch {
      els.ioStatusMsg.textContent = 'Select and copy from the JSON box below.';
    }
  });

  els.ioFileInput.addEventListener('change', async () => {
    const file = els.ioFileInput.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      sequencer.importStateJSON(text);
      els.ioJsonTextarea.value = sequencer.exportStateJSON();
      els.ioStatusMsg.textContent = `Imported "${file.name}" successfully.`;
      renderAll();
    } catch (err) {
      els.ioStatusMsg.textContent = `Import error: ${err.message}`;
    }
    els.ioFileInput.value = '';
  });

  els.ioApplyBtn.addEventListener('click', () => {
    try {
      sequencer.importStateJSON(els.ioJsonTextarea.value);
      els.ioStatusMsg.textContent = 'Applied JSON state and saved to localStorage.';
      renderAll();
    } catch (err) {
      els.ioStatusMsg.textContent = `Invalid JSON: ${err.message}`;
    }
  });

  els.ioFactoryResetBtn.addEventListener('click', () => {
    sequencer.resetFactoryState();
    els.ioJsonTextarea.value = sequencer.exportStateJSON();
    els.ioStatusMsg.textContent = 'Restored factory WD-98 patterns and kits.';
    renderAll();
  });

  // WebMCP Inspector dialog
  els.openMcpBtn.addEventListener('click', () => {
    populateMcpInspector();
    els.mcpDialog.showModal();
  });

  els.mcpToolSelect.addEventListener('change', () => updateMcpToolDetails());
  els.mcpSampleArgsBtn.addEventListener('click', () => fillSampleMcpArgs());
  els.mcpInvokeBtn.addEventListener('click', () => runMcpToolFromInspector());

  // Global keyboard shortcuts (play pads, Space transport, T tap tempo, R hold roll)
  window.addEventListener('keydown', async (e) => {
    if (e.repeat) return;
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (document.querySelector('dialog[open]')) return;

    if (e.code === 'Space') {
      e.preventDefault();
      await sequencer.togglePlay();
      return;
    }

    const k = e.key.toLowerCase();
    if (k === 't') {
      const bpm = sequencer.tapTempo();
      flashLcd(`TAP TEMPO: ${bpm} BPM`);
      return;
    }

    if (k === 'r') {
      ui.liveRoll = true;
      renderAll();
      return;
    }

    const padTrack = DRUM_TRACKS.find((t) => t.key === k);
    if (padTrack) {
      e.preventDefault();
      await audio.ensureUnlocked();
      const vel = e.shiftKey ? 1.0 : e.altKey ? 0.45 : 0.88;
      handlePadTrigger(padTrack, vel, true);
      if (ui.liveRoll && ui.activePart === 'drums') {
        startLiveRoll(padTrack, vel);
      }
    }
  });

  window.addEventListener('keyup', (e) => {
    const k = e.key.toLowerCase();
    if (k === 'r') {
      ui.liveRoll = false;
      stopLiveRoll();
      renderAll();
    } else if (heldRollPad) {
      const padTrack = DRUM_TRACKS.find((t) => t.key === k);
      if (padTrack && padTrack.id === heldRollPad) {
        stopLiveRoll();
      }
    }
  });
}

// ==================== ROTARY KNOB CONTROLLER ====================

function bindKnobControl(knobEl) {
  const param = knobEl.dataset.knob;
  let dragging = false;
  let startY = 0;
  let startVal = 50;

  const setKnobValue = (val) => {
    const clamped = clamp(Math.round(val), 0, 100);
    audio.setKnobs(ui.knobTarget, { [param]: clamped });
    sequencer._scheduleSave();
    renderKnobs();
    flashLcd(`${ui.knobTarget.toUpperCase()} ${param.toUpperCase()}: ${clamped}`);
  };

  knobEl.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    dragging = true;
    startY = e.clientY;
    startVal = audio.getKnobs(ui.knobTarget)[param];
    knobEl.setPointerCapture(e.pointerId);
  });

  knobEl.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const dy = startY - e.clientY;
    const sensitivity = e.shiftKey ? 0.25 : 0.65;
    setKnobValue(startVal + dy * sensitivity);
  });

  knobEl.addEventListener('pointerup', (e) => {
    dragging = false;
    if (knobEl.hasPointerCapture(e.pointerId)) {
      knobEl.releasePointerCapture(e.pointerId);
    }
  });

  knobEl.addEventListener('wheel', (e) => {
    e.preventDefault();
    const cur = audio.getKnobs(ui.knobTarget)[param];
    const delta = e.deltaY < 0 ? 3 : -3;
    setKnobValue(cur + delta);
  }, { passive: false });

  knobEl.addEventListener('dblclick', () => {
    setKnobValue(DEFAULT_KNOBS[param]);
  });

  knobEl.addEventListener('keydown', (e) => {
    const cur = audio.getKnobs(ui.knobTarget)[param];
    let next = null;
    if (e.key === 'ArrowUp' || e.key === 'ArrowRight') next = cur + 2;
    if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') next = cur - 2;
    if (e.key === 'PageUp') next = cur + 10;
    if (e.key === 'PageDown') next = cur - 10;
    if (e.key === 'Home') next = 0;
    if (e.key === 'End') next = 100;
    if (next !== null) {
      e.preventDefault();
      setKnobValue(next);
    }
  });
}

// ==================== RENDERING ====================

function renderAll() {
  renderAudioStatus();
  renderTransportAndBank();
  renderKnobs();
  renderContextInspector();
  renderPads();
  renderLengthAndBarButtons();
  renderStepStrip();
  renderLcd();
}

function renderAudioStatus() {
  if (audio.unlocked) {
    els.audioLed.classList.add('on-green');
    els.audioLed.classList.remove('on-amber');
    els.audioStatusText.textContent = 'AUDIO LIVE';
  } else {
    els.audioLed.classList.add('on-amber');
    els.audioLed.classList.remove('on-green');
    els.audioStatusText.textContent = 'CLICK AUDIO';
  }
}

function renderTransportAndBank() {
  els.kitSelect.value = audio.activeKitName;
  els.preserveSamplesBtn.setAttribute('aria-pressed', String(sequencer.preserveSamplesOnKitChange));

  els.playBtn.setAttribute('aria-pressed', String(sequencer.isPlaying));
  els.playBtnLabel.textContent = sequencer.isPlaying ? 'PAUSE/STOP' : 'PLAY';
  els.bpmInput.value = String(sequencer.bpm);
  els.swingRange.value = String(sequencer.swing);
  els.swingVal.textContent = `${sequencer.swing}%`;

  els.songModeBtn.setAttribute('aria-pressed', String(sequencer.songMode));
  els.bankCodeLabel.textContent = patternCode(sequencer.activePatternIndex);

  const chainSet = new Set(sequencer.songChain);
  for (let i = 0; i < patternButtons.length; i++) {
    const btn = patternButtons[i];
    btn.classList.toggle('active', i === sequencer.activePatternIndex);
    btn.classList.toggle('in-chain', chainSet.has(i));
  }

  els.muteDrumsBtn.setAttribute('aria-pressed', String(sequencer.partMute.drums));
  els.soloDrumsBtn.setAttribute('aria-pressed', String(sequencer.partSolo.drums));
  els.muteBassBtn.setAttribute('aria-pressed', String(sequencer.partMute.bass));
  els.soloBassBtn.setAttribute('aria-pressed', String(sequencer.partSolo.bass));
}

function renderKnobs() {
  const vals = audio.getKnobs(ui.knobTarget);

  for (const btn of els.targetBtns) {
    const active = btn.dataset.target === ui.knobTarget;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', String(active));
  }

  for (const knobEl of els.knobs) {
    const param = knobEl.dataset.knob;
    const v = Math.round(vals[param] ?? 50);
    // Map 0..100 -> -135deg .. +135deg
    const deg = -135 + (v / 100) * 270;
    knobEl.style.setProperty('--knob-angle', `${deg}deg`);
    knobEl.setAttribute('aria-valuenow', String(v));
    const valEl = document.querySelector(`[data-knob-val="${param}"]`);
    if (valEl) valEl.textContent = String(v);
  }
}

function renderContextInspector() {
  const isBass = ui.activePart === 'bass';
  els.drumContextPanel.hidden = isBass;
  els.bassContextPanel.hidden = !isBass;

  if (isBass) {
    renderBassContext();
  } else {
    renderDrumSampleContext();
  }
}

function renderDrumSampleContext() {
  const id = ui.selectedDrumTrack;
  const meta = DRUM_TRACK_MAP[id];
  const sample = sampleStore.getSample(id);
  const sampleActive = sampleStore.isSampleActive(id);

  els.ctxPadName.textContent = `PAD: ${meta.name.toUpperCase()} (${meta.short})`;
  els.padMuteBtn.setAttribute('aria-pressed', String(sequencer.drumMute[id]));
  els.padSoloBtn.setAttribute('aria-pressed', String(sequencer.drumSolo[id]));

  if (sample && sampleActive) {
    els.ctxSourcePill.textContent = `SMP: ${truncateFilename(sample.filename, 16)}`;
    els.ctxSourcePill.classList.add('is-sample');
    els.padRevertBtn.disabled = false;
    els.smpTrim.disabled = false;
    els.smpRate.disabled = false;
    els.smpDecay.disabled = false;

    const trimPct = Math.round(sample.startTrim * 100);
    const ratePct = Math.round(sample.playbackRate * 100);
    const decPct = Math.round(sample.decay * 100);

    els.smpTrim.value = String(trimPct);
    els.smpTrimVal.textContent = `${trimPct}%`;
    els.smpRate.value = String(ratePct);
    els.smpRateVal.textContent = `${sample.playbackRate.toFixed(2)}x`;
    els.smpDecay.value = String(decPct);
    els.smpDecayVal.textContent = `${decPct}%`;
  } else {
    els.ctxSourcePill.textContent = sample ? 'SYNTH (SMP BYPASSED)' : 'SYNTH VOICE';
    els.ctxSourcePill.classList.remove('is-sample');
    els.padRevertBtn.disabled = !sample;
    els.smpTrim.disabled = true;
    els.smpRate.disabled = true;
    els.smpDecay.disabled = true;
    els.smpTrim.value = '0';
    els.smpTrimVal.textContent = '0%';
    els.smpRate.value = '100';
    els.smpRateVal.textContent = '1.00x';
    els.smpDecay.value = '100';
    els.smpDecayVal.textContent = '100%';
  }
}

function renderBassContext() {
  const stepIdx = clamp(ui.selectedBassStep, 0, sequencer.activePattern.length - 1);
  ui.selectedBassStep = stepIdx;
  const cell = sequencer.activePattern.bass[stepIdx];

  els.bassStepLabel.textContent = `BASS STEP ${String(stepIdx + 1).padStart(2, '0')}`;
  els.bassNotePill.textContent = `${cell.note}${cell.slide ? ' ~' : ''}`;
  els.bassOctReadout.textContent = `OCT ${ui.bassOctave}`;
  els.bassSlideBtn.setAttribute('aria-pressed', String(Boolean(cell.slide)));

  // Ensure select reflects note (normalize flats like Bb1 -> A#1 if needed)
  const normalizedNote = normalizeNoteToSharp(cell.note);
  if ([...els.bassNoteSelect.options].some((o) => o.value === normalizedNote)) {
    els.bassNoteSelect.value = normalizedNote;
  }
  els.bassLenSelect.value = String(clamp(cell.length || 1, 1, 4));
  const velPct = Math.round((cell.velocity ?? 0.85) * 100);
  els.bassVelRange.value = String(velPct);
  els.bassVelVal.textContent = `${velPct}%`;
}

function renderPads() {
  const isBass = ui.activePart === 'bass';
  els.partDrumsBtn.classList.toggle('active', !isBass);
  els.partDrumsBtn.setAttribute('aria-pressed', String(!isBass));
  els.partBassBtn.classList.toggle('active', isBass);
  els.partBassBtn.setAttribute('aria-pressed', String(isBass));
  els.liveRollBtn.setAttribute('aria-pressed', String(ui.liveRoll));

  for (const track of DRUM_TRACKS) {
    const pad = padElements.get(track.id);
    if (!pad) continue;
    const sample = sampleStore.getSample(track.id);
    const hasActiveSample = sampleStore.isSampleActive(track.id);

    pad.classList.toggle('selected', !isBass && ui.selectedDrumTrack === track.id);
    pad.classList.toggle('has-sample', !isBass && hasActiveSample);
    pad.classList.toggle('muted', !isBass && sequencer.drumMute[track.id]);

    const row = pad.querySelector('.pad-sample-row');
    if (isBass) {
      const midi = (ui.bassOctave + 1) * 12 + track.bassSemitone;
      const note = `${NOTE_NAMES[midi % 12]}${Math.floor(midi / 12) - 1}`;
      row.innerHTML = `<span class="pad-bass-tag">BASS ${note}</span>`;
    } else if (sample && hasActiveSample) {
      row.innerHTML = `
        <span class="pad-smp-tag" title="${escapeAttr(sample.filename)}">SMP:${escapeHtml(truncateFilename(sample.filename, 10))}</span>
        <button type="button" class="pad-revert-x" aria-label="Revert ${track.name} to synth" title="Revert to synth">×</button>
      `;
      const xBtn = row.querySelector('.pad-revert-x');
      xBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        revertPadToSynth(track.id);
      });
    } else {
      row.innerHTML = `<span class="pad-smp-tag" style="color: #6b7788;">SYNTH</span>`;
    }
  }
}

function renderLengthAndBarButtons() {
  const pat = sequencer.activePattern;
  const is32 = pat.length === 32;
  if (!is32) ui.barPage = 0;

  els.len16Btn.classList.toggle('active', !is32);
  els.len16Btn.setAttribute('aria-pressed', String(!is32));
  els.len32Btn.classList.toggle('active', is32);
  els.len32Btn.setAttribute('aria-pressed', String(is32));

  els.barABtn.classList.toggle('active', ui.barPage === 0);
  els.barABtn.setAttribute('aria-pressed', String(ui.barPage === 0));
  els.barBBtn.disabled = !is32;
  els.barBBtn.classList.toggle('active', ui.barPage === 1);
  els.barBBtn.setAttribute('aria-pressed', String(ui.barPage === 1));
}

function renderStepStrip() {
  const pat = sequencer.activePattern;
  const isBass = ui.activePart === 'bass';
  const offset = ui.barPage * 16;

  if (isBass) {
    els.seqActiveTrack.textContent = `TRACK: BASSLINE (MONO SYNTH)`;
  } else {
    const meta = DRUM_TRACK_MAP[ui.selectedDrumTrack];
    els.seqActiveTrack.textContent = `TRACK: ${meta.name.toUpperCase()} (${meta.short})`;
  }

  for (let i = 0; i < 16; i++) {
    const stepIdx = offset + i;
    const btn = stepElements[i];
    const numEl = btn.querySelector('.step-num');
    const metaEl = btn.querySelector('.step-meta');
    const velFill = btn.querySelector('.step-vel-fill');

    numEl.textContent = String(stepIdx + 1).padStart(2, '0');

    if (isBass) {
      const cell = pat.bass[stepIdx];
      btn.classList.toggle('active', cell.active);
      btn.classList.toggle('selected-bass-step', stepIdx === ui.selectedBassStep);
      metaEl.textContent = cell.active ? `${cell.note}${cell.slide ? '~' : ''}` : '';
      velFill.style.setProperty('--vel-pct', cell.active ? `${Math.round(cell.velocity * 100)}%` : '0%');
      btn.setAttribute('aria-pressed', String(cell.active));
      btn.setAttribute('aria-label', `Bass step ${stepIdx + 1}, ${cell.active ? cell.note : 'inactive'}`);
    } else {
      const cell = pat.drums[ui.selectedDrumTrack][stepIdx];
      btn.classList.toggle('active', cell.active);
      btn.classList.remove('selected-bass-step');
      const roll = normalizeRoll(cell.roll);
      metaEl.textContent = cell.active && roll !== 'off' ? roll.toUpperCase() : '';
      velFill.style.setProperty('--vel-pct', cell.active ? `${Math.round(cell.velocity * 100)}%` : '0%');
      btn.setAttribute('aria-pressed', String(cell.active));
      btn.setAttribute('aria-label', `${ui.selectedDrumTrack} step ${stepIdx + 1}, ${cell.active ? 'active' : 'inactive'}`);
    }
  }

  updatePlayingStepHighlight(ui.playingStep);
}

function updatePlayingStepHighlight(step) {
  const offset = ui.barPage * 16;
  for (let i = 0; i < 16; i++) {
    stepElements[i].classList.toggle('playing', step >= 0 && step === offset + i);
  }
}

function renderLcd() {
  const pat = sequencer.activePattern;
  const kit = audio.getKit();
  els.lcdPattern.textContent = `${patternCode(sequencer.activePatternIndex)} ${pat.name}`;
  els.lcdKit.textContent = `KIT: ${kit.short}`;
  els.lcdTempo.textContent = `${String(sequencer.bpm).padStart(3, '0')} BPM · SW ${sequencer.swing}%`;

  if (ui.lcdFlashText) {
    els.lcdTrackTitle.textContent = ui.lcdFlashText;
  } else if (ui.activePart === 'bass') {
    const bCell = pat.bass[ui.selectedBassStep];
    els.lcdTrackTitle.textContent = `BASSLINE · STP ${String(ui.selectedBassStep + 1).padStart(2, '0')} [${bCell.note}] GATE ${bCell.length}/16`;
  } else {
    const meta = DRUM_TRACK_MAP[ui.selectedDrumTrack];
    const sample = sampleStore.getSample(ui.selectedDrumTrack);
    const activeSmp = sampleStore.isSampleActive(ui.selectedDrumTrack);
    if (sample && activeSmp) {
      els.lcdTrackTitle.textContent = `DRUM: ${meta.name.toUpperCase()} [${meta.short}] · SMP ${truncateFilename(sample.filename, 14)}`;
    } else {
      els.lcdTrackTitle.textContent = `DRUM: ${meta.name.toUpperCase()} [${meta.short}] · SYNTH`;
    }
  }

  const mKnobs = audio.getKnobs(ui.knobTarget);
  els.lcdSubReadout.textContent =
    `${ui.knobTarget.toUpperCase()} CUT:${mKnobs.cutoff} RES:${mKnobs.resonance} DEC:${mKnobs.decay} DRV:${mKnobs.drive} REV:${mKnobs.reverb} DLY:${mKnobs.delay}`;

  const chainTxt = sequencer.songMode
    ? `SONG [${sequencer.songChainPos + 1}/${Math.max(1, sequencer.songChain.length)}]`
    : `PAT (${pat.length} STP)`;
  els.lcdModeFlag.textContent = `MODE: ${chainTxt}`;
  els.lcdMcpActivity.textContent = ui.mcpActivityText;
  renderLcdStepOnly();
}

function renderLcdStepOnly() {
  const len = sequencer.activePattern.length;
  const stp = ui.playingStep >= 0 ? String(ui.playingStep + 1).padStart(2, '0') : '--';
  els.lcdStepReadout.textContent = `STEP ${stp}/${len}`;
}

function flashLcd(msg) {
  ui.lcdFlashText = msg;
  renderLcd();
  clearTimeout(ui.lcdFlashTimer);
  ui.lcdFlashTimer = setTimeout(() => {
    ui.lcdFlashText = null;
    renderLcd();
  }, 1800);
}

function pulsePad(trackId) {
  const pad = padElements.get(trackId);
  if (!pad) return;
  pad.classList.add('triggered');
  clearTimeout(pad._pulseTimer);
  pad._pulseTimer = setTimeout(() => pad.classList.remove('triggered'), 115);
}

function startMeterLoop() {
  const tick = () => {
    const level = audio.getMeterLevel();
    const litCount = Math.round(level * els.lcdMeterBars.length);
    for (let i = 0; i < els.lcdMeterBars.length; i++) {
      els.lcdMeterBars[i].classList.toggle('lit', i < litCount);
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

// ==================== DIALOG HELPERS ====================

function renderSongChainModal() {
  els.songChainList.innerHTML = '';
  if (sequencer.songChain.length === 0) {
    els.songChainList.innerHTML = `<span class="silk-label">Chain is empty — add patterns below.</span>`;
    return;
  }

  sequencer.songChain.forEach((patIdx, pos) => {
    const chip = document.createElement('div');
    chip.className = 'chain-chip';
    chip.innerHTML = `
      <span>${pos + 1}. ${patternCode(patIdx)}</span>
      <button type="button" aria-label="Remove slot ${pos + 1} (${patternCode(patIdx)})">×</button>
    `;
    chip.querySelector('button').addEventListener('click', () => {
      const next = sequencer.songChain.filter((_, idx) => idx !== pos);
      sequencer.setSongChain(next);
      renderSongChainModal();
    });
    els.songChainList.appendChild(chip);
  });
}

function populateMcpInspector() {
  if (!ui.mcpBridge) return;
  const statusText = ui.mcpBridge.nativeApiDetected
    ? `Native document.modelContext DETECTED — ${ui.mcpBridge.registeredNames.length} tools registered live.`
    : `document.modelContext not exposed in this browser session — all ${ui.mcpBridge.listTools().length} tools are ready & testable below (and auto-register when WebMCP is enabled).`;
  els.mcpStatusBanner.textContent = statusText;

  const tools = ui.mcpBridge.listTools();
  const prev = els.mcpToolSelect.value;
  els.mcpToolSelect.innerHTML = '';
  for (const t of tools) {
    const opt = document.createElement('option');
    opt.value = t.name;
    opt.textContent = t.name;
    els.mcpToolSelect.appendChild(opt);
  }
  if (prev && tools.some((t) => t.name === prev)) {
    els.mcpToolSelect.value = prev;
  }
  updateMcpToolDetails();
}

function updateMcpToolDetails() {
  if (!ui.mcpBridge) return;
  const name = els.mcpToolSelect.value;
  const tool = ui.mcpBridge.listTools().find((t) => t.name === name);
  if (!tool) return;
  els.mcpToolDesc.textContent = tool.description;
  fillSampleMcpArgs();
}

function fillSampleMcpArgs() {
  const examples = {
    get_state: {},
    set_transport: { action: 'toggle', bpm: 94, swing: 64 },
    set_kit: { kit: 'Acid Jungle' },
    set_steps: {
      track: 'snare',
      steps: [
        { step: 4, active: true, velocity: 1.0 },
        { step: 12, active: true, velocity: 0.95, roll: 'flam' },
        { step: 15, active: true, velocity: 0.7, roll: '3x' },
      ],
    },
    clear_pattern: { track: 'perc3' },
    clear_sample: { track: 'kick' },
    set_knobs: { target: 'master', cutoff: 76, resonance: 35, drive: 42, reverb: 26, delay: 24 },
    load_preset_pattern: { preset: 'Bristol Trip-Hop' },
  };
  const name = els.mcpToolSelect.value;
  els.mcpArgsTextarea.value = JSON.stringify(examples[name] ?? {}, null, 2);
}

async function runMcpToolFromInspector() {
  if (!ui.mcpBridge) return;
  const name = els.mcpToolSelect.value;
  try {
    const args = JSON.parse(els.mcpArgsTextarea.value || '{}');
    const result = await ui.mcpBridge.invoke(name, args);
    els.mcpOutputPre.innerHTML = `<code>${escapeHtml(JSON.stringify(result, null, 2))}</code>`;
  } catch (err) {
    els.mcpOutputPre.innerHTML = `<code>ERROR: ${escapeHtml(err.message)}</code>`;
  }
}

/** Progressive fallback for `<dialog closedby="any">` in browsers without `closedBy` support (e.g. Safari). */
function setupDialogLightDismissFallback() {
  if ('closedBy' in HTMLDialogElement.prototype) return;
  const outside = (e, dialog) => {
    const r = dialog.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };
  for (const dialog of document.querySelectorAll('dialog[closedby="any"]')) {
    let pressedOutside = false;
    dialog.addEventListener('pointerdown', (e) => {
      pressedOutside = outside(e, dialog);
    });
    dialog.addEventListener('pointerup', (e) => {
      if (pressedOutside && outside(e, dialog)) dialog.close();
    });
  }
}

// ==================== UTILITIES ====================

function normalizeNoteToSharp(note) {
  if (!note) return 'C2';
  const flats = { Db: 'C#', Eb: 'D#', Gb: 'F#', Ab: 'G#', Bb: 'A#' };
  const m = String(note).trim().match(/^([A-G][b#]?)(-?\d)$/);
  if (!m) return 'C2';
  const pitch = flats[m[1]] || m[1];
  return `${pitch}${m[2]}`;
}

function announce(msg) {
  els.srAnnouncer.textContent = '';
  requestAnimationFrame(() => {
    els.srAnnouncer.textContent = msg;
  });
}

function escapeHtml(str) {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

function escapeAttr(str) {
  return escapeHtml(str).replaceAll('"', '&quot;');
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

init();
