import { getArenaTheme } from './themes.js';

function drawCrest(ctx, crestId, cx, cy, size, color) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.4;

  switch (crestId) {
    case 'lion': {
      ctx.beginPath();
      ctx.arc(0, -size * 0.15, size * 0.28, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-size * 0.2, size * 0.1);
      ctx.lineTo(size * 0.25, -size * 0.05);
      ctx.lineTo(size * 0.15, size * 0.48);
      ctx.lineTo(-size * 0.15, size * 0.45);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'falcon': {
      ctx.beginPath();
      ctx.moveTo(0, -size * 0.42);
      ctx.lineTo(size * 0.48, -size * 0.08);
      ctx.lineTo(size * 0.12, size * 0.12);
      ctx.lineTo(0, size * 0.46);
      ctx.lineTo(-size * 0.12, size * 0.12);
      ctx.lineTo(-size * 0.48, -size * 0.08);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'dragon': {
      ctx.beginPath();
      ctx.moveTo(-size * 0.42, size * 0.3);
      ctx.quadraticCurveTo(-size * 0.1, -size * 0.48, size * 0.36, -size * 0.25);
      ctx.lineTo(size * 0.14, 0);
      ctx.lineTo(size * 0.42, size * 0.28);
      ctx.lineTo(-size * 0.05, size * 0.18);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'stag': {
      ctx.beginPath();
      ctx.arc(0, size * 0.12, size * 0.24, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-size * 0.12, -size * 0.08);
      ctx.lineTo(-size * 0.38, -size * 0.45);
      ctx.moveTo(-size * 0.26, -size * 0.3);
      ctx.lineTo(-size * 0.1, -size * 0.45);
      ctx.moveTo(size * 0.12, -size * 0.08);
      ctx.lineTo(size * 0.38, -size * 0.45);
      ctx.moveTo(size * 0.26, -size * 0.3);
      ctx.lineTo(size * 0.1, -size * 0.45);
      ctx.stroke();
      break;
    }
    case 'boar': {
      ctx.beginPath();
      ctx.ellipse(0, 0, size * 0.4, size * 0.26, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(size * 0.3, -size * 0.04);
      ctx.lineTo(size * 0.52, -size * 0.22);
      ctx.lineTo(size * 0.35, size * 0.12);
      ctx.fill();
      break;
    }
    case 'sunburst':
    default: {
      ctx.beginPath();
      ctx.arc(0, 0, size * 0.22, 0, Math.PI * 2);
      ctx.fill();
      for (let i = 0; i < 8; i += 1) {
        const a = (i * Math.PI) / 4;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * size * 0.26, Math.sin(a) * size * 0.26);
        ctx.lineTo(Math.cos(a) * size * 0.48, Math.sin(a) * size * 0.48);
        ctx.stroke();
      }
      break;
    }
  }
  ctx.restore();
}

export class JoustRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.width = 1120;
    this.height = 440;
    this.dpr = 1;
    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.syncCanvasDpr();
    window.addEventListener('resize', () => this.syncCanvasDpr());
  }

  syncCanvasDpr() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (dpr === this.dpr && this.canvas.width === Math.round(this.width * dpr)) return;
    this.dpr = dpr;
    this.canvas.width = Math.round(this.width * dpr);
    this.canvas.height = Math.round(this.height * dpr);
  }

  render(state) {
    const { ctx, width, height, dpr } = this;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const shakeX = !this.reducedMotion && state.shake > 0 ? (Math.random() - 0.5) * state.shake : 0;
    const shakeY = !this.reducedMotion && state.shake > 0 ? (Math.random() - 0.5) * state.shake : 0;
    const theme = getArenaTheme(state.arena?.themeId);

    ctx.save();
    ctx.translate(shakeX, shakeY);

    theme.drawSkyAndBackdrop(ctx, width, state, this.reducedMotion);
    theme.drawGalleryAndCrowd(ctx, width, state, this.reducedMotion);
    theme.drawListsGround(ctx, width, height, state);

    this.drawKnight(state.foe, -1, false);
    theme.drawTiltBarrier(ctx, width, state);
    this.drawKnight(state.player, 1, true);

    this.drawParticles(state.particles);
    theme.drawAtmosphere?.(ctx, width, height, state, this.reducedMotion);

    if (state.phase === 'charge' || state.phase === 'impact') {
      this.drawCombatOverlays(state);
    }

    this.drawCallouts(state.callouts);
    ctx.restore();
  }

  drawKnight(k, dir, isPlayer) {
    const { ctx } = this;
    ctx.save();
    ctx.translate(k.x, k.y);
    ctx.scale(dir, 1);

    // Shadow stays grounded on sand even during low-G hops
    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    ctx.beginPath();
    ctx.ellipse(0, 42, 56, 11, 0, 0, Math.PI * 2);
    ctx.fill();

    const stride = k.speed > 0.05 ? Math.sin(k.gallopPhase) : 0;
    const strideOpp = k.speed > 0.05 ? Math.cos(k.gallopPhase) : 0;
    const bounce = (k.speed > 0.05 ? Math.abs(Math.sin(k.gallopPhase)) * -5 : 0) + (k.hopY || 0);

    ctx.translate(0, bounce);

    const horseColor = k.horseColor || '#5e3c23';
    this.drawHorseLeg(ctx, -30, 8, strideOpp * 18, horseColor);
    this.drawHorseLeg(ctx, -20, 8, -stride * 16, horseColor);
    this.drawHorseLeg(ctx, 24, 8, -strideOpp * 20, horseColor);
    this.drawHorseLeg(ctx, 32, 8, stride * 18, horseColor);

    ctx.strokeStyle = '#1f1712';
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-44, -12);
    ctx.quadraticCurveTo(-64, -8 + stride * 6, -74, 8 - stride * 4);
    ctx.stroke();

    ctx.fillStyle = horseColor;
    ctx.beginPath();
    ctx.ellipse(0, -4, 46, 20, 0, 0, Math.PI * 2);
    ctx.fill();

    if (k.steedTier >= 1 || !isPlayer) {
      ctx.fillStyle = k.primaryColor;
      ctx.beginPath();
      ctx.moveTo(-42, -14);
      ctx.lineTo(36, -14);
      ctx.lineTo(42, 16);
      ctx.lineTo(14, 12);
      ctx.lineTo(-10, 18);
      ctx.lineTo(-46, 14);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = k.secondaryColor;
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    ctx.fillStyle = horseColor;
    ctx.beginPath();
    ctx.moveTo(26, -10);
    ctx.lineTo(44, -44);
    ctx.lineTo(64, -36);
    ctx.lineTo(58, -22);
    ctx.lineTo(40, 4);
    ctx.closePath();
    ctx.fill();

    if (k.steedTier >= 2) {
      ctx.fillStyle = k.steedTier >= 3 ? '#d8b45a' : '#9ca5b0';
      ctx.beginPath();
      ctx.moveTo(43, -44);
      ctx.lineTo(65, -35);
      ctx.lineTo(59, -27);
      ctx.lineTo(46, -33);
      ctx.closePath();
      ctx.fill();
    }

    ctx.fillStyle = '#382214';
    ctx.fillRect(-16, -27, 26, 10);

    ctx.save();
    ctx.translate(k.riderOffsetX || 0, (k.riderOffsetY || 0) - 24);
    ctx.rotate(k.riderTilt || 0);

    ctx.fillStyle = k.armorTier >= 2 ? '#aeb8c4' : '#6c737c';
    ctx.fillRect(-8, -2, 12, 22);

    ctx.fillStyle = k.primaryColor;
    ctx.beginPath();
    ctx.roundRect(-14, -34, 24, 34, 5);
    ctx.fill();

    ctx.fillStyle = k.armorTier >= 3 ? '#e2bd5e' : (k.armorTier >= 1 ? '#b7c0cc' : '#7b848f');
    ctx.beginPath();
    ctx.roundRect(-10, -32, 18, 22, 4);
    ctx.fill();

    const helmColor = k.armorTier >= 3 ? '#dfbb5d' : (k.armorTier >= 1 ? '#c6cfd9' : '#8d959e');
    ctx.fillStyle = helmColor;
    ctx.beginPath();
    ctx.arc(0, -44, 11.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#181412';
    ctx.fillRect(3, -47, 9, 3);

    ctx.fillStyle = k.secondaryColor;
    ctx.beginPath();
    ctx.moveTo(-4, -55);
    ctx.quadraticCurveTo(-18, -66, -28, -52 + stride * 2);
    ctx.quadraticCurveTo(-16, -54, -4, -50);
    ctx.closePath();
    ctx.fill();

    const shieldY = k.guard === 'high' ? -38 : -22;
    ctx.save();
    ctx.translate(11, shieldY);
    ctx.fillStyle = k.primaryColor;
    ctx.strokeStyle = k.secondaryColor;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-9, -12);
    ctx.lineTo(10, -12);
    ctx.lineTo(10, 4);
    ctx.quadraticCurveTo(10, 15, 0, 19);
    ctx.quadraticCurveTo(-10, 15, -9, 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    drawCrest(ctx, k.crest, 0.5, 1, 12, k.secondaryColor);
    ctx.restore();

    if (!k.unhorsed) {
      ctx.save();
      ctx.translate(-2, -18);
      ctx.rotate(k.aimY * 0.24);

      const lanceLength = k.lanceBroken ? 48 : 148;
      const shaftColor = k.lanceTier >= 3
        ? '#d9ae48'
        : (k.lanceTier === 2 ? '#b98f58' : '#a87a46');

      ctx.fillStyle = '#b9c2cc';
      ctx.beginPath();
      ctx.moveTo(14, -8);
      ctx.lineTo(26, 0);
      ctx.lineTo(14, 8);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = shaftColor;
      ctx.beginPath();
      ctx.moveTo(-18, -4.5);
      ctx.lineTo(lanceLength, k.lanceBroken ? -3 : -1.8);
      ctx.lineTo(lanceLength, k.lanceBroken ? 3 : 1.8);
      ctx.lineTo(-18, 4.5);
      ctx.closePath();
      ctx.fill();

      if (!k.lanceBroken) {
        ctx.fillStyle = '#dce4ed';
        ctx.beginPath();
        ctx.moveTo(lanceLength, -3.5);
        ctx.lineTo(lanceLength + 12, 0);
        ctx.lineTo(lanceLength, 3.5);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.strokeStyle = '#f1d39a';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(lanceLength, -3);
        ctx.lineTo(lanceLength + 6, -1);
        ctx.lineTo(lanceLength + 2, 1);
        ctx.lineTo(lanceLength + 7, 3);
        ctx.stroke();
      }

      ctx.restore();
    }

    ctx.restore();
    ctx.restore();
  }

  drawHorseLeg(ctx, x, y, swing, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate((swing * Math.PI) / 180);
    ctx.fillStyle = color;
    ctx.fillRect(-4, 0, 8, 28);
    ctx.fillStyle = '#231b16';
    ctx.fillRect(-4.5, 25, 9, 5);
    ctx.restore();
  }

  drawParticles(particles) {
    const { ctx } = this;
    for (const p of particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot || 0);
      ctx.fillStyle = p.color;
      if (p.shape === 'splinter') {
        ctx.fillRect(-p.size * 1.4, -1.6, p.size * 2.8, 3.2);
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  drawCombatOverlays(state) {
    const { ctx, width } = this;

    if (!state.impactResolved && state.player.x < state.foe.x) {
      const targetX = state.foe.x - 10;
      const baseFoeY = state.foe.y + (state.foe.hopY || 0);
      const helmY = baseFoeY - 68;
      const torsoY = baseFoeY - 26;

      ctx.save();
      ctx.strokeStyle = 'rgba(255, 232, 163, 0.45)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 4]);
      ctx.strokeRect(targetX - 18, helmY - 14, 36, 70);
      ctx.restore();

      const aimOffset = state.effectiveAimY;
      const reticleY = baseFoeY - 44 + aimOffset * 32;
      ctx.save();
      const inFoul = aimOffset > 0.72;
      ctx.strokeStyle = inFoul ? '#ff4f4f' : '#ffd86b';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(targetX, reticleY, 16, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(targetX - 22, reticleY);
      ctx.lineTo(targetX - 9, reticleY);
      ctx.moveTo(targetX + 9, reticleY);
      ctx.lineTo(targetX + 22, reticleY);
      ctx.stroke();

      let zoneText = 'SHIELD (+1)';
      if (inFoul) zoneText = 'BARRIER FOUL!';
      else if (reticleY < helmY + 12) zoneText = 'HELM (+2)';
      else if (reticleY > torsoY - 5) zoneText = 'TORSO (+1)';

      ctx.font = '800 15px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = 'rgba(18, 13, 10, 0.92)';
      ctx.lineWidth = 4;
      ctx.strokeText(zoneText, targetX, helmY - 22);
      ctx.fillStyle = inFoul ? '#ff7c7c' : '#ffe494';
      ctx.fillText(zoneText, targetX, helmY - 22);
      ctx.restore();
    }

    // Gallop Cadence & TTC Strike Window bar (top-left)
    const beatMin = state.beatMin ?? 0.34;
    const beatMax = state.beatMax ?? 0.68;
    const inStrikeWindow = Boolean(state.inStrikeWindow);

    ctx.save();
    ctx.fillStyle = 'rgba(18, 13, 10, 0.86)';
    ctx.strokeStyle = inStrikeWindow ? '#ffd56b' : '#7b6046';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(16, 14, 304, 68, 10);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#f6eedf';
    ctx.font = '800 16px system-ui, sans-serif';
    ctx.textAlign = 'left';
    const speedMph = Math.round(state.player.speed * 26);
    if (inStrikeWindow) {
      ctx.fillStyle = '#ffd56b';
      ctx.fillText('STRIKE NOW! COUCH LANCE!', 30, 38);
    } else {
      ctx.fillText(`CHARGE SPEED: ${speedMph} mph`, 30, 38);
    }

    const meterX = 30;
    const meterY = 48;
    const meterW = 276;
    const meterH = 18;
    ctx.fillStyle = '#2b2118';
    ctx.fillRect(meterX, meterY, meterW, meterH);

    ctx.fillStyle = inStrikeWindow ? 'rgba(255, 213, 107, 0.6)' : 'rgba(92, 184, 114, 0.5)';
    ctx.fillRect(meterX + meterW * beatMin, meterY, meterW * (beatMax - beatMin), meterH);

    const pulse = (Math.sin(state.cadencePhase) + 1) * 0.5;
    const cursorX = meterX + pulse * (meterW - 8);
    ctx.fillStyle = '#fff5dc';
    ctx.fillRect(cursorX, meterY - 2, 8, meterH + 4);
    ctx.restore();

    // Opponent Guard Telegraph (top-right) + optional Windcutter Visor target reveal
    const hasVisor = Boolean(state.revealFoeAim);
    const boxH = hasVisor ? 76 : 56;
    ctx.save();
    ctx.fillStyle = 'rgba(18, 13, 10, 0.86)';
    ctx.strokeStyle = state.superheated ? '#ff8b3d' : '#7b6046';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(width - 274, 14, 258, boxH, 10);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#f2e6cf';
    ctx.font = '700 15px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(
      `FOE GUARD: ${state.foe.guard === 'high' ? 'HIGH (Helm)' : 'MID (Shield)'}`,
      width - 28,
      36
    );
    if (hasVisor) {
      const foeZone = state.foe.aimY < -0.25 ? 'HELM' : state.foe.aimY > 0.25 ? 'TORSO' : 'SHIELD';
      ctx.fillStyle = '#9be6ff';
      ctx.font = '700 13px system-ui, sans-serif';
      ctx.fillText(`VISOR — FOE AIM: ${foeZone}`, width - 28, 56);
    }
    ctx.fillStyle = state.superheated ? '#ff9f47' : state.player.couched ? '#ffd56b' : '#96c2ee';
    ctx.font = '700 13px system-ui, sans-serif';
    ctx.fillText(
      state.superheated
        ? 'SUPERHEATED LANCE (+15% Shatter)!'
        : state.player.couched
          ? 'LANCE COUCHED!'
          : 'Tap SPUR on green beat',
      width - 28,
      hasVisor ? 76 : 57
    );
    ctx.restore();

    // Arena environmental drift indicator (top-center) when wind/updraft is active
    if (Math.abs(state.envAimOffset || 0) > 0.03) {
      const dir = state.envAimOffset < 0 ? '▲ LIFT' : '▼ GUST';
      ctx.save();
      ctx.fillStyle = 'rgba(18, 13, 10, 0.82)';
      ctx.strokeStyle = '#9ce3ff';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(width * 0.5 - 92, 14, 184, 32, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#d8f3ff';
      ctx.font = '700 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`ARENA DRIFT: ${dir}`, width * 0.5, 35);
      ctx.restore();
    }
  }

  drawCallouts(callouts) {
    const { ctx } = this;
    for (const c of callouts) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, c.life / 0.45);
      ctx.font = '800 24px "Palatino Linotype", Georgia, serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = '#18110c';
      ctx.lineWidth = 5;
      ctx.strokeText(c.text, c.x, c.y);
      ctx.fillStyle = c.color;
      ctx.fillText(c.text, c.x, c.y);
      ctx.restore();
    }
  }
}
