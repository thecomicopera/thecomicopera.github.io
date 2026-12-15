export const RANKS = [
  { id: 'squire', title: 'Squire', minRenown: 0 },
  { id: 'bachelor', title: 'Bachelor Knight', minRenown: 150 },
  { id: 'banneret', title: 'Knight Banneret', minRenown: 400 },
  { id: 'champion', title: 'Tournament Champion', minRenown: 800 },
  { id: 'marshal', title: 'Grand Marshal', minRenown: 1400 },
  { id: 'star_marshal', title: 'Star-Marshal of the Lists', minRenown: 2400 },
];

export const CRESTS = [
  { id: 'lion', name: 'Lion Rampant' },
  { id: 'falcon', name: 'Soaring Falcon' },
  { id: 'dragon', name: 'Wyvern Crest' },
  { id: 'stag', name: 'Royal Stag' },
  { id: 'boar', name: 'Iron Boar' },
  { id: 'sunburst', name: 'Golden Sun' },
];

export const PALETTES = [
  { id: 'azure', name: 'Azure & Gold', primary: '#25558a', secondary: '#ecc358' },
  { id: 'crimson', name: 'Crimson & Silver', primary: '#8f2424', secondary: '#e4e8ee' },
  { id: 'emerald', name: 'Verdant & Gold', primary: '#235e3e', secondary: '#e6c15a' },
  { id: 'obsidian', name: 'Sable & Scarlet', primary: '#242228', secondary: '#de4848' },
  { id: 'royal', name: 'Tyrian & Ivory', primary: '#562b6d', secondary: '#f5ebd1' },
  { id: 'amber', name: 'Ochre & Iron', primary: '#8e511c', secondary: '#cfd6df' },
];

export function getRankForRenown(renown) {
  let current = RANKS[0];
  let next = RANKS[1] ?? null;
  for (let i = 0; i < RANKS.length; i += 1) {
    if (renown >= RANKS[i].minRenown) {
      current = RANKS[i];
      next = RANKS[i + 1] ?? null;
    }
  }
  return { current, next };
}
