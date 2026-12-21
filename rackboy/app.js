/**
 * @fileoverview Main Rack Host Application Bootstrap & UI Controller.
 *
 * Wires together:
 * - AudioEngine (AudioContext, Master Bus, Reverb/Delay Sends, Limiter)
 * - MasterClock (rAF + Web Audio lookahead scheduler)
 * - SampleStore (IndexedDB local sample persistence)
 * - RackManager (instrument lifecycle, unit chrome, localStorage/JSON sessions)
 * - WebMCPRouter (document.modelContext host & dynamic instrument tools)
 * - Built-in instruments: WD98 Groovebox + AURORA-X Synth + MS-01 Mono Synth
 */

import { AudioEngine } from './core/engine.js';
import { MasterClock } from './core/clock.js';
import { SampleStore } from './core/samples.js';
import { RackManager } from './core/rack.js';
import { ControlRouter } from './core/router.js';
import { PianoRoll } from './core/pianoroll.js';
import { SceneArranger } from './core/arranger.js';
import { MidiManager } from './core/midi.js';
import { WebMCPRouter } from './core/webmcp.js';
import { createRotaryKnob } from './core/instrument-contract.js';
import { wd98Instrument } from './instruments/wd98.js';
import { auroraXInstrument } from './instruments/aurora-x.js';
import { monoSynthInstrument } from './instruments/mono-synth.js';

// === Core Subsystems ===
const engine = new AudioEngine();
const clock = new MasterClock(engine);
const sampleStore = new SampleStore();
const rackMountEl = document.getElementById('rack-mount');

const rack = new RackManager({
  containerEl: rackMountEl,
  engine,
  clock,
  sampleStore,
});

// Register built-in instruments
rack.registerType(wd98Instrument);
rack.registerType(auroraXInstrument);
rack.registerType(monoSynthInstrument);

// MIDI-Ready Control Router, Live Web MIDI Manager, Multi-Track Piano Roll, & Scene Arranger
const router = new ControlRouter({ engine, rack });
const midi = new MidiManager({ engine, router });
const pianoRoll = new PianoRoll({
  containerEl: document.getElementById('pianoroll-slot'),
  clock,
  router,
  rack,
});
const arranger = new SceneArranger({
  containerEl: document.getElementById('arranger-slot'),
  clock,
  rack,
  router,
  pianoRoll,
});
rack.setControllers({ router, pianoRoll, arranger });

// Initialize WebMCP Router (auto-installs document.modelContext shim if absent)
const webmcp = new WebMCPRouter({ engine, clock, rack, router, pianoRoll, midi, arranger });
rack.setWebMCP(webmcp);
webmcp.registerHostTools();

// === DOM References ===
const btnPlay = document.getElementById('btn-play');
const btnStop = document.getElementById('btn-stop');
const btnTap = document.getElementById('btn-tap');
const ledPlay = document.getElementById('led-play');
const ledStop = document.getElementById('led-stop');
const inputBpm = document.getElementById('input-bpm');
const inputSwing = document.getElementById('input-swing');
const selectMeter = document.getElementById('select-meter');
const lcdPos = document.getElementById('lcd-pos');

const ledMidi = document.getElementById('led-midi');
const selectMidiIn = document.getElementById('select-midi-in');

const btnAdd = document.getElementById('btn-add-instrument');
const addMenu = document.getElementById('add-instrument-menu');
const btnSaveJson = document.getElementById('btn-save-json');
const btnLoadJson = document.getElementById('btn-load-json');
const btnResetSession = document.getElementById('btn-reset-session');
const inputLoadJson = document.getElementById('input-load-json');

