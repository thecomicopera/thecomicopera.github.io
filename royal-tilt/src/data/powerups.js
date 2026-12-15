// Draftable tournament boons (Phase 2 Pavilion Draft hooks)

export const POWERUPS = [
  {
    id: 'rosined_grip',
    minTier: 1,
    name: 'Rosined Grip',
    desc: '+25% aim steadiness for the rest of this tournament.',
    modifiers: { steadiness: 0.25 },
  },
  {
    id: 'splinter_ash',
    minTier: 1,
    name: 'Splinter-Grain Ash',
    desc: '+18% lance shatter chance for this tournament.',
    modifiers: { shatterBonus: 0.18 },
  },
  {
    id: 'iron_cantle',
    minTier: 1,
    name: 'Reinforced Cantle',
    desc: '+25 Max Poise for this tournament.',
    modifiers: { poiseMax: 25 },
  },
  {
    id: 'chivalric_favor',
    minTier: 1,
    name: 'Chivalric Favor',
    desc: '+25% Florins earned for the rest of this tournament.',
    modifiers: { florinMult: 0.25 },
  },
];

export function resolveBoonsByIds(ids = []) {
  return ids.map((id) => POWERUPS.find((p) => p.id === id)).filter(Boolean);
}
