# RACK-01

A zero-dependency, local-first modular browser **synth rack / pseudo-DAW** inspired by early hardware racks and styled in **Space Age Couture** (*Light Mode: Vinyl White* & *Dark Mode: Smoked Acrylic*).

Built entirely with vanilla HTML, CSS, ES6 modules, the native **Web Audio API**, **Web MIDI API**, **IndexedDB**, and **WebMCP (`document.modelContext`)** — no build step, no frameworks, and zero external network requests.

---

## Quickstart

Native ES6 modules require serving the directory over HTTP (rather than opening `index.html` via `file://`):

```bash
# Node
npx serve .

# or Python
python -m http.server 8080
```

Open the local URL in Chrome/Edge and press **PLAY** (or `Space`) to hear the starter **WD98** boom-bap groove synced with **AURORA-X** polyphonic chords.

---

## Rack Modules & Features

### Master Transport & Mixer
- **Transport Strip:** Play/Stop (`Space`), Tap Tempo, BPM (`40–240`), Swing (`50%–75%`), Time Signature (`4/4`, `3/4`, `5/4`, `6/8`, `7/8`, `12/8`), live `BAR:BEAT:STEP` readout, Master Volume + peak VU meter, Session JSON Save/Load/Init, `+ MODULE` picker, `MIDI` port selector, interactive `TOOL` (WebMCP) playground, and `LIGHT / DARK` theme toggle.
- **Shared FX & Master Bus (`core/engine.js`):** Per-instrument channel strips (Volume, Mute, Solo, Reverb Send, Delay Send), synthetic stereo plate Reverb bus, tempo-synced stereo ping-pong feedback Delay (`1/8`, `3/16`, `1/4`), soft-clip Master Drive, and DynamicsCompressor limiter.

### Controllers
- **AR-01 Scene Arranger (`core/arranger.js`):**
  - Captures full rack snapshots (Piano Roll clips, instrument states, and channel mutes) into launchable scene pills (`INTRO`, `GROOVE`, `CHORUS`, `BREAK`).
  - **LOOP Mode:** Loops the active scene; clicking another scene while playing queues a bar-quantized switch (`NEXT`) on beat 1 of the next bar.
  - **SONG Mode:** Automatically chains ordered scenes for each scene's configured bar duration (`1B`, `2B`, `4B`, `8B`) across any time signature.
- **PR-01 Multi-Track Piano Roll & Control Router (`core/pianoroll.js`, `core/router.js`):**
  - Route polyphonic clips (`1B`, `2B`, `4B`) to any racked instrument with grid snap (`1/4`, `1/8`, `1/16`, `1/8T` triplets) and an aligned per-note **Velocity** lane.
  - Automatically switches between **Poly Keys** mode (synths) and labeled **Drum Map** mode (**WD98** pads `MIDI 36–48` + bass `24–35`).
  - **Live Recording (`REC` + `Q`):** Arm recording while playing to capture live Web MIDI or on-screen keyboard notes directly into the Piano Roll with optional grid quantization.

### Built-in Instruments
- **WD98 (`instruments/wd98.js`) — Drum & Bass Groovebox:**
  - 13 velocity-sensitive drum pads (`Z–M`, `A–H`) + monophonic Bass track.
  - 16/32-step A/B sequencer with per-step **Flam** and **2x / 3x / 4x Roll** triggers (right-click a step or use the trigger brush), plus `METER: SYNC / FREE` for odd-meter or polyrhythmic loops.
  - 4 synthesized kit presets (*90s Boom Bap*, *Trip-Hop Dust*, *Acid Jungle*, *Electro Crisp*) and 4 starter groove presets.
  - **Drag-and-drop custom samples:** Drop `.wav`, `.mp3`, `.ogg`, or `.flac` files (up to 15 MB) onto any pad; persisted locally in IndexedDB with **Start Trim**, **Pitch**, **Decay**, and one-click **Revert Synth**.
  - Real-time **Cutoff**, **Resonance**, **Decay**, and **Crush/Drive** knobs.
