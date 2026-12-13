// Canvas renderer for The Royal Tilt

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

    ctx.save();
    ctx.translate(shakeX, shakeY);

    this.drawSkyAndCastle(state);
    this.drawGalleryAndCrowd(state);
    this.drawListsGround(state);

    // Far knight (opponent, rides right -> left) behind the tilt barrier
    this.drawKnight(state.foe, -1, state.time, false);

    // Wooden tilt barrier down the middle
    this.drawTiltBarrier(state);

    // Near knight (player, rides left -> right) in front of the tilt barrier
    this.drawKnight(state.player, 1, state.time, true);

    // Particles (dust, wood splinters, sparks)
    this.drawParticles(state.particles);

    // Aiming & Combat HUD overlays on canvas
    if (state.phase === 'charge' || state.phase === 'impact') {
      this.drawCombatOverlays(state);
    }

    // Floating impact callouts
    this.drawCallouts(state.callouts);

    ctx.restore();
  }

  drawSkyAndCastle(state) {
    const { ctx, width } = this;
    const sky = ctx.createLinearGradient(0, 0, 0, 225);
    sky.addColorStop(0, '#2a3d5f');
    sky.addColorStop(0.55, '#686b82');
    sky.addColorStop(1, '#d79e63');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, width, 225);

    // Sun glow
    ctx.fillStyle = 'rgba(255, 221, 148, 0.24)';
    ctx.beginPath();
    ctx.arc(width * 0.78, 72, 46, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffe5a3';
    ctx.beginPath();
    ctx.arc(width * 0.78, 72, 22, 0, Math.PI * 2);
    ctx.fill();

    // Distant hills
    ctx.fillStyle = '#384239';
    ctx.beginPath();
    ctx.moveTo(0, 175);
    ctx.quadraticCurveTo(220, 128, 460, 165);
    ctx.quadraticCurveTo(750, 130, 1120, 168);
    ctx.lineTo(1120, 225);
    ctx.lineTo(0, 225);
    ctx.closePath();
    ctx.fill();

    // Distant castle keep & towers
    ctx.fillStyle = '#2b282b';
    const castleX = 160;
    ctx.fillRect(castleX, 95, 110, 75);
    ctx.fillRect(castleX - 24, 78, 28, 92);
    ctx.fillRect(castleX + 106, 78, 28, 92);
    // Battlements
    for (let i = 0; i < 6; i += 1) {
      ctx.fillRect(castleX + i * 19, 86, 11, 10);
    }
    // Conical roofs
    ctx.fillStyle = '#6c2424';
    ctx.beginPath();
    ctx.moveTo(castleX - 28, 78);
    ctx.lineTo(castleX - 10, 48);
    ctx.lineTo(castleX + 8, 78);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(castleX + 102, 78);
    ctx.lineTo(castleX + 120, 48);
    ctx.lineTo(castleX + 138, 78);
    ctx.closePath();
    ctx.fill();

    // Fluttering castle banner
    const wave = this.reducedMotion ? 0 : Math.sin(state.time * 4) * 3;
    ctx.fillStyle = '#e5b74d';
    ctx.beginPath();
    ctx.moveTo(castleX + 55, 62);
    ctx.lineTo(castleX + 82, 66 + wave);
    ctx.lineTo(castleX + 55, 72);
    ctx.closePath();
    ctx.fill();
  }

  drawGalleryAndCrowd(state) {
    const { ctx, width } = this;

    // Pavilion tents along the back wall
    const tentColors = [
      ['#8c2424', '#f2dfba'],
      ['#274f7d', '#e5b74d'],
      ['#2b5d3e', '#f2dfba'],
      ['#6a2835', '#e5b74d'],
    ];
    for (let i = 0; i < 8; i += 1) {
      const tx = 20 + i * 138;
      const [c1, c2] = tentColors[i % tentColors.length];
      ctx.fillStyle = c1;
      ctx.beginPath();
      ctx.moveTo(tx, 195);
      ctx.lineTo(tx + 58, 146);
      ctx.lineTo(tx + 116, 195);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = c2;
      ctx.beginPath();
      ctx.moveTo(tx + 28, 195);
      ctx.lineTo(tx + 58, 146);
      ctx.lineTo(tx + 88, 195);
      ctx.closePath();
      ctx.fill();

      // Pennant pole
      const flutter = this.reducedMotion ? 0 : Math.sin(state.time * 5 + i) * 3;
      ctx.strokeStyle = '#d7b87a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(tx + 58, 146);
      ctx.lineTo(tx + 58, 126);
      ctx.stroke();

      ctx.fillStyle = c1;
      ctx.beginPath();
      ctx.moveTo(tx + 58, 126);
      ctx.lineTo(tx + 84, 131 + flutter);
      ctx.lineTo(tx + 58, 137);
      ctx.closePath();
      ctx.fill();
    }

    // Wooden stands
    ctx.fillStyle = '#3a291c';
    ctx.fillRect(0, 195, width, 46);
    ctx.fillStyle = '#533b28';
    ctx.fillRect(0, 232, width, 10);

    // Crowd heads & shoulders (cheering bounce)
    const excitement = state.crowdCheer > 0 ? 5 : 1.2;
    for (let i = 0; i < 44; i += 1) {
      const cx = 18 + i * 25.5;
      const bob = this.reducedMotion ? 0 : Math.abs(Math.sin(state.time * 6 + i * 1.7)) * excitement;
      const tunicHue = (i * 47) % 360;
      ctx.fillStyle = `hsl(${tunicHue} 32% 34%)`;
      ctx.beginPath();
      ctx.arc(cx, 224 - bob, 9, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = '#d7b18e';
      ctx.beginPath();
      ctx.arc(cx, 211 - bob, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawListsGround(state) {
    const { ctx, width, height } = this;
    // Packed tournament earth
    const ground = ctx.createLinearGradient(0, 240, 0, height);
    ground.addColorStop(0, '#856542');
    ground.addColorStop(0.35, '#765737');
    ground.addColorStop(1, '#4c3621');
    ctx.fillStyle = ground;
    ctx.fillRect(0, 240, width, height - 240);

    // Subtle hoof track streaks
    ctx.fillStyle = 'rgba(44, 29, 17, 0.25)';
    for (let i = 0; i < 24; i += 1) {
      const x = ((i * 97 - state.scroll * 0.15) % width + width) % width;
      ctx.fillRect(x, 272 + (i % 3) * 8, 24, 2);
      ctx.fillRect((x + 40) % width, 355 + (i % 4) * 10, 28, 3);
    }

    // Grass verge at very bottom
    ctx.fillStyle = '#334d28';
    ctx.fillRect(0, height - 18, width, 18);
  }

  drawTiltBarrier(state) {
    const { ctx, width } = this;
    const barrierY = 296;

    // Barrier posts
    ctx.fillStyle = '#5c4128';
    for (let x = 28; x < width; x += 82) {
      ctx.fillRect(x - 4, barrierY - 24, 8, 40);
    }

    // Main wooden tilt rail
    ctx.fillStyle = '#9b7449';
    ctx.fillRect(0, barrierY - 14, width, 16);
    ctx.fillStyle = '#6f4e2e';
    ctx.fillRect(0, barrierY - 2, width, 5);

    // Draped tournament cloth panels on the tilt rail
    for (let x = 36; x < width - 40; x += 164) {
      ctx.fillStyle = '#7e2222';
      ctx.fillRect(x, barrierY - 13, 62, 18);
      ctx.strokeStyle = '#e2b653';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x + 2, barrierY - 11, 58, 14);
    }

    // Highlight danger if player aims too low into barrier
    if (state.phase === 'charge' && state.player.aimY > 0.72) {
      ctx.fillStyle = 'rgba(235, 75, 55, 0.25)';
      ctx.fillRect(0, barrierY - 18, width, 24);
    }
  }

  drawKnight(k, dir, time, isPlayer) {
    const { ctx } = this;
    ctx.save();
    ctx.translate(k.x, k.y);
    ctx.scale(dir, 1);

    // Shadow on sand
    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    ctx.beginPath();
    ctx.ellipse(0, 42, 56, 11, 0, 0, Math.PI * 2);
    ctx.fill();

    const stride = k.speed > 0.05 ? Math.sin(k.gallopPhase) : 0;
    const strideOpp = k.speed > 0.05 ? Math.cos(k.gallopPhase) : 0;
    const bounce = k.speed > 0.05 ? Math.abs(Math.sin(k.gallopPhase)) * -5 : 0;

    ctx.translate(0, bounce);

    // Horse body
    const horseColor = k.horseColor || '#5e3c23';
    // Rear legs
    this.drawHorseLeg(ctx, -30, 8, strideOpp * 18, horseColor);
    this.drawHorseLeg(ctx, -20, 8, -stride * 16, horseColor);
    // Front legs
    this.drawHorseLeg(ctx, 24, 8, -strideOpp * 20, horseColor);
    this.drawHorseLeg(ctx, 32, 8, stride * 18, horseColor);

    // Flowing tail
    ctx.strokeStyle = '#1f1712';
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-44, -12);
    ctx.quadraticCurveTo(-64, -8 + stride * 6, -74, 8 - stride * 4);
    ctx.stroke();

    // Torso of destrier
    ctx.fillStyle = horseColor;
    ctx.beginPath();
    ctx.ellipse(0, -4, 46, 20, 0, 0, Math.PI * 2);
    ctx.fill();

    // Cloth Barding / Caparison (if steed tier >= 1 or opponent)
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

    // Horse neck & head
    ctx.fillStyle = horseColor;
    ctx.beginPath();
    ctx.moveTo(26, -10);
    ctx.lineTo(44, -44);
    ctx.lineTo(64, -36);
    ctx.lineTo(58, -22);
    ctx.lineTo(40, 4);
    ctx.closePath();
    ctx.fill();

    // Chamfron (armored horse head plate at tier >= 2)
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

    // Saddle
    ctx.fillStyle = '#382214';
    ctx.fillRect(-16, -27, 26, 10);

    // Rider (can tumble backward if unhorsed)
    ctx.save();
    ctx.translate(k.riderOffsetX || 0, (k.riderOffsetY || 0) - 24);
    ctx.rotate(k.riderTilt || 0);

    // Stirrup & armored leg
    ctx.fillStyle = k.armorTier >= 2 ? '#aeb8c4' : '#6c737c';
    ctx.fillRect(-8, -2, 12, 22);

    // Surcoat & Torso
    ctx.fillStyle = k.primaryColor;
    ctx.beginPath();
    ctx.roundRect(-14, -34, 24, 34, 5);
    ctx.fill();

    // Breastplate highlight
    ctx.fillStyle = k.armorTier >= 3 ? '#e2bd5e' : (k.armorTier >= 1 ? '#b7c0cc' : '#7b848f');
    ctx.beginPath();
    ctx.roundRect(-10, -32, 18, 22, 4);
    ctx.fill();

    // Helm (varies by armorTier)
    const helmColor = k.armorTier >= 3 ? '#dfbb5d' : (k.armorTier >= 1 ? '#c6cfd9' : '#8d959e');
    ctx.fillStyle = helmColor;
    ctx.beginPath();
    ctx.arc(0, -44, 11.5, 0, Math.PI * 2);
    ctx.fill();

    // Visor slit
    ctx.fillStyle = '#181412';
    ctx.fillRect(3, -47, 9, 3);

    // Helm plume
    ctx.fillStyle = k.secondaryColor;
    ctx.beginPath();
    ctx.moveTo(-4, -55);
    ctx.quadraticCurveTo(-18, -66, -28, -52 + stride * 2);
    ctx.quadraticCurveTo(-16, -54, -4, -50);
    ctx.closePath();
    ctx.fill();

    // Shield (Guard High lifts shield to protect helm; Guard Mid covers torso/shield)
    const shieldY = k.guard === 'high' ? -38 : -22;
    const shieldX = 11;
    ctx.save();
    ctx.translate(shieldX, shieldY);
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

    // Lance (pivots according to aimY, or snapped if shattered!)
    if (!k.unhorsed) {
      ctx.save();
      ctx.translate(-2, -18);
      const aimAngle = k.aimY * 0.24; // radians tilt up/down
      ctx.rotate(aimAngle);

      const lanceLength = k.lanceBroken ? 48 : 148;
      const shaftColor = k.lanceTier >= 3
        ? '#d9ae48'
        : (k.lanceTier === 2 ? '#b98f58' : '#a87a46');

      // Vamplate (hand guard cone)
      ctx.fillStyle = '#b9c2cc';
      ctx.beginPath();
      ctx.moveTo(14, -8);
      ctx.lineTo(26, 0);
      ctx.lineTo(14, 8);
      ctx.closePath();
      ctx.fill();

      // Shaft
      ctx.fillStyle = shaftColor;
      ctx.beginPath();
      ctx.moveTo(-18, -4.5);
      ctx.lineTo(lanceLength, k.lanceBroken ? -3 : -1.8);
      ctx.lineTo(lanceLength, k.lanceBroken ? 3 : 1.8);
      ctx.lineTo(-18, 4.5);
      ctx.closePath();
      ctx.fill();

      if (!k.lanceBroken) {
        // Coronal steel tip
        ctx.fillStyle = '#dce4ed';
        ctx.beginPath();
        ctx.moveTo(lanceLength, -3.5);
        ctx.lineTo(lanceLength + 12, 0);
        ctx.lineTo(lanceLength, 3.5);
        ctx.closePath();
        ctx.fill();
      } else {
        // Jagged splintered end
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

    ctx.restore(); // end rider
    ctx.restore(); // end knight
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

    // 1. Target reticle on opponent during approach before impact
    if (!state.impactResolved && state.player.x < state.foe.x) {
      const targetX = state.foe.x - 10;
      const helmY = state.foe.y - 68;
      const shieldY = state.foe.y - 44;
      const torsoY = state.foe.y - 26;

      // Subtle guide brackets
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 232, 163, 0.45)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 4]);
      ctx.strokeRect(targetX - 18, helmY - 14, 36, 70);
      ctx.restore();

      // Player's live aim reticle projected onto opponent lane
      const aimOffset = state.effectiveAimY; // -1..+1
      const reticleY = state.foe.y - 44 + aimOffset * 32;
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

      // Zone label
      let zoneText = 'SHIELD';
      if (inFoul) zoneText = 'BARRIER FOUL!';
      else if (reticleY < helmY + 12) zoneText = 'HELM (+2)';
      else if (reticleY > torsoY - 5) zoneText = 'TORSO (+1)';
      else zoneText = 'SHIELD (+1)';

      ctx.font = '800 15px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = 'rgba(18, 13, 10, 0.92)';
      ctx.lineWidth = 4;
      ctx.strokeText(zoneText, targetX, helmY - 22);
      ctx.fillStyle = inFoul ? '#ff7c7c' : '#ffe494';
      ctx.fillText(zoneText, targetX, helmY - 22);
      ctx.restore();
    }

    // 2. Gallop Cadence & Strike Window bar (top-left of canvas)
    const dist = state.foe.x - state.player.x;
    const strikeMax = state.strikeWindowMax || 285;
    const beatMin = state.beatMin ?? 0.34;
    const beatMax = state.beatMax ?? 0.68;
    const inStrikeWindow = !state.impactResolved && dist < strikeMax && dist > 95;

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

    // Rhythm meter bar
    const meterX = 30;
    const meterY = 48;
    const meterW = 276;
    const meterH = 18;
    ctx.fillStyle = '#2b2118';
    ctx.fillRect(meterX, meterY, meterW, meterH);

    // Sweet spot zone in center (scales with Spurs & Destrier perks)
    ctx.fillStyle = inStrikeWindow ? 'rgba(255, 213, 107, 0.6)' : 'rgba(92, 184, 114, 0.5)';
    ctx.fillRect(meterX + meterW * beatMin, meterY, meterW * (beatMax - beatMin), meterH);

    // Moving cadence cursor
    const pulse = (Math.sin(state.cadencePhase) + 1) * 0.5;
    const cursorX = meterX + pulse * (meterW - 8);
    ctx.fillStyle = '#fff5dc';
    ctx.fillRect(cursorX, meterY - 2, 8, meterH + 4);
    ctx.restore();

    // 3. Opponent Guard Telegraph (top-right)
    ctx.save();
    ctx.fillStyle = 'rgba(18, 13, 10, 0.86)';
    ctx.strokeStyle = '#7b6046';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(width - 266, 14, 250, 56, 10);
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
    ctx.fillStyle = state.player.couched ? '#ffd56b' : '#96c2ee';
    ctx.font = '700 13px system-ui, sans-serif';
    ctx.fillText(
      state.player.couched ? 'LANCE COUCHED!' : 'Tap SPUR on green beat',
      width - 28,
      57
    );
    ctx.restore();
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