const btnWebMCP = document.getElementById('btn-webmcp');
const ledWebMCP = document.getElementById('led-webmcp');
const webmcpLabel = document.getElementById('webmcp-label');
const webmcpDialog = document.getElementById('webmcp-dialog');
const webmcpModeText = document.getElementById('webmcp-mode-text');
const webmcpToolList = document.getElementById('webmcp-tool-list');
const btnCloseWebMCP = document.getElementById('btn-close-webmcp');
const webmcpRunSelect = document.getElementById('webmcp-run-select');
const webmcpRunArgs = document.getElementById('webmcp-run-args');
const btnWebMCPRun = document.getElementById('btn-webmcp-run');
const webmcpRunStatus = document.getElementById('webmcp-run-status');
const webmcpRunOutput = document.getElementById('webmcp-run-output');

const btnThemeToggle = document.getElementById('btn-theme-toggle');
const themeToggleLabel = document.getElementById('theme-toggle-label');
const rackDialHand = document.getElementById('rack-dial-hand');

const masterDock = document.getElementById('master-fx-dock');
const btnToggleMaster = document.getElementById('btn-toggle-master');
const masterDockChevron = document.getElementById('master-dock-chevron');
const limiterGrBadge = document.getElementById('limiter-gr-badge');

// === Build Transport Master Volume & Bottom Master FX Knobs ===
const transportVolKnob = createRotaryKnob({
  label: 'MASTER',
  min: 0,
  max: 1.25,
  value: engine.state.masterVolume,
  defaultValue: 0.85,
  step: 0.01,
  size: 'sm',
  accent: 'amber',
  showValue: false,
  format: (v) => `${Math.round(v * 100)}%`,
  onChange: (v) => {
    engine.setMasterState({ masterVolume: v });
    syncMasterKnobs();
    rack.scheduleSave();
  },
});
document.getElementById('transport-master-vol').appendChild(transportVolKnob.el);

const fxReverbContainer = document.getElementById('fx-reverb-knobs');
const fxDelayContainer = document.getElementById('fx-delay-knobs');
const fxMasterContainer = document.getElementById('fx-master-knobs');

const revRetKnob = createRotaryKnob({
  label: 'RETURN',
  min: 0,
  max: 1.2,
  value: engine.state.reverbReturn,
  defaultValue: 0.4,
  step: 0.01,
  size: 'sm',
  accent: 'teal',
  format: (v) => `${Math.round(v * 100)}%`,
  onChange: (v) => {
    engine.setMasterState({ reverbReturn: v });
    rack.scheduleSave();
  },
});

const revDecayKnob = createRotaryKnob({
  label: 'DECAY',
  min: 0.4,
  max: 4.5,
  value: engine.state.reverbDecay,
  defaultValue: 2.1,
  step: 0.1,
  size: 'sm',
  accent: 'teal',
  format: (v) => `${v.toFixed(1)}s`,
  onChange: (v) => {
    engine.setMasterState({ reverbDecay: v });
    rack.scheduleSave();
  },
});

const revDampKnob = createRotaryKnob({
  label: 'DAMP',
  min: 1000,
  max: 12000,
  value: engine.state.reverbDamp,
  defaultValue: 4800,
  step: 100,
  size: 'sm',
  accent: 'teal',
  format: (v) => `${(v / 1000).toFixed(1)}k`,
  onChange: (v) => {
    engine.setMasterState({ reverbDamp: v });
    rack.scheduleSave();
  },
});
fxReverbContainer.append(revRetKnob.el, revDecayKnob.el, revDampKnob.el);

const dlyRetKnob = createRotaryKnob({
  label: 'RETURN',
  min: 0,
  max: 1.2,
  value: engine.state.delayReturn,
  defaultValue: 0.35,
  step: 0.01,
  size: 'sm',
  accent: 'teal',
  format: (v) => `${Math.round(v * 100)}%`,
  onChange: (v) => {
    engine.setMasterState({ delayReturn: v });
    rack.scheduleSave();
  },
});

