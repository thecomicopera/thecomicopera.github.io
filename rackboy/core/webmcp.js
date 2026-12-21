/**
 * @fileoverview Unified WebMCP Router (`document.modelContext`).
 *
 * Registers host-level rack/transport/mixer tools on `document.modelContext`
 * (with graceful fallback to `navigator.modelContext` for older builds, plus a
 * local registry mirror on `window.rackWebMCP` for inspection and testing).
 *
 * Dynamically registers and unregisters namespaced instrument tools
 * (`${instanceId}.${toolName}`) whenever instruments are added or removed.
 */

/**
 * Zero-dependency `document.modelContext` shim installed automatically when a
 * browser does not natively expose WebMCP. Implements the exact `registerTool`,
 * `unregisterTool`, `getTools`, and `executeTool` contract expected by CDP
 * stdio bridges (such as `synthWeb/bridge/index.js`) and WebMCP agents.
 */
function ensureModelContext() {
  if (typeof document !== 'undefined' && document.modelContext && typeof document.modelContext.registerTool === 'function') {
    return {
      api: document.modelContext,
      source: document.modelContext.__isRackWebMCPShim ? 'document.modelContext (shim)' : 'document.modelContext',
    };
  }
  if (typeof navigator !== 'undefined' && navigator.modelContext && typeof navigator.modelContext.registerTool === 'function') {
    return { api: navigator.modelContext, source: 'navigator.modelContext' };
  }

  if (typeof document !== 'undefined') {
    const toolsMap = new Map();
    const shim = {
      __isRackWebMCPShim: true,
      async registerTool(descriptor, options) {
        if (!descriptor || !descriptor.name || typeof descriptor.execute !== 'function') {
          throw new Error('registerTool requires { name, execute }.');
        }
        toolsMap.set(descriptor.name, descriptor);
        if (options && options.signal) {
          if (options.signal.aborted) {
            toolsMap.delete(descriptor.name);
          } else {
            options.signal.addEventListener('abort', () => toolsMap.delete(descriptor.name), { once: true });
          }
        }
      },
      unregisterTool(name) {
        return toolsMap.delete(name);
      },
      getTools() {
        return Array.from(toolsMap.values()).map(({ name, description, inputSchema, annotations }) => ({
          name,
          description: description || '',
          inputSchema: inputSchema || { type: 'object', properties: {} },
          annotations: annotations || {},
        }));
      },
      async executeTool(name, args = {}) {
        const entry = toolsMap.get(name);
        if (!entry) throw new Error(`Tool "${name}" is not registered on document.modelContext.`);
        return entry.execute(args || {});
      },
    };
    try {
      Object.defineProperty(document, 'modelContext', {
        value: shim,
        configurable: true,
        writable: true,
      });
    } catch {
      document.modelContext = shim;
    }
    return { api: shim, source: 'document.modelContext (shim)' };
  }

  return { api: null, source: 'local-registry' };
}

function formatMCPResult(payload) {
  if (payload && typeof payload === 'object' && Array.isArray(payload.content)) {
    return payload;
  }
  return {
    content: [
      {
        type: 'text',
        text: typeof payload === 'string' ? payload : JSON.stringify(payload, null, 2),
      },
    ],
  };
}

export class WebMCPRouter {
  /**
   * @param {{ engine: import('./engine.js').AudioEngine, clock: import('./clock.js').MasterClock, rack: import('./rack.js').RackManager, router?: import('./router.js').ControlRouter, pianoRoll?: import('./pianoroll.js').PianoRoll, midi?: import('./midi.js').MidiManager, arranger?: import('./arranger.js').SceneArranger }} deps
   */
  constructor({ engine, clock, rack, router = null, pianoRoll = null, midi = null, arranger = null }) {
    this.engine = engine;
    this.clock = clock;
    this.rack = rack;
    this.router = router;
    this.pianoRoll = pianoRoll;
    this.midi = midi;
    this.arranger = arranger;

    const detected = ensureModelContext();
    this._nativeApi = detected.api;
    this.mode = detected.source;

    /** @type {Map<string, { name: string, owner: string, description: string, inputSchema: Object, annotations?: Object, execute: (args: any) => Promise<any>, controller: AbortController }>} */
    this._registry = new Map();
    /** @type {Set<() => void>} */
    this._listeners = new Set();

    this._exposeDebugHandle();
  }

