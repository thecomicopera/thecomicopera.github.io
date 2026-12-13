export const RANKS = [
  { id: 'squire', title: 'Squire', minRenown: 0 },
  { id: 'bachelor', title: 'Bachelor Knight', minRenown: 150 },
  { id: 'banneret', title: 'Knight Banneret', minRenown: 400 },
  { id: 'champion', title: 'Tournament Champion', minRenown: 800 },
  { id: 'marshal', title: 'Grand Marshal', minRenown: 1400 },
];

export const MAX_UPGRADE_LEVEL = 3;

export const EQUIPMENT_CATALOG = {
  lance: {
    label: 'Tourney Lances',
    upgradeSummary: '+8% Impact Force, +5% Shatter, +5% Precision per level',
    items: [
      {
        id: 'ash',
        name: 'Ash Practice Lance',
        cost: 0,
        tier: 0,
        power: 1.0,
        shatterBonus: 0.0,
        precision: 1.0,
        strikeWindowBonus: 0,
        desc: 'Balanced ash shaft with blunted coronal tip.',
      },
      {
        id: 'oak',
        name: 'Seasoned Oak Lance',
        cost: 90,
        tier: 1,
        power: 1.16,
        shatterBonus: 0.14,
        precision: 1.05,
        strikeWindowBonus: 0,
        desc: 'Heavier oak shaft built to splinter cleanly on shields.',
      },
      {
        id: 'yew',
        name: 'Slender Yew Lance',
        cost: 165,
        tier: 2,
        power: 1.12,
        shatterBonus: 0.12,
        precision: 1.3,
        strikeWindowBonus: 25,
        perk: {
          name: "Sniper's Tip",
          desc: '+16% shatter chance on Helm strikes.',
          helmShatterBonus: 0.16,
        },
        desc: 'Featherweight sidegrade tuned for pinpoint Helm strikes.',
      },
      {
        id: 'fluted',
        name: 'Fluted Steel-Tipped Lance',
        cost: 240,
        tier: 2,
        power: 1.32,
        shatterBonus: 0.28,
        precision: 1.14,
        strikeWindowBonus: 10,
        desc: 'Grooved hardwood shaft with hardened three-prong coronal.',
      },
      {
        id: 'royal',
        name: 'Royal Gilded Coronal Lance',
        cost: 440,
        tier: 3,
        power: 1.5,
        shatterBonus: 0.42,
        precision: 1.26,
        strikeWindowBonus: 20,
        perk: {
          name: 'Royal Shatter',
          desc: '+15 bonus Florins for every lance you break.',
          brokenLanceGold: 15,
        },
        desc: 'Masterwork tournament lance inlaid with gold leaf.',
      },
    ],
  },
  armor: {
    label: 'Plate & Helm',
    upgradeSummary: '+15 Max Poise, +4% Poise Mitigation per level',
    items: [
      {
        id: 'mail',
        name: 'Mail & Kettle Hat',
        cost: 0,
        tier: 0,
        poiseMax: 100,
        armorResist: 0.0,
        desc: 'Basic riveted mail for village fairs.',
      },
      {
        id: 'halfplate',
        name: 'Half-Plate & Bascinet',
        cost: 100,
        tier: 1,
        poiseMax: 120,
        armorResist: 0.12,
        desc: 'Steel breastplate and visored bascinet helm.',
      },
      {
        id: 'gothic',
        name: 'Gothic Full Plate & Armet',
        cost: 240,
        tier: 2,
        poiseMax: 145,
        armorResist: 0.24,
        perk: {
          name: 'Fluted Glancing',
          desc: 'Reduces enemy lance shatter chance by 15%.',
          enemyShatterReduce: 0.15,
        },
        desc: 'Articulated German steel that turns blows aside.',
      },
      {
        id: 'maximilian',
        name: 'Gilded Maximilian Plate',
        cost: 460,
        tier: 3,
        poiseMax: 175,
        armorResist: 0.36,
        perk: {
          name: 'Unshakable',
          desc: 'Restores +18 Poise between tournament courses.',
          coursePoiseRegen: 18,
        },
        desc: 'Royal championship harness with gilded fluting.',
      },
    ],
  },
  shield: {
    label: 'Heraldic Shields',
    upgradeSummary: '+5% Guard Block per level',
    items: [
      {
        id: 'heater',
        name: 'Painted Oak Heater',
        cost: 0,
        tier: 0,
        guardPower: 0.45,
        desc: 'Sturdy laminated oak shield bound in rawhide.',
      },
      {
        id: 'rimmed',
        name: 'Iron-Rimmed Écu',
        cost: 85,
        tier: 1,
        guardPower: 0.58,
        desc: 'Steel-banded heater built to absorb solid strikes.',
      },
      {
        id: 'targe',
        name: 'Tempered Tourney Targe',
        cost: 200,
        tier: 2,
        guardPower: 0.72,
        perk: {
          name: 'Counter-Jolt',
          desc: 'Guarded hits deal 14 recoil Poise damage to the foe.',
          guardRecoil: 14,
        },
        desc: 'Concave fluted targe that jolts opposing riders.',
      },
      {
        id: 'sovereign',
        name: 'Sovereign Engraved Targe',
        cost: 390,
        tier: 3,
        guardPower: 0.85,
        perk: {
          name: 'Aegis Ward',
          desc: 'Prevents foes from shattering their lance on your guard.',
          guardBlocksShatter: true,
        },
        desc: 'Mirrored royal tourney shield with supreme deflection.',
      },
    ],
  },
  steed: {
    label: 'Destriers & Barding',
    upgradeSummary: '+6% Charge Speed, +8% Aim Steadiness per level',
    items: [
      {
        id: 'bay',
        name: 'Sturdy Bay Courser',
        cost: 0,
        tier: 0,
        topSpeed: 1.0,
        steadiness: 1.0,
        desc: 'Dependable tournament horse with steady stride.',
      },
      {
        id: 'flanders',
        name: 'Flanders Black Destrier',
        cost: 110,
        tier: 1,
        topSpeed: 1.12,
        steadiness: 1.15,
        desc: 'Heavy-boned warhorse with thunderous acceleration.',
      },
      {
        id: 'charger',
        name: 'Caparisoned War Charger',
        cost: 250,
        tier: 2,
        topSpeed: 1.24,
        steadiness: 1.3,
        perk: {
          name: 'Heavy Charge',
          desc: '+12% impact force when charging above 30 mph.',
          highSpeedPowerBonus: 0.12,
        },
        desc: 'Full heraldic cloth barding and disciplined gait.',
      },
      {
        id: 'royal_steed',
        name: 'Royal Barded Destrier',
        cost: 480,
        tier: 3,
        topSpeed: 1.38,
        steadiness: 1.5,
        perk: {
          name: 'Noble Stride',
          desc: 'Widens the green gallop spur timing zone by +14%.',
          spurWindowBonus: 0.07,
        },
        desc: 'Armored steel chamfron and unmatched lists poise.',
      },
    ],
  },
  spurs: {
    label: 'Spurs & Tourney Favors',
    upgradeSummary: '+12px Strike Window, +5% Purse Florins per level',
    items: [
      {
        id: 'iron_spurs',
        name: 'Iron Rowel Spurs',
        cost: 0,
        tier: 0,
        spurBoost: 0.0,
        spurWindowBonus: 0.0,
        strikeWindowBonus: 0,
        florinBonus: 0.0,
        renownBonus: 0.0,
        desc: 'Standard iron spurs for steady gallop control.',
      },
      {
        id: 'silver_spurs',
        name: 'Silver Tourney Spurs',
        cost: 95,
        tier: 1,
        spurBoost: 0.04,
        spurWindowBonus: 0.06,
        strikeWindowBonus: 18,
        florinBonus: 0.05,
        renownBonus: 0.05,
        desc: 'Responsive rowels that widen the spur rhythm beat.',
      },
      {
        id: 'silk_favor',
        name: "Lady's Silk Favor",
        cost: 195,
        tier: 2,
        spurBoost: 0.03,
        spurWindowBonus: 0.05,
        strikeWindowBonus: 28,
        florinBonus: 0.2,
        renownBonus: 0.2,
        perk: {
          name: 'Crowd Favorite',
          desc: '+20% Florins and +20% Renown from every bout.',
        },
        desc: 'Embroidered sleeve tied to the helm for royal prestige.',
      },
      {
        id: 'marshal_spurs',
        name: "Gilded Marshal's Spurs",
        cost: 360,
        tier: 3,
        spurBoost: 0.08,
        spurWindowBonus: 0.1,
        strikeWindowBonus: 45,
        florinBonus: 0.15,
        renownBonus: 0.25,
        perk: {
          name: 'Master of Timing',
          desc: 'Massive strike & spur windows with +25% Renown.',
        },
        desc: 'Golden spurs awarded to masters of the royal tilt.',
      },
    ],
  },
};

