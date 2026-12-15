// Pluggable arena backdrop, crowd, ground, and tilt barrier themes

const medievalTheme = {
  drawSkyAndBackdrop(ctx, width, state, reducedMotion) {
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
    for (let i = 0; i < 6; i += 1) {
      ctx.fillRect(castleX + i * 19, 86, 11, 10);
    }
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

    const wave = reducedMotion ? 0 : Math.sin(state.time * 4) * 3;
    ctx.fillStyle = '#e5b74d';
    ctx.beginPath();
    ctx.moveTo(castleX + 55, 62);
    ctx.lineTo(castleX + 82, 66 + wave);
    ctx.lineTo(castleX + 55, 72);
    ctx.closePath();
    ctx.fill();
  },

  drawGalleryAndCrowd(ctx, width, state, reducedMotion) {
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

      const flutter = reducedMotion ? 0 : Math.sin(state.time * 5 + i) * 3;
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

    ctx.fillStyle = '#3a291c';
    ctx.fillRect(0, 195, width, 46);
    ctx.fillStyle = '#533b28';
    ctx.fillRect(0, 232, width, 10);

    const excitement = state.crowdCheer > 0 ? 5 : 1.2;
    for (let i = 0; i < 44; i += 1) {
      const cx = 18 + i * 25.5;
      const bob = reducedMotion ? 0 : Math.abs(Math.sin(state.time * 6 + i * 1.7)) * excitement;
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
  },

  drawListsGround(ctx, width, height, state) {
    const ground = ctx.createLinearGradient(0, 240, 0, height);
    ground.addColorStop(0, '#856542');
    ground.addColorStop(0.35, '#765737');
    ground.addColorStop(1, '#4c3621');
    ctx.fillStyle = ground;
    ctx.fillRect(0, 240, width, height - 240);

    ctx.fillStyle = 'rgba(44, 29, 17, 0.25)';
    for (let i = 0; i < 24; i += 1) {
      const x = ((i * 97 - state.scroll * 0.15) % width + width) % width;
      ctx.fillRect(x, 272 + (i % 3) * 8, 24, 2);
      ctx.fillRect((x + 40) % width, 355 + (i % 4) * 10, 28, 3);
    }

    ctx.fillStyle = '#334d28';
    ctx.fillRect(0, height - 18, width, 18);
  },

  drawTiltBarrier(ctx, width, state) {
    const barrierY = 296;
    ctx.fillStyle = '#5c4128';
    for (let x = 28; x < width; x += 82) {
      ctx.fillRect(x - 4, barrierY - 24, 8, 40);
    }

    ctx.fillStyle = '#9b7449';
    ctx.fillRect(0, barrierY - 14, width, 16);
    ctx.fillStyle = '#6f4e2e';
    ctx.fillRect(0, barrierY - 2, width, 5);

    for (let x = 36; x < width - 40; x += 164) {
      ctx.fillStyle = '#7e2222';
      ctx.fillRect(x, barrierY - 13, 62, 18);
      ctx.strokeStyle = '#e2b653';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x + 2, barrierY - 11, 58, 14);
    }

    if (state.phase === 'charge' && state.effectiveAimY > 0.72) {
      ctx.fillStyle = 'rgba(235, 75, 55, 0.25)';
      ctx.fillRect(0, barrierY - 18, width, 24);
    }
  },
};

export const ARENA_THEMES = {
  medieval: medievalTheme,
};

export function getArenaTheme(themeId) {
  return ARENA_THEMES[themeId] || medievalTheme;
}
