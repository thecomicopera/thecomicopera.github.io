export function initFoeCourse(foe, opp, courseNumber) {
  foe.x = 1015;
  foe.speed = 0.76 * opp.speed;
  foe.targetSpeed = foe.speed;
  foe.hopY = 0;
  foe.lanceBroken = false;
  foe.unhorsed = false;
  foe.riderOffsetX = 0;
  foe.riderOffsetY = 0;
  foe.riderTilt = 0;
  foe.feinted = false;
  foe.bullrushActive = false;
  foe.moltenActive = opp.bossMechanic === 'molten_lance' && courseNumber >= 2;

  const preferred = opp.preferredTargets[(courseNumber - 1) % opp.preferredTargets.length];
  const targetChoice =
    Math.random() < 0.75 ? preferred : ['helm', 'shield', 'torso'][Math.floor(Math.random() * 3)];

  foe.targetAimY = targetChoice === 'helm' ? -0.6 : targetChoice === 'torso' ? 0.44 : 0.0;
  foe.aimY = foe.targetAimY;

  if (opp.archetype === 'wall') {
    foe.guard = courseNumber === 2 ? 'high' : 'mid';
  } else if (opp.archetype === 'initiate') {
    foe.guard = 'mid';
  } else {
    foe.guard = Math.random() < 0.48 ? 'high' : 'mid';
  }
}

export function updateFoeAI(state, opp, dt, addCallout) {
  const f = state.foe;
  const p = state.player;
  const dist = f.x - p.x;

  if (!state.impactResolved && !f.feinted && dist < 440) {
    if (opp.bossMechanic === 'royal_feint') {
      f.feinted = true;
      f.guard = p.aimY < -0.25 ? 'high' : 'mid';
      f.targetAimY = p.guard === 'high' ? 0.0 : -0.62;
      addCallout(f.x - 10, f.y - 96, 'ROYAL FEINT!', '#ffd56b');
    } else if (opp.bossMechanic === 'tempest_charge') {
      f.feinted = true;
      f.guard = p.aimY < -0.25 ? 'high' : 'mid';
      state.gustOffset = Math.random() < 0.5 ? -0.24 : 0.24;
      addCallout(f.x - 10, f.y - 96, 'TEMPEST SURGE!', '#9ce3ff');
    } else if (opp.bossMechanic === 'glacial_bullrush') {
      f.feinted = true;
      f.bullrushActive = true;
      f.targetSpeed += 0.28;
      addCallout(f.x - 10, f.y - 96, 'GLACIAL BULLRUSH!', '#a8f0ff');
    } else if (opp.bossMechanic === 'molten_lance') {
      f.feinted = true;
      f.guard = p.aimY < -0.25 ? 'high' : 'mid';
      if (f.moltenActive) {
        addCallout(f.x - 10, f.y - 96, 'MOLTEN LANCE!', '#ff8547');
      } else {
        addCallout(f.x - 10, f.y - 96, 'FORGE GUARD!', '#ffbe3d');
      }
    } else if (opp.archetype === 'trickster' || opp.archetype === 'gatekeeper') {
      f.feinted = true;
      if (Math.random() < opp.skill * 0.7) {
        f.guard = p.aimY < -0.25 ? 'high' : 'mid';
        addCallout(f.x - 10, f.y - 92, 'GUARD SHIFT!', '#f0b87a');
      }
      if (opp.archetype === 'gatekeeper' && Math.random() < 0.5) {
        f.targetAimY = Math.random() < 0.5 ? -0.6 : 0.0;
      }
    }
  }

  f.aimY += (f.targetAimY - f.aimY) * Math.min(1, dt * 6);
}
