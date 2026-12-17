import { getTournamentById } from './data/tournaments.js';

const STORAGE_KEY = 'royal_tilt_career_v1';

export const DEFAULT_SAVE_V2 = {
  schemaVersion: 2,
  knightName: 'Sir Rowan',
  crest: 'lion',
  palette: 'azure',
  florins: 0,
  renown: 0,
  unlockedTournament: 1,
  completedTournaments: [],
  activeRun: null, // { tournamentId, roundIndex, boons: [], roundResults: [] }
  owned: {
    lance: ['ash'],
    armor: ['mail'],
    shield: ['heater'],
    steed: ['bay'],
    spurs: ['iron_spurs'],
  },
  equipped: {
    lance: 'ash',
    armor: 'mail',
    shield: 'heater',
    steed: 'bay',
    spurs: 'iron_spurs',
  },
  upgrades: {},
  stats: {
    bouts: 0,
    wins: 0,
    brokenLances: 0,
    unhorsings: 0,
    tournamentsWon: 0,
  },
  muted: false,
};

export function createDefaultSave() {
  return structuredClone(DEFAULT_SAVE_V2);
}

export function migrateSave(rawParsed) {
  if (!rawParsed || typeof rawParsed !== 'object') {
    return createDefaultSave();
  }

  const base = createDefaultSave();
  const isV1 = !rawParsed.schemaVersion || rawParsed.schemaVersion < 2;

  const migrated = {
    ...base,
    ...rawParsed,
    schemaVersion: 2,
    owned: {
      ...base.owned,
      ...(rawParsed.owned || {}),
    },
    equipped: {
      ...base.equipped,
      ...(rawParsed.equipped || {}),
    },
    upgrades: { ...(rawParsed.upgrades || {}) },
    stats: {
      ...base.stats,
      ...(rawParsed.stats || {}),
    },
  };

  if (isV1) {
    const oldBeaten = Array.isArray(rawParsed.beatenTiers) ? rawParsed.beatenTiers : [];
    const wonClassic = oldBeaten.includes(5);
    migrated.unlockedTournament = wonClassic ? 2 : 1;
    migrated.completedTournaments = wonClassic ? [1] : [];
    migrated.activeRun = null;
    if (wonClassic && !migrated.stats.tournamentsWon) {
      migrated.stats.tournamentsWon = 1;
    }
    delete migrated.unlockedTier;
    delete migrated.beatenTiers;
  }

  if (!Array.isArray(migrated.completedTournaments)) {
    migrated.completedTournaments = [];
  }

  // Sanitize numeric and string fields against corrupted or tampered localStorage
  const toNonNegInt = (v, fallback = 0) => {
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 ? Math.floor(n) : fallback;
  };

  migrated.knightName =
    typeof migrated.knightName === 'string' && migrated.knightName.trim()
      ? migrated.knightName.trim().slice(0, 24)
      : base.knightName;
  migrated.florins = toNonNegInt(migrated.florins, 0);
  migrated.renown = toNonNegInt(migrated.renown, 0);
  migrated.unlockedTournament = Math.max(1, toNonNegInt(migrated.unlockedTournament, 1));
  migrated.muted = Boolean(migrated.muted);

  for (const key of Object.keys(base.stats)) {
    migrated.stats[key] = toNonNegInt(migrated.stats[key], 0);
  }
  for (const cat of Object.keys(base.owned)) {
    if (!Array.isArray(migrated.owned[cat]) || migrated.owned[cat].length === 0) {
      migrated.owned[cat] = [...base.owned[cat]];
    }
  }

  // Validate activeRun so stale/corrupted runs can never crash renderLobby()
  if (migrated.activeRun && typeof migrated.activeRun === 'object') {
    const tourney = getTournamentById(migrated.activeRun.tournamentId);
    const idx = toNonNegInt(migrated.activeRun.roundIndex, -1);
    const valid =
      tourney &&
      tourney.id === migrated.activeRun.tournamentId &&
      tourney.playable &&
      idx >= 0 &&
      idx < tourney.opponents.length;
    if (valid) {
      migrated.activeRun = {
        tournamentId: tourney.id,
        roundIndex: idx,
        boons: Array.isArray(migrated.activeRun.boons) ? migrated.activeRun.boons : [],
        pendingDraft: Array.isArray(migrated.activeRun.pendingDraft) ? migrated.activeRun.pendingDraft : [],
        roundResults: Array.isArray(migrated.activeRun.roundResults) ? migrated.activeRun.roundResults : [],
      };
    } else {
      migrated.activeRun = null;
    }
  } else {
    migrated.activeRun = null;
  }

  return migrated;
}

export function loadSave() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultSave();
    return migrateSave(JSON.parse(raw));
  } catch {
    return createDefaultSave();
  }
}

export function persistSave(save) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(save));
  } catch {
    // Ignore storage quota errors gracefully
  }
}