- **AURORA-X (`instruments/aurora-x.js`) — Dual-Oscillator Subtractive Synth:**
  - Adapted from [`thecomicopera/synthWeb`](https://github.com/thecomicopera/synthWeb).
  - Dual oscillators (`Sine`, `Square`, `Saw`, looped stereo `Noise`) with Octave/Semitone/Detune and an equal-power **Crossfader**.
  - Dual filter topologies (`24dB LP`, `12dB HP`, `Bandpass`), dual Amp & Filter ADSR envelopes, global LFO matrix (`FLT`, `PIT`, `AMP`), Poly (10-voice) / Mono Glide modes, on-board Drive/Delay/Reverb, 8 factory presets + patch randomizer, live Oscilloscope/FFT canvas, and a playable 2-octave keyboard.
- **MS-01 (`instruments/mono-synth.js`) — Compact 16-Step Mono-Synth:**
  - Single-row subtractive mono-synth (`SAW`, `SQR`, `TRI`, `SIN`) that also serves as a minimal reference template for adding new instruments.

---

## WebMCP (`document.modelContext`) Control

RACK-01 exposes full host and per-instrument control over **WebMCP**:
- Uses native `document.modelContext` when available, and automatically installs a zero-dependency `document.modelContext` shim (`registerTool`, `unregisterTool`, `getTools`, `executeTool`) in standard browsers so CDP stdio bridges (such as `synthWeb/bridge/index.js` for Claude Desktop / Cursor) work out of the box.
- Click the **`TOOL: N`** pill in the top bar to open the **Interactive WebMCP Playground** to inspect JSON schemas and execute any registered tool live.

### Host Tools
- **Transport & Rack:** `host_get_session`, `host_set_transport`, `host_add_instrument`, `host_remove_instrument`, `host_set_mixer`
- **Control Router & MIDI:** `router_get_routes`, `router_set_channel`, `router_send_note`, `router_send_cc`, `midi_get_status`
- **Piano Roll:** `pianoroll_get_state`, `pianoroll_set_notes`, `pianoroll_set_track`, `pianoroll_clear_track`, `pianoroll_set_record`
- **Scene Arranger:** `arranger_get_state`, `arranger_set_mode`, `arranger_launch_scene`, `arranger_capture_scene`, `arranger_update_scene`, `arranger_duplicate_scene`, `arranger_delete_scene`, `arranger_reorder_scenes`

### Dynamic Instrument Tools
Tools are automatically registered and unregistered under `{instanceId}.{toolName}` as instruments are added or removed:
- **WD98 (`wd98_1.*`):** `set_steps`, `clear_pattern`, `set_kit`, `set_knobs`, `clear_sample`, `load_preset_pattern`, `get_state`
- **AURORA-X (`aurora_1.*`):** `get_state`, `set_params`, `note_on`, `note_off`, `play_sequence`, `set_pattern`, `clear_pattern`, `list_presets`, `load_preset`, `randomize_patch`, `snapshot`
- **MS-01 (`synth_1.*`):** `set_pattern`, `clear_pattern`, `set_params`, `get_state`

---

## Web MIDI & CC Mapping

Connect a USB or Bluetooth MIDI controller (Chrome/Edge) and select it in the top-bar **MIDI** pill. Per-instrument MIDI channels (`OMNI` or `CH 1–16`) can be assigned in the **PR-01** header.

| MIDI CC | Mapping |
|---|---|
| `CC 1` | Mod Wheel (AURORA-X LFO Depth / WD98 Crush / MS-01 Env Mod) |
| `CC 7` | Channel Volume |
| `CC 71` | Filter Resonance |
| `CC 74` | Filter Cutoff |
| `CC 91` | Shared Reverb Send |
| `CC 94` | Shared Delay Send |

---

## Adding a Custom Instrument

Implement the contract documented in [core/instrument-contract.js](file:///c:/Users/adiss/OneDrive/Documents/code/Scaffolding/core/instrument-contract.js) and register it in [app.js](file:///c:/Users/adiss/OneDrive/Documents/code/Scaffolding/app.js) via `rack.registerType(mySynth)`:

```js
export const mySynth = {
  meta: { type: 'my-synth', displayName: 'MY-01 Synth', defaultHeight: 180, shortPrefix: 'my' },
  create() {
    return {
      meta: mySynth.meta,
      mount(containerEl, { audioCtx, outputNode, reverbSend, delaySend, sampleStore, id, onStateChange, getTransport }) {},
      onStep(stepIndex, time, stepCtx) {},
      noteOn(midiNote, velocity, time) {},        // optional: Piano Roll & MIDI support
      noteOff(midiNote, time) {},                 // optional
      allNotesOff() {},                           // optional
      onControlChange(cc, value, time) {},        // optional
      getState() { return {}; },
      setState(patch) {},
      getWebMCPTools() { return []; },
      dispose() {},
    };
  },
};
```

---

## Project Structure

```text
index.html                  # App shell, strict CSP, header & dialogs
styles.css                  # Light (Vinyl White) & Dark (Smoked Acrylic) themes
app.js                      # Host bootstrap, transport/MIDI/WebMCP UI wiring
core/
  engine.js                 # AudioContext, channel strips, Reverb/Delay sends, Limiter
  clock.js                  # Lookahead scheduler (BPM, Swing, Time Signatures, Bar hooks)
  rack.js                   # Instrument registry, unit chrome, localStorage & JSON sessions
  router.js                 # MIDI-ready note/CC routing bus
  midi.js                   # Web MIDI API input manager
  pianoroll.js              # PR-01 multi-track polyphonic Piano Roll & live recorder
  arranger.js               # AR-01 Scene Arranger & Song Mode engine
  samples.js                # IndexedDB local sample store
  webmcp.js                 # WebMCP router + zero-dependency document.modelContext shim
  instrument-contract.js    # Instrument Contract, validator, & rotary knob primitive
instruments/
  wd98.js                   # WD98 Drum & Bass Groovebox
  aurora-x.js               # AURORA-X Dual-Oscillator Synthesizer
  mono-synth.js             # MS-01 Compact Mono-Synth (adapter template)
```

---

## Security & Local-First Design
- **Zero network requests:** Enforced via a strict Content Security Policy (`connect-src 'none'`, `script-src 'self'`, `object-src 'none'`, `base-uri 'none'`).
- **Safe session & tool handling:** DOM rendering avoids untrusted `innerHTML`, deep merges guard against prototype pollution, and resource caps protect against oversized session imports, audio drops, or runaway WebMCP tool calls.
- **Local persistence:** Sessions save automatically to `localStorage` and custom audio samples stay strictly in browser IndexedDB.