const dlyFbKnob = createRotaryKnob({
  label: 'FDBK',
  min: 0,
  max: 0.82,
  value: engine.state.delayFeedback,
  defaultValue: 0.38,
  step: 0.01,
  size: 'sm',
  accent: 'teal',
  format: (v) => `${Math.round(v * 100)}%`,
  onChange: (v) => {
    engine.setMasterState({ delayFeedback: v });
    rack.scheduleSave();
  },
});
fxDelayContainer.append(dlyRetKnob.el, dlyFbKnob.el);

const masterDriveKnob = createRotaryKnob({
  label: 'DRIVE',
  min: 0,
  max: 1,
  value: engine.state.masterDrive,
  defaultValue: 0.12,
  step: 0.01,
  size: 'sm',
  accent: 'red',
  format: (v) => `${Math.round(v * 100)}%`,
  onChange: (v) => {
    engine.setMasterState({ masterDrive: v });
    rack.scheduleSave();
  },
});

const limiterThreshKnob = createRotaryKnob({
  label: 'THRESH',
  min: -20,
  max: 0,
  value: engine.state.limiterThreshold,
  defaultValue: -4,
  step: 0.5,
  size: 'sm',
  accent: 'amber',
  format: (v) => `${v.toFixed(0)}dB`,
  onChange: (v) => {
    engine.setMasterState({ limiterThreshold: v });
    rack.scheduleSave();
  },
});

const masterOutKnob = createRotaryKnob({
  label: 'OUT LVL',
  min: 0,
  max: 1.25,
  value: engine.state.masterVolume,
  defaultValue: 0.85,
  step: 0.01,
  size: 'sm',
  accent: 'amber',
  format: (v) => `${Math.round(v * 100)}%`,
  onChange: (v) => {
    engine.setMasterState({ masterVolume: v });
    syncMasterKnobs();
    rack.scheduleSave();
  },
});
fxMasterContainer.append(masterDriveKnob.el, limiterThreshKnob.el, masterOutKnob.el);

const delayDivButtons = Array.from(document.querySelectorAll('[data-delay-div]'));
for (const btn of delayDivButtons) {
  btn.addEventListener('click', () => {
    const div = Number(btn.dataset.delayDiv);
    engine.setMasterState({ delayDivision: div });
    syncMasterKnobs();
    rack.scheduleSave();
  });
}

function syncMasterKnobs() {
  const m = engine.getMasterState();
  transportVolKnob.setValue(m.masterVolume, true);
  masterOutKnob.setValue(m.masterVolume, true);
  revRetKnob.setValue(m.reverbReturn, true);
  revDecayKnob.setValue(m.reverbDecay, true);
  revDampKnob.setValue(m.reverbDamp, true);
  dlyRetKnob.setValue(m.delayReturn, true);
  dlyFbKnob.setValue(m.delayFeedback, true);
  masterDriveKnob.setValue(m.masterDrive, true);
  limiterThreshKnob.setValue(m.limiterThreshold, true);
  for (const btn of delayDivButtons) {
    btn.classList.toggle('is-active', Math.abs(Number(btn.dataset.delayDiv) - m.delayDivision) < 0.01);
  }
}

rack.onMasterUiSync(syncMasterKnobs);

// === Build LED VU Meters ===
function buildLedSegments(container, count) {
  const segs = [];
  for (let i = 0; i < count; i++) {
    const seg = document.createElement('span');
    const ratio = i / (count - 1);
    seg.className = `vu-seg ${ratio > 0.82 ? 'vu-seg--red' : ratio > 0.6 ? 'vu-seg--amber' : 'vu-seg--green'}`;
    container.appendChild(seg);
    segs.push(seg);
  }
  return segs;
}

const miniVuSegs = buildLedSegments(document.getElementById('mini-vu'), 8);
const masterVuSegs = buildLedSegments(document.getElementById('master-vu-meter'), 12);

