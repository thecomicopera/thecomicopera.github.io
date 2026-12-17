// Draftable tournament boons (Between-Round Pavilion Draft)

export const POWERUPS = [
  // Tier 1+ Grounded Boons
  {
    id: 'rosined_grip',
    minTier: 1,
    tag: 'Precision',
    name: 'Rosined Grip',
    desc: '+28% aim steadiness for the rest of this tournament.',
    modifiers: { steadiness: 0.28 },
  },
  {
    id: 'splinter_ash',
    minTier: 1,
    tag: 'Offense',
    name: 'Splinter-Grain Ash',
    desc: '+18% lance shatter chance for this tournament.',
    modifiers: { shatterBonus: 0.18 },
  },
  {
    id: 'iron_cantle',
    minTier: 1,
    tag: 'Defense',
    name: 'Reinforced Cantle',
    desc: '+28 Max Poise for this tournament.',
    modifiers: { poiseMax: 28 },
  },
  {
    id: 'opening_spur',
    minTier: 1,
    tag: 'Speed',
    name: 'Opening Spur',
    desc: 'Your first clean spur each course grants 2x speed burst.',
    modifiers: { openingSpur: true },
  },
  {
    id: 'chivalric_favor',
    minTier: 1,
    tag: 'Purse',
    name: 'Chivalric Favor',
    desc: '+25% Florins and +20% Renown earned for this tournament.',
    modifiers: { florinMult: 0.25, renownMult: 0.2 },
  },

  // Tier 2+ Extreme Boons
  {
    id: 'windcutter_visor',
    minTier: 2,
    tag: 'Tactics',
    name: 'Windcutter Visor',
    desc: "Reveals your opponent's exact aim target zone mid-charge.",
    modifiers: { revealFoeAim: true },
  },
  {
    id: 'shield_bash',
    minTier: 2,
    tag: 'Counter',
    name: 'Shield-Bash Counter',
    desc: 'Guarding an incoming strike deals +15 recoil Poise damage.',
    modifiers: { guardRecoil: 15 },
  },

  // Tier 3+ Arctic Boons
  {
    id: 'crampon_cleats',
    minTier: 3,
    tag: 'Arena Tech',
    name: 'Crampon Cleats',
    desc: 'Negates 65% of ice slip, crosswind drift, and thermal updraft.',
    modifiers: { arenaResist: 0.65 },
  },
  {
    id: 'glacial_brace',
    minTier: 3,
    tag: 'Defense',
    name: 'Glacial Brace',
    desc: '+12% armor Poise mitigation and +15 Max Poise.',
    modifiers: { armorResist: 0.12, poiseMax: 15 },
  },

  // Tier 4+ Volcanic Boons
  {
    id: 'incendiary_tip',
    minTier: 4,
    tag: 'Volcanic',
    name: 'Incendiary Tip',
    desc: 'Shattered lances scorch foes for +18 bonus Poise damage.',
    modifiers: { shatterBurnDmg: 18 },
  },
  {
    id: 'overdrive_couch',
    minTier: 4,
    tag: 'Offense',
    name: 'Overdrive Couch',
    desc: 'Couching in the Strike Window grants +22% impact force.',
    modifiers: { couchedPowerBonus: 0.22 },
  },
];

export function resolveBoonsByIds(ids = []) {
  return ids.map((id) => POWERUPS.find((p) => p.id === id)).filter(Boolean);
}

export function rollDraftChoices(tourneyTier, ownedIds = [], count = 3) {
  const pool = POWERUPS.filter((p) => p.minTier <= tourneyTier && !ownedIds.includes(p.id));
  const shuffled = [...pool].sort(() => Math.random() - 0.5);
  return shuffled.slice(0, count).map((p) => p.id);
}