export function getItemUpgradeLevel(save, itemId) {
  return Math.max(1, Math.min(MAX_UPGRADE_LEVEL, save.upgrades?.[itemId] || 1));
}

export function getUpgradeCost(item, currentLevel) {
  if (currentLevel >= MAX_UPGRADE_LEVEL) return 0;
  const base = item.cost > 0 ? item.cost * 0.52 : 55;
  return Math.round((base * currentLevel) / 5) * 5;
}

export function getEffectiveItem(catKey, item, level = 1) {
  const bonusLv = Math.max(0, level - 1);
  if (catKey === 'lance') {
    return {
      ...item,
      level,
      power: +(item.power + bonusLv * 0.08).toFixed(2),
      shatterBonus: +(item.shatterBonus + bonusLv * 0.05).toFixed(2),
      precision: +(item.precision + bonusLv * 0.05).toFixed(2),
      strikeWindowBonus: (item.strikeWindowBonus || 0) + bonusLv * 8,
    };
  }
  if (catKey === 'armor') {
    return {
      ...item,
      level,
      poiseMax: item.poiseMax + bonusLv * 15,
      armorResist: Math.min(0.6, +(item.armorResist + bonusLv * 0.04).toFixed(2)),
    };
  }
  if (catKey === 'shield') {
    return {
      ...item,
      level,
      guardPower: Math.min(0.95, +(item.guardPower + bonusLv * 0.05).toFixed(2)),
    };
  }
  if (catKey === 'steed') {
    return {
      ...item,
      level,
      topSpeed: +(item.topSpeed + bonusLv * 0.06).toFixed(2),
      steadiness: +(item.steadiness + bonusLv * 0.08).toFixed(2),
    };
  }
  return {
    ...item,
    level,
    spurBoost: +(item.spurBoost + bonusLv * 0.015).toFixed(3),
    spurWindowBonus: +(item.spurWindowBonus + bonusLv * 0.02).toFixed(2),
    strikeWindowBonus: (item.strikeWindowBonus || 0) + bonusLv * 12,
    florinBonus: +(item.florinBonus + bonusLv * 0.05).toFixed(2),
    renownBonus: +(item.renownBonus + bonusLv * 0.05).toFixed(2),
  };
}