function updateMetersLoop() {
  const { peak, reduction } = engine.getMeterData();
  const scaled = Math.min(1, Math.pow(peak * 1.35, 0.72));

  const miniLit = Math.round(scaled * miniVuSegs.length);
  for (let i = 0; i < miniVuSegs.length; i++) {
    miniVuSegs[i].classList.toggle('is-lit', i < miniLit);
  }

  const masterLit = Math.round(scaled * masterVuSegs.length);
  for (let i = 0; i < masterVuSegs.length; i++) {
    masterVuSegs[i].classList.toggle('is-lit', i < masterLit);
  }

  if (limiterGrBadge) {
    limiterGrBadge.textContent = `LIM GR: ${reduction.toFixed(1)}dB`;
    limiterGrBadge.classList.toggle('is-hot', reduction > 1.5);
  }

  requestAnimationFrame(updateMetersLoop);
}
requestAnimationFrame(updateMetersLoop);

// === Transport Wiring ===
btnPlay.addEventListener('click', () => {
  clock.toggle();
});

btnStop.addEventListener('click', () => {
  clock.stop();
});

btnTap.addEventListener('click', () => {
  clock.tapTempo();
  btnTap.classList.add('is-flash');
  window.setTimeout(() => btnTap.classList.remove('is-flash'), 110);
  rack.scheduleSave();
});

inputBpm.addEventListener('change', () => {
  clock.setBpm(Number(inputBpm.value));
  rack.scheduleSave();
});
inputBpm.addEventListener('input', () => {
  const v = Number(inputBpm.value);
  if (v >= 40 && v <= 240) {
    clock.setBpm(v);
    rack.scheduleSave();
  }
});

inputSwing.addEventListener('change', () => {
  clock.setSwing(Number(inputSwing.value));
  rack.scheduleSave();
});
inputSwing.addEventListener('input', () => {
  const v = Number(inputSwing.value);
  if (v >= 50 && v <= 75) {
    clock.setSwing(v);
    rack.scheduleSave();
  }
});

selectMeter.addEventListener('change', () => {
  clock.setTimeSignature(selectMeter.value);
  rack.scheduleSave();
});

// === Live Web MIDI Input Wiring ===
function renderMidiStatus() {
  const status = midi.getStatus();
  selectMidiIn.innerHTML = '';

  if (!status.supported) {
    const opt = document.createElement('option');
    opt.value = 'all';
    opt.textContent = 'NO WEB MIDI';
    selectMidiIn.appendChild(opt);
    selectMidiIn.disabled = true;
    ledMidi.classList.remove('hw-led--on');
    return;
  }

  selectMidiIn.disabled = false;
  if (status.inputs.length === 0) {
    const opt = document.createElement('option');
    opt.value = 'all';
    opt.textContent = status.connected ? 'NO DEVICES' : 'ENABLE MIDI';
    selectMidiIn.appendChild(opt);
    ledMidi.classList.toggle('hw-led--on', status.connected);
    ledMidi.style.setProperty('--led-color', 'var(--amber)');
    return;
  }

  const allOpt = document.createElement('option');
  allOpt.value = 'all';
  allOpt.textContent = `ALL (${status.inputs.length})`;
  selectMidiIn.appendChild(allOpt);
  for (const inp of status.inputs) {
    const opt = document.createElement('option');
    opt.value = inp.id;
    opt.textContent = inp.name;
    selectMidiIn.appendChild(opt);
  }
  selectMidiIn.value = status.selectedInputId;
  ledMidi.classList.add('hw-led--on');
  ledMidi.style.setProperty('--led-color', 'var(--amber)');
}

selectMidiIn.addEventListener('change', () => {
  midi.setSelectedInput(selectMidiIn.value);
});
selectMidiIn.addEventListener('focus', () => {
  if (!midi.connected && midi.supported) midi.init();
});
midi.onChange(renderMidiStatus);
router.onActivity((ev) => {
  if (ev.source === 'midi') {
    ledMidi.style.setProperty('--led-color', 'var(--on-olive)');
    window.setTimeout(() => ledMidi.style.setProperty('--led-color', 'var(--amber)'), 120);
  }
});