  onChange(fn) {
    this._listeners.add(fn);
    return () => this._listeners.delete(fn);
  }

  _emitChange() {
    for (const fn of this._listeners) {
      try {
        fn();
      } catch (err) {
        console.error('[WebMCP] Listener error:', err);
      }
    }
  }

  _exposeDebugHandle() {
    window.rackWebMCP = {
      mode: this.mode,
      listTools: () => this.listTools(),
      invoke: (name, args = {}) => this.invokeTool(name, args),
    };
    // Compatibility hook for CDP bridges (e.g. synthWeb/bridge/index.js) unlocking Web Audio
    window.rackAudioEngine = this.engine;
    Object.defineProperty(window, 'audioContext', {
      configurable: true,
      get: () => this.engine.init(),
    });
  }

  /**
   * Register the 5 core host-level tools.
   */
  registerHostTools() {
    this._registerOne('host', {
      name: 'host_get_session',
      description:
        'Returns current transport state (BPM, swing, playing), master mixer/FX levels, and all loaded rack instruments with their IDs, mixer strips, and summarized states.',
      inputSchema: {
        type: 'object',
        properties: {},
      },
      annotations: { readOnlyHint: true },
      handler: () => {
        const transport = this.clock.getState();
        const master = this.engine.getMasterState();
        const instruments = this.rack.list().map((unit) => ({
          id: unit.id,
          type: unit.type,
          name: unit.name,
          collapsed: unit.collapsed,
          mixer: { ...unit.mixer },
          tools: unit.instance.getWebMCPTools().map((t) => `${unit.id}.${t.name}`),
          stateSummary: this._summarizeState(unit),
        }));
        return {
          transport,
          master,
          availableInstrumentTypes: this.rack.getAvailableTypes().map((t) => t.type),
          instruments,
        };
      },
    });

    this._registerOne('host', {
      name: 'host_set_transport',
      description:
        'Control the master rack transport playback (play, stop, toggle) and/or adjust master BPM (40-240), Swing (50-75%), and Time Signature (e.g. "4/4", "3/4", "5/4", "6/8", "7/8", "12/8").',
      inputSchema: {
        type: 'object',
        properties: {
          action: {
            type: 'string',
            enum: ['play', 'stop', 'toggle'],
            description: 'Transport playback command.',
          },
          bpm: {
            type: 'number',
            minimum: 40,
            maximum: 240,
            description: 'Master tempo in BPM (40-240).',
          },
          swing: {
            type: 'number',
            minimum: 50,
            maximum: 75,
            description: 'Master 16th-note shuffle/swing percentage (50-75).',
          },
          timeSignature: {
            type: 'string',
            enum: ['4/4', '3/4', '5/4', '6/8', '7/8', '12/8'],
            description: 'Master bar meter (e.g. "4/4", "3/4", "6/8", "7/8").',
          },
        },
      },
      annotations: { readOnlyHint: false },
      handler: async ({ action, bpm, swing, timeSignature } = {}) => {
        if (bpm !== undefined) this.clock.setBpm(bpm);
        if (swing !== undefined) this.clock.setSwing(swing);
        if (timeSignature !== undefined) this.clock.setTimeSignature(timeSignature);

        if (action === 'play') {
          await this.clock.play();
        } else if (action === 'stop') {
          this.clock.stop();
        } else if (action === 'toggle') {
          await this.clock.toggle();
        }

        this.rack.scheduleSave();
        return {
          ok: true,
          transport: this.clock.getState(),
        };
      },
    });

    this._registerOne('host', {
      name: 'host_add_instrument',
      description:
        'Adds a new hardware instrument module to the rack and automatically registers its namespaced WebMCP tools.',
      inputSchema: {
        type: 'object',
        properties: {
          type: {
            type: 'string',
            enum: ['wd98', 'aurora-x', 'mono-synth'],
            description: 'Instrument module type to mount in the rack.',
          },
          name: {
            type: 'string',
            description: 'Optional custom display label for the unit header.',
          },
        },
        required: ['type'],
      },
      annotations: { readOnlyHint: false },
      handler: ({ type, name } = {}) => {
        const unit = this.rack.add(type, { name });
        const registeredTools = this.listTools()
          .filter((t) => t.owner === unit.id)
          .map((t) => t.name);
        return {
          ok: true,
          id: unit.id,
          type: unit.type,
          name: unit.name,
          registeredTools,
        };
      },
    });

    this._registerOne('host', {
      name: 'host_remove_instrument',
      description: 'Removes an instrument module from the rack by its instance ID and unregisters its tools.',
      inputSchema: {
        type: 'object',
        properties: {
          id: {
            type: 'string',
            description: 'Instance ID of the racked instrument to remove (e.g. "wd98_1").',
          },
        },
        required: ['id'],
      },
      annotations: { readOnlyHint: false },
      handler: ({ id } = {}) => {
        const removed = this.rack.remove(id, { deleteSamples: true });
        if (!removed) {
          throw new Error(`Instrument "${id}" not found in rack.`);
        }
        return { ok: true, removedId: id };
      },
    });

    this._registerOne('host', {
      name: 'host_set_mixer',
      description:
        'Adjusts an instrument channel strip (volume, mute, solo, reverbSend, delaySend) or master FX levels when id is "master".',
      inputSchema: {
        type: 'object',
        properties: {
          id: {
            type: 'string',
            description: 'Instrument instance ID (e.g. "wd98_1") or "master" for master bus controls.',
          },
          volume: { type: 'number', minimum: 0, maximum: 1.25, description: 'Channel or master volume (0 to 1.25).' },
          mute: { type: 'boolean', description: 'Mute toggle for instrument channel.' },
          solo: { type: 'boolean', description: 'Solo toggle for instrument channel.' },
          reverbSend: { type: 'number', minimum: 0, maximum: 1, description: 'Reverb send amount (0 to 1) or master reverbReturn.' },
          delaySend: { type: 'number', minimum: 0, maximum: 1, description: 'Delay send amount (0 to 1) or master delayReturn.' },
        },
        required: ['id'],
      },
      annotations: { readOnlyHint: false },
      handler: ({ id, volume, mute, solo, reverbSend, delaySend } = {}) => {
        if (id === 'master') {
          const masterPatch = {};
          if (volume !== undefined) masterPatch.masterVolume = volume;
          if (reverbSend !== undefined) masterPatch.reverbReturn = reverbSend;
          if (delaySend !== undefined) masterPatch.delayReturn = delaySend;
          const updated = this.engine.setMasterState(masterPatch);
          this.rack.emitMasterUiSync();
          this.rack.scheduleSave();
          return { ok: true, id: 'master', master: updated };
        }

        const updated = this.rack.setMixer(id, { volume, mute, solo, reverbSend, delaySend });
        if (!updated) {
          throw new Error(`Instrument "${id}" not found in rack.`);
        }
        return { ok: true, id, mixer: updated };
      },
    });

    // === Control Router & MIDI-Ready Tools ===
    if (this.router) {
      this._registerOne('host', {
        name: 'router_get_routes',
        description:
          'Lists all racked instruments with their MIDI channel assignments (omni or 1-16), note/CC capabilities, and drum note maps (e.g. WD98 pad MIDI notes 36-48).',
        inputSchema: { type: 'object', properties: {} },
        annotations: { readOnlyHint: true },
        handler: () => ({ targets: this.router.listTargets() }),
      });

      this._registerOne('host', {
        name: 'router_set_channel',
        description: 'Assigns a MIDI input channel ("omni" or 1-16) and note/CC receive flags for a racked instrument.',
        inputSchema: {
          type: 'object',
          properties: {
            targetId: { type: 'string', description: 'Instrument instance ID (e.g. "aurora_1", "wd98_1").' },
            channel: {
              oneOf: [
                { type: 'string', enum: ['omni'] },
                { type: 'integer', minimum: 1, maximum: 16 },
              ],
              description: 'MIDI channel (1-16) or "omni".',
            },
            receiveNotes: { type: 'boolean' },
            receiveCC: { type: 'boolean' },
          },
          required: ['targetId'],
        },
        handler: ({ targetId, channel, receiveNotes, receiveCC }) =>
          this.router.setRoute(targetId, { channel, receiveNotes, receiveCC }),
      });

      this._registerOne('host', {
        name: 'router_send_note',
        description: 'Sends a live routed MIDI note (with optional duration in seconds) to any racked instrument.',
        inputSchema: {
          type: 'object',
          properties: {
            targetId: { type: 'string', description: 'Target instrument instance ID.' },
            note: { type: 'integer', minimum: 0, maximum: 127, description: 'MIDI note number (60 = C4).' },
            velocity: { type: 'number', minimum: 0.05, maximum: 1.0, default: 0.85 },
            duration: { type: 'number', minimum: 0.02, maximum: 10, default: 0.35, description: 'Gate duration in seconds.' },
          },
          required: ['targetId', 'note'],
        },
        handler: async ({ targetId, note, velocity = 0.85, duration = 0.35 }) => {
          const ctx = await this.engine.unlock();
          const now = ctx.currentTime + 0.01;
          const ok = this.router.noteOn(targetId, note, velocity, now, 'webmcp');
          if (!ok) throw new Error(`Target "${targetId}" did not accept noteOn.`);
          this.router.noteOff(targetId, note, now + Math.max(0.02, duration), 'webmcp');
          return { ok: true, targetId, note, velocity, duration };
        },
      });

      this._registerOne('host', {
        name: 'router_send_cc',
        description:
          'Sends a MIDI Control Change (CC 0-127, value 0..1 or 0..127) to a racked instrument (e.g. CC 74 Cutoff, CC 71 Resonance, CC 1 Mod/Drive, CC 7 Volume, CC 91 Reverb Send, CC 94 Delay Send).',
        inputSchema: {
          type: 'object',
          properties: {
            targetId: { type: 'string', description: 'Target instrument instance ID.' },
            cc: { type: 'integer', minimum: 0, maximum: 127 },
            value: { type: 'number', minimum: 0, maximum: 127 },
          },
          required: ['targetId', 'cc', 'value'],
        },
        handler: ({ targetId, cc, value }) => {
          const ok = this.router.controlChange(targetId, cc, value);
          if (!ok) throw new Error(`Target "${targetId}" did not accept CC ${cc}.`);
          return { ok: true, targetId, cc, value };
        },
      });
    }

    // === Multi-Track Piano Roll Tools ===
    if (this.pianoRoll) {
      this._registerOne('host', {
        name: 'pianoroll_get_state',
        description: 'Returns the active Piano Roll target, grid snap, and all polyphonic clip tracks and notes.',
        inputSchema: { type: 'object', properties: {} },
        annotations: { readOnlyHint: true },
        handler: () => this.pianoRoll.getState(),
      });

      this._registerOne('host', {
        name: 'pianoroll_set_notes',
        description:
          'Composes or updates polyphonic notes/chords/drums in the Piano Roll for a target instrument. Beats are 0-based quarter notes (1 bar = 4 beats).',
        inputSchema: {
          type: 'object',
          properties: {
            targetId: { type: 'string', description: 'Target instrument instance ID (e.g. "aurora_1", "wd98_1").' },
            mode: { type: 'string', enum: ['replace', 'merge'], default: 'replace' },
            loopBars: { type: 'integer', enum: [1, 2, 4], description: 'Optional loop length in bars (4, 8, or 16 beats).' },
            notes: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  note: { type: 'integer', minimum: 0, maximum: 127, description: 'MIDI note (60 = C4; for WD98 drums use 36-48).' },
                  startBeat: { type: 'number', minimum: 0, maximum: 16, description: 'Start position in quarter-note beats.' },
                  duration: { type: 'number', minimum: 0.0625, maximum: 16, description: 'Note duration in quarter-note beats.' },
                  velocity: { type: 'number', minimum: 0.1, maximum: 1.0, default: 0.85 },
                },
                required: ['note', 'startBeat', 'duration'],
              },
            },
          },
          required: ['targetId', 'notes'],
        },
        handler: ({ targetId, notes, mode = 'replace', loopBars }) =>
          this.pianoRoll.setNotes(targetId, notes, { mode, loopBars }),
      });

      this._registerOne('host', {
        name: 'pianoroll_set_track',
        description: 'Mutes/unmutes a Piano Roll clip track or changes its loop length in bars (1, 2, or 4).',
        inputSchema: {
          type: 'object',
          properties: {
            targetId: { type: 'string' },
            muted: { type: 'boolean' },
            loopBars: { type: 'integer', enum: [1, 2, 4] },
          },
          required: ['targetId'],
        },
        handler: ({ targetId, muted, loopBars }) => this.pianoRoll.setTrackOptions(targetId, { muted, loopBars }),
      });

      this._registerOne('host', {
        name: 'pianoroll_clear_track',
        description: 'Clears all notes from a single Piano Roll track (or all tracks if targetId is omitted).',
        inputSchema: {
          type: 'object',
          properties: {
            targetId: { type: 'string', description: 'Optional instrument ID; omit to clear all Piano Roll tracks.' },
          },
        },
        handler: ({ targetId } = {}) => {
          this.pianoRoll.clearTrack(targetId);
          return { ok: true, clearedTarget: targetId || 'all' };
        },
      });

      this._registerOne('host', {
        name: 'pianoroll_set_record',
        description: 'Arms or disarms live MIDI/keyboard recording into the Piano Roll and toggles input quantization.',
        inputSchema: {
          type: 'object',
          properties: {
            armed: { type: 'boolean', description: 'Arm/disarm live recording during playback.' },
            quantize: { type: 'boolean', description: 'Auto-quantize recorded note starts to current grid snap.' },
          },
        },
        handler: ({ armed, quantize } = {}) => this.pianoRoll.setRecordOptions({ armed, quantize }),
      });
    }

    if (this.midi) {
      this._registerOne('host', {
        name: 'midi_get_status',
        description: 'Returns Web MIDI API support, connected hardware MIDI input devices, and active port filter.',
        inputSchema: { type: 'object', properties: {} },
        annotations: { readOnlyHint: true },
        handler: () => this.midi.getStatus(),
      });
    }

    // === AR-01 Scene Arranger & Song Mode Tools ===
    if (this.arranger) {
      this._registerOne('host', {
        name: 'arranger_get_state',
        description:
          'Returns Scene Arranger mode ("loop" or "song"), active & queued scene IDs, bar progress, and all scenes with their bar counts and track note summaries.',
        inputSchema: { type: 'object', properties: {} },
        annotations: { readOnlyHint: true },
        handler: () => this.arranger.getSummaryState(),
      });

      this._registerOne('host', {
        name: 'arranger_set_mode',
        description: 'Switches AR-01 Scene Arranger between "loop" (single scene loop) and "song" (sequential arrangement playback).',
        inputSchema: {
          type: 'object',
          properties: {
            mode: { type: 'string', enum: ['loop', 'song'] },
          },
          required: ['mode'],
        },
        handler: ({ mode }) => this.arranger.setMode(mode),
      });

      this._registerOne('host', {
        name: 'arranger_launch_scene',
        description: 'Launches a scene by ID (queued cleanly for the next bar boundary when playing, or immediate when stopped or immediate=true).',
        inputSchema: {
          type: 'object',
          properties: {
            sceneId: { type: 'string', description: 'Scene ID (e.g. "scene_1").' },
            immediate: { type: 'boolean', default: false },
          },
          required: ['sceneId'],
        },
        handler: ({ sceneId, immediate = false }) => this.arranger.launchScene(sceneId, { immediate }),
      });

      this._registerOne('host', {
        name: 'arranger_capture_scene',
        description:
          'Captures the current live rack (Piano Roll clips, instrument states, and mutes) into a new scene, or updates an existing scene when sceneId is provided.',
        inputSchema: {
          type: 'object',
          properties: {
            sceneId: { type: 'string', description: 'Optional existing scene ID to overwrite.' },
            name: { type: 'string', description: 'Scene label (e.g. "DROP", "BRIDGE").' },
            bars: { type: 'integer', enum: [1, 2, 4, 8], default: 2 },
            color: { type: 'string', description: 'Optional hex accent color.' },
          },
        },
        handler: (args) => this.arranger.captureScene(args),
      });

      this._registerOne('host', {
        name: 'arranger_update_scene',
        description: 'Updates a scene name, bar duration (1/2/4/8), or LED color without changing its captured musical snapshot.',
        inputSchema: {
          type: 'object',
          properties: {
            sceneId: { type: 'string' },
            name: { type: 'string' },
            bars: { type: 'integer', enum: [1, 2, 4, 8] },
            color: { type: 'string' },
          },
          required: ['sceneId'],
        },
        handler: ({ sceneId, name, bars, color }) => this.arranger.updateScene(sceneId, { name, bars, color }),
      });

      this._registerOne('host', {
        name: 'arranger_duplicate_scene',
        description: 'Duplicates an existing scene and inserts the copy right after it in the arrangement.',
        inputSchema: {
          type: 'object',
          properties: {
            sceneId: { type: 'string' },
            name: { type: 'string' },
          },
          required: ['sceneId'],
        },
        handler: ({ sceneId, name }) => this.arranger.duplicateScene(sceneId, name),
      });

      this._registerOne('host', {
        name: 'arranger_delete_scene',
        description: 'Deletes a scene from the arrangement by ID (at least one scene must remain).',
        inputSchema: {
          type: 'object',
          properties: {
            sceneId: { type: 'string' },
          },
          required: ['sceneId'],
        },
        handler: ({ sceneId }) => this.arranger.deleteScene(sceneId),
      });

      this._registerOne('host', {
        name: 'arranger_reorder_scenes',
        description: 'Reorders the Song Mode arrangement sequence using an ordered list of scene IDs.',
        inputSchema: {
          type: 'object',
          properties: {
            order: {
              type: 'array',
              items: { type: 'string' },
              description: 'Ordered list of scene IDs (e.g. ["scene_1", "scene_2", "scene_4", "scene_3"]).',
            },
          },
          required: ['order'],
        },
        handler: ({ order }) => this.arranger.reorderScenes(order),
      });
    }
  }

  /**
   * Register all WebMCP tools returned by an instrument under `${instanceId}.${tool.name}`.
   * @param {string} instanceId
   * @param {import('./instrument-contract.js').WebMCPToolDescriptor[]} tools
   */
  registerInstrumentTools(instanceId, tools) {
    this.unregisterInstrumentTools(instanceId);
    for (const tool of tools || []) {
      const namespaced = `${instanceId}.${tool.name}`;
      this._registerOne(instanceId, {
        ...tool,
        name: namespaced,
        description: `[${instanceId}] ${tool.description}`,
      });
    }
    this._emitChange();
  }

  /**
   * Unregister all tools owned by a given instrument instance.
   * @param {string} instanceId
   */
  unregisterInstrumentTools(instanceId) {
    let removedAny = false;
    for (const [name, entry] of this._registry.entries()) {
      if (entry.owner === instanceId) {
        try {
          entry.controller.abort();
        } catch {
          // Ignore abort errors
        }
        if (this._nativeApi && typeof this._nativeApi.unregisterTool === 'function') {
          try {
            this._nativeApi.unregisterTool(name);
          } catch {
            // AbortSignal may already have unregistered it
          }
        }
        this._registry.delete(name);
        removedAny = true;
      }
    }
    if (removedAny) this._emitChange();
  }

  _registerOne(owner, descriptor) {
    const { name, description, inputSchema, annotations, handler } = descriptor;
    const controller = new AbortController();

    const execute = async (args = {}) => {
      try {
        const result = await handler(args || {});
        if (owner !== 'host' && !annotations?.readOnlyHint) {
          this.rack.scheduleSave();
        }
        return formatMCPResult(result);
      } catch (err) {
        return {
          isError: true,
          content: [
            {
              type: 'text',
              text: `Error in tool "${name}": ${err?.message || String(err)}`,
            },
          ],
        };
      }
    };

    const entry = {
      name,
      owner,
      description,
      inputSchema: inputSchema || { type: 'object', properties: {} },
      annotations: annotations || { readOnlyHint: false },
      execute,
      controller,
    };

    this._registry.set(name, entry);

    if (this._nativeApi) {
      try {
        const maybePromise = this._nativeApi.registerTool(
          {
            name,
            description,
            inputSchema: entry.inputSchema,
            annotations: entry.annotations,
            execute,
          },
          { signal: controller.signal }
        );
        if (maybePromise && typeof maybePromise.catch === 'function') {
          maybePromise.catch((err) => {
            console.warn(`[WebMCP] registerTool("${name}") rejected:`, err);
          });
        }
      } catch (err) {
        console.warn(`[WebMCP] Native registerTool("${name}") failed:`, err);
      }
    }

    this._emitChange();
  }

  /**
   * Invoke a registered tool programmatically (useful for testing & built-in inspector).
   */
  async invokeTool(name, args = {}) {
    const entry = this._registry.get(name);
    if (!entry) {
      throw new Error(`Unknown WebMCP tool: "${name}"`);
    }
    return entry.execute(args);
  }

  /**
   * Returns metadata for all currently registered tools.
   */
  listTools() {
    return Array.from(this._registry.values()).map(({ name, owner, description, inputSchema, annotations }) => ({
      name,
      owner,
      description,
      inputSchema,
      annotations,
    }));
  }

  _summarizeState(unit) {
    const state = unit.instance.getState();
    if (unit.type === 'wd98') {
      const activeTracks = {};
      for (const [trackId, steps] of Object.entries(state.patterns || {})) {
        const activeIndices = [];
        steps.forEach((s, idx) => {
          if (s && s.active) activeIndices.push(idx);
        });
        if (activeIndices.length > 0) activeTracks[trackId] = activeIndices;
      }
      return {
        kit: state.kit,
        patternLength: state.patternLength,
        knobs: state.knobs,
        customSamples: state.customSampleNames || {},
        activeStepsByTrack: activeTracks,
      };
    }
    if (unit.type === 'aurora-x') {
      const activeSteps = (state.steps || [])
        .map((s, idx) => (s.active ? { step: idx, note: s.note } : null))
        .filter(Boolean);
      return {
        currentPresetIndex: state.currentPresetIndex,
        voiceMode: state.params?.voiceMode,
        osc1: state.params?.osc1?.type,
        osc2: state.params?.osc2?.type,
        crossfade: state.params?.crossfade,
        filter: state.params?.filter,
        sequencerEnabled: state.sequencerEnabled,
        activeSteps,
      };
    }
    if (unit.type === 'mono-synth') {
      const activeSteps = (state.steps || [])
        .map((s, idx) => (s.active ? { step: idx, note: s.note, accent: !!s.accent } : null))
        .filter(Boolean);
      return {
        waveform: state.waveform,
        octave: state.octave,
        cutoff: state.cutoff,
        resonance: state.resonance,
        decay: state.decay,
        activeSteps,
      };
    }
    return state;
  }
}
