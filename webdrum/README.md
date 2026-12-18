# WebDrum WD-98

A standalone, zero-dependency, late-90s-inspired **Web Audio API** rhythm & bass groovebox with drag-and-drop local sample playback (**IndexedDB**), pattern chaining, and live AI agent control via **WebMCP (`document.modelContext`)**.

Built strictly with vanilla HTML, CSS, and ES6 JavaScript—no frameworks, no build step, and no external CDNs or audio libraries.

---

## Quick Start

Because WebDrum WD-98 uses native ES6 modules (`<script type="module">`) and exposes WebMCP (`document.modelContext`), it must be served over `http://localhost` (opening `index.html` directly via `file://` is blocked by browser CORS rules).

Run any local static server from the project folder:

```bash
# Python 3
python -m http.server 8765 --bind 127.0.0.1

# or Node.js (npx)
npx serve -l 8765
```

Then open **http://127.0.0.1:8765/** in your browser and press **PLAY** (or `Space`) to unlock Web Audio and start the groove.

---

## Features

### 3-Track Groovebox Engine
- **13 Velocity-Sensitive Groove Pads:** Arranged in a staggered 5-over-8 hardware layout. Vertical strike position controls velocity (top = accent, bottom = soft), with `Shift` for full accent and `Alt` for ghost hits.
- **Dual Drum / Chromatic Bass Mode:** Switch between **DRUMS** (13 synthesized voices with open/closed hi-hat choking) and **BASS KBD**, turning the 13 pads into a 1-octave chromatic keyboard (`C`–`C+1`, octaves 1–3) for the monophonic acid/sub/pluck bassline synth with per-step pitch, gate length (`1/16`–`4/16`), velocity, and pitch slide.
- **16/32-Step A/B Sequencer:**
  - 16 pattern slots (`A01`–`A16`) with **Song Chain Mode** for sequencing multiple patterns back-to-back.
  - **Swing / Shuffle** (`50%`–`75%`), **BPM** (`40`–`240`), **Tap Tempo**, and **Mute / Solo** per part and per drum voice.
  - **Roll / Flam / Sub-Step Triggers:** Right-click or `Shift`-click any drum step (or select a **Write Roll** mode) to cycle `OFF`, `FLAM`, `2x`, `3x` (triplet), and `4x` ratchets, plus a live hold-to-roll (`R`) button.
  - **Lookahead Web Audio Scheduler:** Schedules audio events ahead on `AudioContext.currentTime` and synchronizes step LEDs and pad flashes via `requestAnimationFrame` for rock-solid timing.

### Real-Time Synthesis, Kits & Custom Sample Slots
- **100% Synthesized Audio Engine:** Generates kicks, snares, rimshots, multi-tap claps, 6-oscillator metallic hats, crash cymbals, toms, percussion/FX, and a resonant monophonic bass synth entirely with native Web Audio nodes.
- **4 Drum Kits:** *90s Boom Bap*, *Trip-Hop Dust*, *Acid Jungle*, and *Electro Crisp*.
- **4 Starter Grooves:** *90s Boom Bap*, *Bristol Trip-Hop*, *Amen-ish Break*, and *Electro Funk* (preloaded into `A01`–`A04` and loadable anytime).
- **Drag-and-Drop Custom Samples:** Drop any local `.wav`, `.mp3`, `.ogg`, or `.flac` file directly onto a drum pad (or use **LOAD SMP**). Samples are stored as raw `ArrayBuffer`s in **IndexedDB** (`wd98-samples-db`), route through the shared filter, drive, and FX chain, and provide per-pad **Start Trim**, **Pitch/Rate**, **Decay**, kit-switch toggle (**KEEP SMP**), and one-click revert to **SYNTH**.

### Real-Time Sound-Shaping Knobs
Six tactile rotary knobs (drag vertically, scroll wheel, double-click to reset, or use arrow keys) assignable to **MST** (Master), **DRM** (Drums), or **BAS** (Bass):
- **CUTOFF** & **RESO** — Resonant lowpass filter
- **DECAY** — Global/part voice envelope scaling
- **DRIVE / LOFI** — Hybrid analog saturation and progressive lo-fi bitcrush quantization
- **REVERB** — Send level to a procedurally generated stereo room impulse response (`ConvolverNode`)
- **DELAY** — Send level to a tempo-synced stereo dub echo

### Local-First Persistence
- Patterns, kits, knob positions, mixer mutes/solos, and song chains auto-save to `localStorage` (`wd98-groovebox-state-v1`).
- Use **JSON I/O** to download, copy, paste, or import full machine states, or trigger a factory reset.

---

## Keyboard Shortcuts

| Key(s) | Action |
| :--- | :--- |
| `Space` | Play / Stop transport |
| `T` | Tap Tempo |
| `R` (hold) | Live 32nd-note pad roll |
| `Z` `X` `C` `V` `B` `N` `M` `,` | Bottom row pads (`BD`, `SD`, `RIM`, `CLP`, `CH`, `OH`, `CRS`, `FX`) / Bass `C`–`C+` |
| `S` `D` `G` `H` `J` | Top row pads (`LT`, `MT`, `HT`, `PC1`, `PC2`) / Bass `C#`–`A#` |
| `Shift` + Pad / Click | Full-velocity accent hit (or cycle step Roll/Flam on sequencer steps) |
| `Alt` + Pad | Soft ghost hit |

---

## WebMCP (`document.modelContext`) Integration

When opened in a WebMCP-capable browser, WebDrum WD-98 automatically registers 8 structured tools on `document.modelContext` (and also exposes an in-app **WebMCP** inspector modal and `window.webDrumMCP` for local testing):

| Tool | Description | Key Parameters |
| :--- | :--- | :--- |
| `get_state` | Read-only snapshot of BPM, swing, kit, playback state, active pattern, knobs, pad source modes (`synth` / `sample` + filename), and all Drum & Bass steps | *(none)* |
| `set_transport` | Control playback, tempo, and swing | `{ action: "play" \| "stop" \| "toggle", bpm?, swing? }` |
| `set_kit` | Switch active synthesized kit preset | `{ kit: string }` |
| `set_steps` | Write drum or bass steps (auto-expands to 32 steps if step `>= 16`) | `{ track: string, steps: [{ step, active, velocity?, note?, length?, slide?, roll? }] }` |
| `clear_pattern` | Clear one track, one part (`drums` / `bass`), or the whole pattern | `{ track?: string }` |
| `clear_sample` | Revert a drum pad from custom sample back to synth and delete from IndexedDB | `{ track: string }` |
| `set_knobs` | Adjust real-time sound-shaping knobs (`0`–`100`) | `{ target?: "master" \| "drums" \| "bass", cutoff?, resonance?, decay?, drive?, reverb?, delay? }` |
| `load_preset_pattern` | Load a built-in starter groove with its matching BPM, swing, and kit | `{ preset: string }` |

---

## Project Structure

```text
webDrum/
├── index.html    # Hardware faceplate markup, backlit LCD, native <dialog> modals
├── styles.css    # Brushed gunmetal chassis, amber LCD, staggered pads, rotary knobs
├── audio.js      # Native Web Audio synth voices, sample playback, FX sends, kits
├── samples.js    # IndexedDB ArrayBuffer storage & AudioBuffer decoding per pad
├── sequencer.js  # 16-pattern bank, 16/32-step engine, presets, Song Chain, lookahead scheduler
├── webmcp.js     # document.modelContext tool schemas, handlers, and inspector bridge
├── app.js        # UI controller, knob/pad/keyboard bindings, live LCD meter
└── README.md
```