// Spacebar toggles play/stop (when not focused in form inputs)
window.addEventListener('keydown', (e) => {
  if (e.code !== 'Space' || e.repeat) return;
  const tag = document.activeElement?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON') return;
  e.preventDefault();
  clock.toggle();
});

function renderTransportState({ isPlaying, bpm, swing, timeSignature }) {
  btnPlay.classList.toggle('is-active', isPlaying);
  ledPlay.classList.toggle('hw-led--on', isPlaying);
  ledPlay.style.setProperty('--led-color', 'var(--amber)');
  ledStop.classList.toggle('hw-led--on', !isPlaying);
  ledStop.style.setProperty('--led-color', 'var(--oxblood)');
  if (document.activeElement !== inputBpm) inputBpm.value = String(Math.round(bpm));
  if (document.activeElement !== inputSwing) inputSwing.value = String(Math.round(swing));
  if (timeSignature && selectMeter && document.activeElement !== selectMeter) {
    selectMeter.value = timeSignature;
  }
}

clock.onTransportChange(renderTransportState);

clock.onVisualStep((stepIndex, bar, beat = 1, stepInBar = 1) => {
  if (stepIndex < 0) {
    lcdPos.textContent = '01:1:01';
    return;
  }
  const barStr = String(bar).padStart(2, '0');
  const stepStr = String(stepInBar).padStart(2, '0');
  lcdPos.textContent = `${barStr}:${beat}:${stepStr}`;
});

// === "+ Add Instrument" Picker Menu ===
function populateAddMenu() {
  addMenu.innerHTML = '';
  for (const meta of rack.getAvailableTypes()) {
    const item = document.createElement('button');
    item.type = 'button';
    item.role = 'menuitem';
    item.className = 'add-picker__item';

    const led = document.createElement('span');
    led.className = 'hw-led hw-led--on';
    led.style.setProperty('--led-color', meta.accentColor || 'var(--amber)');

    const nameSpan = document.createElement('span');
    nameSpan.className = 'add-picker__name';
    nameSpan.textContent = meta.displayName;

    const typeSpan = document.createElement('span');
    typeSpan.className = 'add-picker__type';
    typeSpan.textContent = meta.type;

    item.append(led, nameSpan, typeSpan);
    item.addEventListener('click', () => {
      rack.add(meta.type);
      closeAddMenu();
    });
    addMenu.appendChild(item);
  }
}

function closeAddMenu() {
  addMenu.hidden = true;
  btnAdd.setAttribute('aria-expanded', 'false');
}

btnAdd.addEventListener('click', (e) => {
  e.stopPropagation();
  const willOpen = addMenu.hidden;
  addMenu.hidden = !willOpen;
  btnAdd.setAttribute('aria-expanded', String(willOpen));
});

document.addEventListener('click', (e) => {
  if (!addMenu.hidden && !addMenu.contains(e.target) && e.target !== btnAdd) {
    closeAddMenu();
  }
});