export function getItemBonusPills(catKey, eff) {
  if (catKey === 'lance') {
    const pills = [
      `Force ${Math.round(eff.power * 100)}%`,
      `Shatter +${Math.round(eff.shatterBonus * 100)}%`,
      `Precision ${Math.round(eff.precision * 100)}%`,
    ];
    if (eff.strikeWindowBonus > 0) pills.push(`Strike +${eff.strikeWindowBonus}px`);
    return pills;
  }
  if (catKey === 'armor') {
    return [
      `Poise ${eff.poiseMax}`,
      `Mitigation ${Math.round(eff.armorResist * 100)}%`,
    ];
  }
  if (catKey === 'shield') {
    return [`Guard Block ${Math.round(eff.guardPower * 100)}%`];
  }
  if (catKey === 'steed') {
    return [
      `Speed ${Math.round(eff.topSpeed * 100)}%`,
      `Steadiness ${Math.round(eff.steadiness * 100)}%`,
    ];
  }
  const pills = [];
  if (eff.strikeWindowBonus > 0) pills.push(`Strike +${eff.strikeWindowBonus}px`);
  if (eff.spurWindowBonus > 0) pills.push(`Beat +${Math.round(eff.spurWindowBonus * 200)}%`);
  if (eff.spurBoost > 0) pills.push(`Spur +${Math.round(eff.spurBoost * 100)}%`);
  if (eff.florinBonus > 0) pills.push(`Florins +${Math.round(eff.florinBonus * 100)}%`);
  if (eff.renownBonus > 0) pills.push(`Renown +${Math.round(eff.renownBonus * 100)}%`);
  return pills.length ? pills : ['Standard Timing'];
}

