export function evaluateStrike({
  aim,
  speed,
  power,
  shatterBonus,
  helmShatterBonus = 0,
  couchedQuality,
  defenderGuard,
  defenderArmorResist,
  defenderGuardPower,
  defenderShatterReduce = 0,
  defenderGuardBlocksShatter = false,
  knockbackMult = 1.0,
  skill,
}) {
  if (aim > 0.72) {
    return {
      zone: 'foul',
      points: -1,
      shattered: false,
      poiseDamage: 0,
      guarded: false,
      label: 'Barrier Foul (-1 pt)',
    };
  }

  let zone = 'shield';
  if (aim < -0.25) zone = 'helm';
  else if (aim > 0.25) zone = 'torso';

  const missChance = Math.max(0.03, 0.22 - skill * 0.16);
  if (Math.random() < missChance) {
    return {
      zone: 'miss',
      points: 0,
      shattered: false,
      poiseDamage: 0,
      guarded: false,
      label: 'Lance Missed Wide (0 pts)',
    };
  }

  const guarded =
    (defenderGuard === 'high' && zone === 'helm') ||
    (defenderGuard === 'mid' && (zone === 'shield' || zone === 'torso'));

  const basePoints = zone === 'helm' ? 2 : 1;
  const guardMitigation = guarded ? defenderGuardPower : 0;

  const rawShatter =
    0.24 +
    shatterBonus +
    (zone === 'helm' ? helmShatterBonus : 0) +
    (speed - 1.0) * 0.28 +
    (couchedQuality > 1.0 ? 0.18 : 0) +
    (zone === 'shield' ? 0.1 : 0);

  const shatterChance =
    guarded && defenderGuardBlocksShatter
      ? 0
      : Math.max(
          0.05,
          Math.min(
            0.92,
            rawShatter *
              (1 - guardMitigation * 0.65) *
              (1 - defenderArmorResist * 0.35) *
              (1 - defenderShatterReduce)
          )
        );
  const shattered = Math.random() < shatterChance;

  const totalPoints = basePoints + (shattered ? 2 : 0);
  const basePoiseDmg =
    (zone === 'helm' ? 42 : 30) *
    power *
    speed *
    couchedQuality *
    (shattered ? 1.25 : 1.0) *
    knockbackMult;
  const poiseDamage = Math.round(
    basePoiseDmg * (1 - guardMitigation * 0.72) * (1 - defenderArmorResist)
  );

  const zoneTitle = zone === 'helm' ? 'Helm' : zone === 'torso' ? 'Torso' : 'Shield';
  const parts = [`Hit on ${zoneTitle} (+${basePoints})`];
  if (guarded) parts.push('Guarded');
  if (shattered) parts.push('Broken Lance (+2)');

  return {
    zone,
    points: totalPoints,
    shattered,
    poiseDamage,
    guarded,
    label: parts.join(' • '),
  };
}