// === Session JSON Export / Import / Reset ===
btnSaveJson.addEventListener('click', () => {
  const json = rack.exportSessionJSON();
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `rack01-session-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
});

btnLoadJson.addEventListener('click', () => {
  inputLoadJson.click();
});

const MAX_SESSION_FILE_BYTES = 2 * 1024 * 1024; // 2 MB cap on imported session JSON

inputLoadJson.addEventListener('change', async () => {
  const file = inputLoadJson.files?.[0];
  if (!file) return;
  try {
    if (file.size > MAX_SESSION_FILE_BYTES) {
      throw new Error('Session file exceeds the 2 MB size limit.');
    }
    const text = await file.text();
    const parsed = JSON.parse(text);
    rack.loadSession(parsed);
  } catch (err) {
    console.error('[Session Load] Failed:', err);
    alert(`Could not load session file: ${err.message}`);
  }
  inputLoadJson.value = '';
});

btnResetSession.addEventListener('click', () => {
  rack.loadDefaultSession();
});

// === Master Dock Collapse Toggle ===
btnToggleMaster.addEventListener('click', () => {
  const collapsed = masterDock.classList.toggle('is-collapsed');
  btnToggleMaster.setAttribute('aria-expanded', String(!collapsed));
  masterDockChevron.textContent = collapsed ? '▸' : '▾';
});

// === WebMCP Status Badge & Interactive Playground Modal ===
function buildSampleArgs(schema) {
  if (!schema || !schema.properties) return {};
  const out = {};
  const required = new Set(schema.required || []);
  for (const [key, prop] of Object.entries(schema.properties)) {
    if (!required.has(key) && Object.keys(out).length >= 3) continue;
    if (prop.default !== undefined) out[key] = prop.default;
    else if (Array.isArray(prop.enum) && prop.enum.length > 0) out[key] = prop.enum[0];
    else if (prop.type === 'number' || prop.type === 'integer') out[key] = prop.minimum ?? 0;
    else if (prop.type === 'boolean') out[key] = true;
    else if (prop.type === 'string') out[key] = '';
    else if (prop.type === 'array') out[key] = [];
    else if (prop.type === 'object') out[key] = {};
  }
  return out;
}

function updateWebMCPBadge() {
  const tools = webmcp.listTools();
  const ready = webmcp.mode.startsWith('document.modelContext') || webmcp.mode.startsWith('navigator.modelContext');
  webmcpLabel.textContent = `TOOL: ${tools.length}`;
  ledWebMCP.classList.add('hw-led--on');
  ledWebMCP.style.setProperty('--led-color', ready ? 'var(--amber)' : 'var(--steel-lt)');
  btnWebMCP.title = `WebMCP (${webmcp.mode}) — ${tools.length} tools registered. Click to test & inspect.`;
}

function selectToolInPlayground(tool) {
  if (!tool) return;
  webmcpRunSelect.value = tool.name;
  webmcpRunArgs.value = JSON.stringify(buildSampleArgs(tool.inputSchema), null, 2);
}

function renderWebMCPDialog() {
  const tools = webmcp.listTools();
  webmcpModeText.textContent = `API: ${webmcp.mode} • ${tools.length} tools (document.modelContext.getTools / executeTool ready)`;

  const prevSelected = webmcpRunSelect.value;
  webmcpRunSelect.innerHTML = '';
  for (const t of tools) {
    const opt = document.createElement('option');
    opt.value = t.name;
    opt.textContent = t.name;
    webmcpRunSelect.appendChild(opt);
  }
  if (prevSelected && tools.some((t) => t.name === prevSelected)) {
    webmcpRunSelect.value = prevSelected;
  } else if (tools[0]) {
    selectToolInPlayground(tools[0]);
  }

  webmcpToolList.innerHTML = '';
  for (const tool of tools) {
    const card = document.createElement('div');
    card.className = 'webmcp-card';

    const top = document.createElement('div');
    top.className = 'webmcp-card__top';

    const nameEl = document.createElement('code');
    nameEl.className = 'webmcp-card__name';
    nameEl.textContent = tool.name;

    const actions = document.createElement('div');
    actions.className = 'webmcp-card__actions';

    const ownerEl = document.createElement('span');
    ownerEl.className = 'webmcp-card__owner';
    ownerEl.textContent = tool.owner;

    const loadBtn = document.createElement('button');
    loadBtn.type = 'button';
    loadBtn.className = 'hw-btn hw-btn--xs webmcp-card__load';
    loadBtn.textContent = 'LOAD';
    loadBtn.addEventListener('click', () => {
      selectToolInPlayground(tool);
      webmcpRunArgs.focus();
    });

    actions.append(ownerEl, loadBtn);
    top.append(nameEl, actions);

    const descEl = document.createElement('div');
    descEl.className = 'webmcp-card__desc';
    descEl.textContent = tool.description || '';

    const schemaEl = document.createElement('pre');
    schemaEl.className = 'webmcp-card__schema';
    schemaEl.textContent = JSON.stringify(tool.inputSchema, null, 2);

    card.append(top, descEl, schemaEl);
    webmcpToolList.appendChild(card);
  }
}

webmcpRunSelect.addEventListener('change', () => {
  const tool = webmcp.listTools().find((t) => t.name === webmcpRunSelect.value);
  if (tool) selectToolInPlayground(tool);
});

btnWebMCPRun.addEventListener('click', async () => {
  const toolName = webmcpRunSelect.value;
  if (!toolName) return;
  let parsedArgs = {};
  try {
    const raw = webmcpRunArgs.value.trim();
    parsedArgs = raw ? JSON.parse(raw) : {};
  } catch (err) {
    webmcpRunStatus.textContent = 'RESPONSE — JSON PARSE ERROR';
    webmcpRunOutput.textContent = err.message;
    return;
  }

  const t0 = performance.now();
  try {
    await engine.unlock();
    const res =
      document.modelContext && typeof document.modelContext.executeTool === 'function'
        ? await document.modelContext.executeTool(toolName, parsedArgs)
        : await webmcp.invokeTool(toolName, parsedArgs);
    const dt = (performance.now() - t0).toFixed(1);
    const text = res?.content?.[0]?.text ?? JSON.stringify(res, null, 2);
    webmcpRunStatus.textContent = `RESPONSE (${dt}ms)${res?.isError ? ' — ERROR' : ' — OK'}`;
    webmcpRunOutput.textContent = text;
  } catch (err) {
    webmcpRunStatus.textContent = 'RESPONSE — EXCEPTION';
    webmcpRunOutput.textContent = err?.message || String(err);
  }
});

btnWebMCP.addEventListener('click', () => {
  renderWebMCPDialog();
  if (typeof webmcpDialog.showModal === 'function') {
    webmcpDialog.showModal();
  } else {
    webmcpDialog.setAttribute('open', '');
  }
});

btnCloseWebMCP.addEventListener('click', () => {
  webmcpDialog.close();
});

webmcpDialog.addEventListener('click', (e) => {
  if (e.target === webmcpDialog) webmcpDialog.close();
});

webmcp.onChange(() => {
  updateWebMCPBadge();
  if (webmcpDialog.open) renderWebMCPDialog();
});

// === Light / Dark Theme Toggle & Real-Time Dial Minute Hand ===
const THEME_STORAGE_KEY = 'rack01_theme';

function getInitialTheme() {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // ignore
  }
  if (typeof window.matchMedia === 'function' && window.matchMedia('(prefers-color-scheme: dark)').matches) {
    return 'dark';
  }
  return 'light';
}

function applyTheme(theme, persist = false) {
  const resolved = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.dataset.theme = resolved;
  if (themeToggleLabel) {
    themeToggleLabel.textContent = resolved === 'dark' ? 'DARK' : 'LIGHT';
  }
  if (persist) {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, resolved);
    } catch {
      // ignore
    }
  }
}

if (btnThemeToggle) {
  btnThemeToggle.addEventListener('click', () => {
    const current = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
    applyTheme(current === 'dark' ? 'light' : 'dark', true);
  });
}

function updateRackDialHand() {
  if (!rackDialHand) return;
  const now = new Date();
  const deg = ((now.getMinutes() + now.getSeconds() / 60) / 60) * 360;
  rackDialHand.setAttribute('transform', `rotate(${deg.toFixed(1)} 16.5 18)`);
}
updateRackDialHand();
window.setInterval(updateRackDialHand, 15000);

// === Boot Sequence ===
applyTheme(getInitialTheme(), false);
populateAddMenu();
if (!rack.restoreFromStorage()) {
  rack.loadDefaultSession();
}
syncMasterKnobs();
updateWebMCPBadge();

// Sync initial transport LEDs, LCD readouts, & Web MIDI status
renderTransportState(clock.getState());
renderMidiStatus();
midi.init();
