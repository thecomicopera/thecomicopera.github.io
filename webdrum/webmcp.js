/**
 * webmcp.js — WebMCP (document.modelContext) integration for the WebDrum WD-98 groovebox.
 * Registers structured, descriptive tools so external AI agents can inspect, compose,
 * tweak knobs, clear custom samples, and perform live.
 */

import { DRUM_TRACK_IDS, KIT_NAMES } from './audio.js';
import { PRESET_NAMES, patternCode } from './sequencer.js';

/**
 * Build and register all WebDrum WD-98 WebMCP tools on `document.modelContext`
 * (with fallback detection for `navigator.modelContext`).
 *
 * @param {object} deps
 * @param {import('./audio.js').GrooveAudioEngine} deps.audio
 * @param {import('./samples.js').SampleStore} deps.sampleStore
 * @param {import('./sequencer.js').GrooveSequencer} deps.sequencer
 * @param {() => void} [deps.onUiSync]
 * @param {(event: { tool: string, args: object, ok: boolean, summary: string }) => void} [deps.onActivity]
 */
export async function initWebMCP({ audio, sampleStore, sequencer, onUiSync, onActivity }) {
  const notify = (tool, args, ok, summary) => {
    if (typeof onUiSync === 'function') onUiSync();
    if (typeof onActivity === 'function') onActivity({ tool, args, ok, summary });
  };

  const buildStatePayload = () => {
    const pat = sequencer.activePattern;
    const len = pat.length;
    const drums = {};
    for (const id of DRUM_TRACK_IDS) {
      drums[id] = pat.drums[id].slice(0, len).map((cell, step) => ({
        step,
        active: cell.active,
        velocity: Number(cell.velocity.toFixed(2)),
        roll: cell.roll,
      }));
    }
    const bass = pat.bass.slice(0, len).map((cell, step) => ({
      step,
      active: cell.active,
      note: cell.note,
      velocity: Number(cell.velocity.toFixed(2)),
      length: cell.length,
      slide: cell.slide,
    }));

    return {
      bpm: sequencer.bpm,
      swing: sequencer.swing,
      activeKit: audio.activeKitName,
      availableKits: KIT_NAMES,
      availablePresets: PRESET_NAMES,
      isPlaying: sequencer.isPlaying,
      audioUnlocked: audio.unlocked,
      activePatternIndex: sequencer.activePatternIndex,
      activePatternCode: patternCode(sequencer.activePatternIndex),
      activePatternName: pat.name,
      patternLength: len,
      songMode: sequencer.songMode,
      songChain: sequencer.songChain.map((i) => ({ index: i, code: patternCode(i) })),
      knobs: audio.getKnobs('master'),
      knobsByTarget: {
        master: audio.getKnobs('master'),
        drums: audio.getKnobs('drums'),
        bass: audio.getKnobs('bass'),
      },
      partMute: { ...sequencer.partMute },
      partSolo: { ...sequencer.partSolo },
      padSources: sampleStore.getPadSourceSummary(DRUM_TRACK_IDS),
      steps: { drums, bass },
    };
  };

  const toolDefinitions = [
    {
      name: 'get_state',
      description:
        'Returns the complete live state of the WebDrum WD-98 groovebox: BPM, swing, active kit, playing status, active pattern index (A01–A16), knob values, pad source modes (synth vs custom dropped sample with filename), and full step data for all 13 drum voices and the bass track.',
      inputSchema: {
        type: 'object',
        properties: {},
        additionalProperties: false,
      },
      annotations: {
        readOnlyHint: true,
        idempotentHint: true,
      },
      execute: async () => {
        const state = buildStatePayload();
        notify('get_state', {}, true, `STATE ${state.activePatternCode} ${state.bpm}BPM`);
        return state;
      },
    },

    {
      name: 'set_transport',
      description:
        'Controls sequencer playback (play, stop, or toggle) and optionally updates tempo BPM (40–240) and Swing/Shuffle percentage (50–75).',
      inputSchema: {
        type: 'object',
        properties: {
          action: {
            type: 'string',
            enum: ['play', 'stop', 'toggle'],
            description: 'Transport action to perform.',
          },
          bpm: {
            type: 'number',
            minimum: 40,
            maximum: 240,
            description: 'Optional tempo in beats per minute (40–240).',
          },
          swing: {
            type: 'number',
            minimum: 50,
            maximum: 75,
            description: 'Optional swing/shuffle percentage (50 = straight, 75 = heavy swing).',
          },
        },
        required: ['action'],
        additionalProperties: false,
      },
      execute: async (args = {}) => {
        if (typeof args.bpm === 'number') sequencer.setBpm(args.bpm);
        if (typeof args.swing === 'number') sequencer.setSwing(args.swing);

        if (args.action === 'play') {
          await sequencer.play();
        } else if (args.action === 'stop') {
          sequencer.stop();
        } else if (args.action === 'toggle') {
          await sequencer.togglePlay();
        } else {
          throw new Error(`Invalid action "${args.action}". Use "play", "stop", or "toggle".`);
        }

        const result = {
          isPlaying: sequencer.isPlaying,
          bpm: sequencer.bpm,
          swing: sequencer.swing,
          audioUnlocked: audio.unlocked,
        };
        notify('set_transport', args, true, `${result.isPlaying ? 'PLAY' : 'STOP'} ${result.bpm}BPM`);
        return result;
      },
    },

    {
      name: 'set_kit',
      description: `Switches the active WD-98 synthesized drum & bass kit preset. Available kits: ${KIT_NAMES.join(', ')}.`,
      inputSchema: {
        type: 'object',
        properties: {
          kit: {
            type: 'string',
            enum: KIT_NAMES,
            description: 'Name of the drum kit preset to load.',
          },
        },
        required: ['kit'],
        additionalProperties: false,
      },
      execute: async (args = {}) => {
        const ok = sequencer.setKit(args.kit);
        if (!ok) {
          notify('set_kit', args, false, `KIT ERR`);
          throw new Error(`Unknown kit "${args.kit}". Available kits: ${KIT_NAMES.join(', ')}`);
        }
        const result = { activeKit: audio.activeKitName };
        notify('set_kit', args, true, `KIT ${audio.activeKitName}`);
        return result;
      },
    },

    {
      name: 'set_steps',
      description:
        'Updates sequencer steps for one drum voice (kick, snare, rim, clap, ch, oh, crash, ltom, mtom, htom, perc1, perc2, perc3) or the monophonic bass track. Steps are 0-indexed (0–15 for 16-step, 0–31 for 32-step A/B; writing step >= 16 automatically expands the pattern to 32 steps).',
      inputSchema: {
        type: 'object',
        properties: {
          track: {
            type: 'string',
            enum: [...DRUM_TRACK_IDS, 'bass'],
            description: 'Target drum voice ID or "bass".',
          },
          steps: {
            type: 'array',
            description: 'List of step updates to apply.',
            items: {
              type: 'object',
              properties: {
                step: { type: 'integer', minimum: 0, maximum: 31, description: '0-based step index (0–31).' },
                active: { type: 'boolean', description: 'Whether the step triggers.' },
                velocity: { type: 'number', minimum: 0.1, maximum: 1.0, description: 'Hit velocity (0.1–1.0).' },
                note: { type: 'string', description: 'Bass note pitch with octave (e.g. "C2", "F#1", "Bb1"). Bass track only.' },
                length: { type: 'integer', minimum: 1, maximum: 4, description: 'Bass gate length in 16th steps (1–4). Bass track only.' },
                slide: { type: 'boolean', description: 'Enable monophonic pitch glide on bass step.' },
                roll: {
                  oneOf: [
                    { type: 'boolean' },
                    { type: 'string', enum: ['off', 'flam', '2x', '3x', '4x'] },
                  ],
                  description: 'Drum roll/flam/sub-step trigger (true = 2x, or "flam", "2x", "3x", "4x", "off").',
                },
              },
              required: ['step', 'active'],
            },
          },
        },
        required: ['track', 'steps'],
        additionalProperties: false,
      },
      execute: async (args = {}) => {
        sequencer.setSteps(args.track, args.steps);
        const result = {
          track: args.track,
          updatedCount: Array.isArray(args.steps) ? args.steps.length : 0,
          patternLength: sequencer.activePattern.length,
        };
        notify('set_steps', args, true, `STEPS ${String(args.track).toUpperCase()} (${result.updatedCount})`);
        return result;
      },
    },

    {
      name: 'clear_pattern',
      description:
        'Clears steps in the active pattern. Omit `track` (or pass "all") to clear the entire pattern, pass "drums" or "bass" to clear a part, or pass a specific drum voice ID (e.g. "snare").',
      inputSchema: {
        type: 'object',
        properties: {
          track: {
            type: 'string',
            enum: ['all', 'drums', 'bass', ...DRUM_TRACK_IDS],
            description: 'Optional track or part to clear. Omit to clear the entire active pattern.',
          },
        },
        additionalProperties: false,
      },
      execute: async (args = {}) => {
        const target = args.track || 'all';
        sequencer.clearPattern(target);
        const result = {
          cleared: target,
          activePatternCode: patternCode(sequencer.activePatternIndex),
        };
        notify('clear_pattern', args, true, `CLR ${target.toUpperCase()}`);
        return result;
      },
    },

    {
      name: 'clear_sample',
      description:
        'Reverts a drum pad from a custom dropped local audio sample back to its built-in WD-98 synthesized voice and deletes the sample from IndexedDB.',
      inputSchema: {
        type: 'object',
        properties: {
          track: {
            type: 'string',
            enum: DRUM_TRACK_IDS,
            description: 'Drum pad track ID to revert to synth mode.',
          },
        },
        required: ['track'],
        additionalProperties: false,
      },
      execute: async (args = {}) => {
        const track = String(args.track || '').toLowerCase().trim();
        if (!DRUM_TRACK_IDS.includes(track)) {
          throw new Error(`Unknown drum track "${args.track}". Valid tracks: ${DRUM_TRACK_IDS.join(', ')}`);
        }
        const removed = await sampleStore.clearSample(track);
        const result = { track, mode: 'synth', hadCustomSample: removed };
        notify('clear_sample', args, true, `SYNTH ${track.toUpperCase()}`);
        return result;
      },
    },

    {
      name: 'set_knobs',
      description:
        'Adjusts the WD-98 real-time sound-shaping knobs (0–100): cutoff, resonance, decay, drive (saturation + lo-fi bitcrush), reverb send, and delay send. Defaults to the master bus; optionally specify target ("master", "drums", or "bass").',
      inputSchema: {
        type: 'object',
        properties: {
          target: {
            type: 'string',
            enum: ['master', 'drums', 'bass'],
            description: 'Bus target to shape (defaults to "master").',
          },
          cutoff: { type: 'number', minimum: 0, maximum: 100, description: 'Lowpass filter cutoff (0–100).' },
          resonance: { type: 'number', minimum: 0, maximum: 100, description: 'Filter resonance Q (0–100).' },
          decay: { type: 'number', minimum: 0, maximum: 100, description: 'Voice decay multiplier (0–100, 50 = nominal).' },
          drive: { type: 'number', minimum: 0, maximum: 100, description: 'Analog drive & Lo-Fi bitcrush amount (0–100).' },
          reverb: { type: 'number', minimum: 0, maximum: 100, description: 'Stereo synthetic reverb send level (0–100).' },
          delay: { type: 'number', minimum: 0, maximum: 100, description: 'Tempo-synced dub delay send level (0–100).' },
        },
        additionalProperties: false,
      },
      execute: async (args = {}) => {
        const target = args.target || 'master';
        const updated = audio.setKnobs(target, args);
        sequencer._scheduleSave();
        const result = { target, knobs: updated };
        notify('set_knobs', args, true, `KNOBS ${target.toUpperCase()}`);
        return result;
      },
    },

    {
      name: 'load_preset_pattern',
      description: `Loads a built-in late-90s starter groove into the active pattern slot and sets its matching BPM, swing, and drum kit. Available presets: ${PRESET_NAMES.join(', ')}.`,
      inputSchema: {
        type: 'object',
        properties: {
          preset: {
            type: 'string',
            enum: PRESET_NAMES,
            description: 'Name of the starter groove preset to load.',
          },
        },
        required: ['preset'],
        additionalProperties: false,
      },
      execute: async (args = {}) => {
        const res = sequencer.loadPresetPattern(args.preset);
        if (!res.ok) {
          notify('load_preset_pattern', args, false, `PRESET ERR`);
          throw new Error(`Unknown preset "${args.preset}". Available presets: ${res.available.join(', ')}`);
        }
        notify('load_preset_pattern', args, true, `LOAD ${res.preset}`);
        return res;
      },
    },
  ];

  // Register on native WebMCP `document.modelContext` (or legacy draft `navigator.modelContext`)
  const modelContext =
    (typeof document !== 'undefined' && document.modelContext) ||
    (typeof navigator !== 'undefined' && navigator.modelContext) ||
    null;

  let status = 'standby'; // 'native' | 'standby' | 'error'
  let registeredNames = [];

  if (modelContext && typeof modelContext.registerTool === 'function') {
    try {
      for (const tool of toolDefinitions) {
        await modelContext.registerTool({
          name: tool.name,
          description: tool.description,
          inputSchema: tool.inputSchema,
          annotations: tool.annotations,
          execute: async (args) => {
            const output = await tool.execute(args || {});
            return typeof output === 'string' ? output : JSON.stringify(output);
          },
        });
        registeredNames.push(tool.name);
      }
      status = 'native';
    } catch (err) {
      console.warn('[WD-98] WebMCP registration warning:', err);
      status = 'error';
    }
  } else if (modelContext && typeof modelContext.provideContext === 'function') {
    try {
      await modelContext.provideContext({
        tools: toolDefinitions.map((tool) => ({
          name: tool.name,
          description: tool.description,
          inputSchema: tool.inputSchema,
          annotations: tool.annotations,
          execute: async (args) => {
            const output = await tool.execute(args || {});
            return typeof output === 'string' ? output : JSON.stringify(output);
          },
        })),
      });
      registeredNames = toolDefinitions.map((t) => t.name);
      status = 'native';
    } catch (err) {
      console.warn('[WD-98] WebMCP provideContext warning:', err);
      status = 'error';
    }
  }

  // Expose local mirror for the built-in WebMCP Inspector dialog & testing
  const toolMap = new Map(toolDefinitions.map((t) => [t.name, t]));
  const bridge = {
    status,
    nativeApiDetected: Boolean(modelContext),
    registeredNames,
    listTools: () =>
      toolDefinitions.map(({ name, description, inputSchema, annotations }) => ({
        name,
        description,
        inputSchema,
        annotations: annotations || {},
      })),
    invoke: async (name, args = {}) => {
      const tool = toolMap.get(name);
      if (!tool) throw new Error(`Unknown WebMCP tool "${name}"`);
      return tool.execute(args);
    },
  };

  window.webDrumMCP = bridge;
  return bridge;
}
