export const PX_PER_SEC = 250;
export const CROSSING_DIST = 122;

export function getTimeToImpact(player, foe) {
  const remaining = foe.x - player.x - CROSSING_DIST;
  if (remaining <= 0) return 0;
  const closingPx = Math.max(80, (player.speed + foe.speed) * PX_PER_SEC);
  return remaining / closingPx;
}

export function isInStrikeWindow(state, strikeWindowSec) {
  if (state.phase !== 'charge' || state.impactResolved) return false;
  const ttc = getTimeToImpact(state.player, state.foe);
  return ttc <= strikeWindowSec && ttc >= 0.05;
}

export function stepChargePhysics(state, loadout, opp, arena, rawDt, dt) {
  const p = state.player;
  const f = state.foe;
  const phys = arena.physics;

  p.spurCooldown = Math.max(0, p.spurCooldown - rawDt);
  p.wobbleBoost = Math.max(0, p.wobbleBoost - rawDt * 0.16);

  // Cadence oscillation
  state.cadencePhase += rawDt * (5.2 + p.speed * 1.4);

  const prevDist = f.x - p.x;

  if (!state.impactResolved) {
    const maxCruiseP = 1.22 * loadout.topSpeed * phys.speedCapScale;
    const minCruiseP = 0.82 * loadout.topSpeed * phys.speedCapScale;
    p.targetSpeed = Math.min(
      1.55 * loadout.topSpeed * phys.speedCapScale,
      Math.max(p.targetSpeed, minCruiseP) + (p.targetSpeed < maxCruiseP ? dt * 0.14 : 0)
    );
    const response = 5.5 * Math.max(0.25, phys.friction);
    p.speed += (p.targetSpeed - p.speed) * Math.min(1, dt * response);

    f.targetSpeed = Math.min(1.26 * opp.speed * phys.speedCapScale, f.targetSpeed + dt * 0.16);
    f.speed += (f.targetSpeed - f.speed) * Math.min(1, dt * response);
  }

  // Environmental aim drift (kept strictly separate from user's inputAimY)
  const windDrift = phys.windStrength ? Math.sin(state.time * 2.4) * phys.windStrength : 0;
  const envDrift = windDrift + (phys.updraft || 0);
  const swayAmp = 0.14 / (loadout.steadiness * loadout.precision) + p.wobbleBoost;
  state.envAimOffset = envDrift;
  state.effectiveAimY = Math.max(
    -0.95,
    Math.min(0.92, p.aimY + Math.sin(state.time * 7.5) * swayAmp + envDrift)
  );

  // Advance horses horizontally
  p.x += p.speed * PX_PER_SEC * dt;
  f.x -= f.speed * PX_PER_SEC * dt;
  state.scroll += (p.speed + f.speed) * 100 * dt;

  p.gallopPhase += p.speed * 12 * dt;
  f.gallopPhase += f.speed * 12 * dt;

  // Low-gravity vertical hop offset (0 on Earth gravity = 1.0)
  if (phys.gravity < 0.8) {
    const hopAmp = (1 - phys.gravity) * 26;
    p.hopY = -Math.abs(Math.sin(p.gallopPhase * 0.5)) * hopAmp;
    f.hopY = -Math.abs(Math.sin(f.gallopPhase * 0.5)) * hopAmp;
  } else {
    p.hopY = 0;
    f.hopY = 0;
  }

  // Unhorsed rider tumble physics (scales with arena gravity)
  const fallGrav = 65 * Math.max(0.25, phys.gravity);
  if (p.unhorsed) {
    p.riderOffsetX -= 95 * dt;
    p.riderOffsetY += fallGrav * dt;
    p.riderTilt -= 2.8 * dt;
  }
  if (f.unhorsed) {
    f.riderOffsetX -= 95 * dt;
    f.riderOffsetY += fallGrav * dt;
    f.riderTilt -= 2.8 * dt;
  }

  const currDist = f.x - p.x;
  const crossed = !state.impactResolved && prevDist > CROSSING_DIST && currDist <= CROSSING_DIST;
  return { crossed, ttc: getTimeToImpact(p, f) };
}