export function computeLoadoutStats(save) {
  const pick = (catKey) => {
    const list = EQUIPMENT_CATALOG[catKey].items;
    const raw = list.find((item) => item.id === save.equipped?.[catKey]) || list[0];
    return getEffectiveItem(catKey, raw, getItemUpgradeLevel(save, raw.id));
  };

  const lance = pick('lance');
  const armor = pick('armor');
  const shield = pick('shield');
  const steed = pick('steed');
  const spurs = pick('spurs');

  const perks = [lance, armor, shield, steed, spurs]
    .filter((i) => i.perk)
    .map((i) => i.perk);

  return {
    items: { lance, armor, shield, steed, spurs },
    power: lance.power,
    shatterBonus: lance.shatterBonus,
    precision: lance.precision,
    poiseMax: armor.poiseMax,
    armorResist: armor.armorResist,
    guardPower: shield.guardPower,
    topSpeed: steed.topSpeed,
    steadiness: steed.steadiness,
    spurBoost: 0.14 + spurs.spurBoost,
    spurWindowBonus: (steed.perk?.spurWindowBonus || 0) + spurs.spurWindowBonus,
    strikeWindowBonus: (lance.strikeWindowBonus || 0) + (spurs.strikeWindowBonus || 0),
    florinMult: 1 + spurs.florinBonus,
    renownMult: 1 + spurs.renownBonus,
    helmShatterBonus: lance.perk?.helmShatterBonus || 0,
    brokenLanceGold: lance.perk?.brokenLanceGold || 0,
    enemyShatterReduce: armor.perk?.enemyShatterReduce || 0,
    coursePoiseRegen: armor.perk?.coursePoiseRegen || 0,
    guardRecoil: shield.perk?.guardRecoil || 0,
    guardBlocksShatter: Boolean(shield.perk?.guardBlocksShatter),
    highSpeedPowerBonus: steed.perk?.highSpeedPowerBonus || 0,
    perks,
  };
}

export const OPPONENTS = [
  {
    id: 'aldous',
    tier: 1,
    tourney: 'Village Fair',
    name: 'Sir Aldous the Reed',
    title: 'Hedge Knight',
    skill: 0.42,
    speed: 0.94,
    power: 0.9,
    poiseMax: 85,
    guardPower: 0.35,
    armorResist: 0.0,
    preferredTargets: ['shield', 'torso', 'shield'],
    colors: { primary: '#566d3e', secondary: '#e4d5a6', horse: '#6b472b' },
    crest: 'stag',
    rewardFlorins: 80,
    rewardRenown: 65,
    blurb: 'Predictable aim toward the shield; light armor.',
  },
  {
    id: 'isolde',
    tier: 2,
    tourney: "Baron's Lists",
    name: 'Dame Isolde of Hawkwood',
    title: 'Swift Rider',
    skill: 0.56,
    speed: 1.08,
    power: 1.04,
    poiseMax: 105,
    guardPower: 0.48,
    armorResist: 0.1,
    preferredTargets: ['helm', 'shield', 'torso'],
    colors: { primary: '#2d6a68', secondary: '#f2cf78', horse: '#7a5233' },
    crest: 'falcon',
    rewardFlorins: 135,
    rewardRenown: 110,
    blurb: 'Fast destrier; switches elevation between passes.',
  },
  {
    id: 'godfrey',
    tier: 3,
    tourney: "Earl's Grand Tourney",
    name: 'Sir Godfrey Ironhide',
    title: 'Shieldbreaker',
    skill: 0.68,
    speed: 1.12,
    power: 1.22,
    poiseMax: 135,
    guardPower: 0.62,
    armorResist: 0.2,
    preferredTargets: ['shield', 'helm', 'shield'],
    colors: { primary: '#584b42', secondary: '#d89b3c', horse: '#332924' },
    crest: 'boar',
    rewardFlorins: 215,
    rewardRenown: 175,
    blurb: 'Heavy plate and seasoned oak lance; tough to unhorse.',
  },
  {
    id: 'tristan',
    tier: 4,
    tourney: "Duke's Royal Pavilion",
    name: 'Lord Tristan the Black',
    title: 'Knight of Shadows',
    skill: 0.8,
    speed: 1.24,
    power: 1.35,
    poiseMax: 155,
    guardPower: 0.72,
    armorResist: 0.28,
    preferredTargets: ['helm', 'torso', 'helm'],
    colors: { primary: '#232026', secondary: '#d43d3d', horse: '#1d1b1d' },
    crest: 'dragon',
    rewardFlorins: 330,
    rewardRenown: 260,
    blurb: 'Feints mid-charge and relentlessly hunts the helm.',
  },
  {
    id: 'valois',
    tier: 5,
    tourney: "King's Crown Championship",
    name: 'Sir Raymond de Valois',
    title: 'Grand Champion',
    skill: 0.91,
    speed: 1.34,
    power: 1.5,
    poiseMax: 180,
    guardPower: 0.82,
    armorResist: 0.35,
    preferredTargets: ['helm', 'shield', 'helm'],
    colors: { primary: '#7a1f2b', secondary: '#f2c652', horse: '#d4cfc7' },
    crest: 'sunburst',
    rewardFlorins: 520,
    rewardRenown: 420,
    blurb: 'Master of the royal lists with gilded armor and deadly aim.',
  },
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
