export const ARENAS = {
  royal_lists: {
    id: 'royal_lists',
    name: 'The Royal Lists',
    subtitle: 'Medieval Pavilion Arena',
    themeId: 'medieval',
    modifierSummary: 'Classic earth lists — pure timing, aiming, and guard reads.',
    physics: {
      friction: 1.0,
      gravity: 1.0,
      windStrength: 0.0,
      updraft: 0.0,
      speedCapScale: 1.0,
      knockbackMult: 1.0,
    },
    hazard: {
      type: 'none',
    },
  },
  alpine_storm: {
    id: 'alpine_storm',
    name: 'Highland Storm Pass',
    subtitle: 'Alpine Stone Viaduct',
    themeId: 'alpine',
    modifierSummary: 'Gusting crosswinds push lance elevation mid-charge (Phase 2).',
    physics: {
      friction: 0.96,
      gravity: 1.0,
      windStrength: 0.14,
      updraft: 0.0,
      speedCapScale: 1.0,
      knockbackMult: 1.05,
    },
    hazard: {
      type: 'wind_gust',
      interval: 2.0,
      telegraphSec: 0.6,
    },
  },
  antarctica_ice: {
    id: 'antarctica_ice',
    name: 'Ross Ice Shelf',
    subtitle: 'Antarctica Glacial Lists',
    themeId: 'antarctica',
    modifierSummary: 'Low-friction ice traction, momentum slide & boosted knockback (Phase 2).',
    physics: {
      friction: 0.42,
      gravity: 1.0,
      windStrength: 0.08,
      updraft: 0.0,
      speedCapScale: 1.12,
      knockbackMult: 1.25,
    },
    hazard: {
      type: 'blizzard',
      interval: 2.6,
      telegraphSec: 0.7,
    },
  },
  erebus_caldera: {
    id: 'erebus_caldera',
    name: 'Erebus Caldera',
    subtitle: 'Volcanic Obsidian Rift',
    themeId: 'volcano',
    modifierSummary: 'Thermal updrafts lift aim upward; high speed ignites lances (Phase 2).',
    physics: {
      friction: 0.92,
      gravity: 1.0,
      windStrength: 0.0,
      updraft: -0.14,
      speedCapScale: 1.08,
      knockbackMult: 1.18,
    },
    hazard: {
      type: 'lava_vent',
      interval: 2.3,
      telegraphSec: 0.65,
    },
  },
  enceladus_moon: {
    id: 'enceladus_moon',
    name: 'Enceladus Cryo-Lists',
    subtitle: "Saturn's Icy Moon",
    themeId: 'enceladus',
    modifierSummary: 'Low-gravity bounding leaps, Saturn rings & orbital unhorsing (Phase 3).',
    physics: {
      friction: 0.72,
      gravity: 0.22,
      windStrength: 0.0,
      updraft: 0.0,
      speedCapScale: 1.18,
      knockbackMult: 1.35,
    },
    hazard: {
      type: 'cryo_plume',
      interval: 2.2,
      telegraphSec: 0.65,
    },
  },
};

export function getArenaById(arenaId) {
  return ARENAS[arenaId] || ARENAS.royal_lists;
}
