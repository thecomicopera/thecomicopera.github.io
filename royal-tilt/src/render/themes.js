// Pluggable arena backdrop, crowd, ground, tilt barrier, and atmosphere themes

const medievalTheme = {
  drawSkyAndBackdrop(ctx, width, state, reducedMotion) {
    const sky = ctx.createLinearGradient(0, 0, 0, 225);
    sky.addColorStop(0, '#2a3d5f');
    sky.addColorStop(0.55, '#686b82');
    sky.addColorStop(1, '#d79e63');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, width, 225);

    ctx.fillStyle = 'rgba(255, 221, 148, 0.24)';
    ctx.beginPath();
    ctx.arc(width * 0.78, 72, 46, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffe5a3';
    ctx.beginPath();
    ctx.arc(width * 0.78, 72, 22, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#384239';
    ctx.beginPath();
    ctx.moveTo(0, 175);
    ctx.quadraticCurveTo(220, 128, 460, 165);
    ctx.quadraticCurveTo(750, 130, 1120, 168);
    ctx.lineTo(1120, 225);
    ctx.lineTo(0, 225);
    ctx.closePath();
    ctx.fill();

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

const alpineTheme = {
  drawSkyAndBackdrop(ctx, width, state, reducedMotion) {
    const sky = ctx.createLinearGradient(0, 0, 0, 225);
    sky.addColorStop(0, '#141e2e');
    sky.addColorStop(0.55, '#2b3e54');
    sky.addColorStop(1, '#586e82');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, width, 225);

    // Jagged alpine peaks
    ctx.fillStyle = '#243242';
    ctx.beginPath();
    ctx.moveTo(0, 210);
    ctx.lineTo(130, 72);
    ctx.lineTo(250, 165);
    ctx.lineTo(410, 52);
    ctx.lineTo(560, 155);
    ctx.lineTo(740, 65);
    ctx.lineTo(920, 150);
    ctx.lineTo(1060, 80);
    ctx.lineTo(1120, 140);
    ctx.lineTo(1120, 225);
    ctx.lineTo(0, 225);
    ctx.closePath();
    ctx.fill();

    // Snow caps
    ctx.fillStyle = 'rgba(220, 236, 248, 0.55)';
    for (const [px, py] of [[130, 72], [410, 52], [740, 65], [1060, 80]]) {
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px - 26, py + 34);
      ctx.lineTo(px + 26, py + 34);
      ctx.closePath();
      ctx.fill();
    }

    // Subtle lightning glow during gusts
    if (!reducedMotion && Math.abs(state.gustOffset || 0) > 0.1) {
      ctx.fillStyle = 'rgba(180, 225, 255, 0.14)';
      ctx.fillRect(0, 0, width, 225);
    }
  },

  drawGalleryAndCrowd(ctx, width, state, reducedMotion) {
    // Stone viaduct battlements
    ctx.fillStyle = '#3c4550';
    ctx.fillRect(0, 188, width, 54);
    ctx.fillStyle = '#535f6d';
    for (let x = 0; x < width; x += 48) {
      ctx.fillRect(x, 174, 30, 18);
    }

    // Wind-whipped storm pennants
    for (let i = 0; i < 6; i += 1) {
      const px = 90 + i * 185;
      const whip = reducedMotion ? 0 : Math.sin(state.time * 12 + i) * 5;
      ctx.strokeStyle = '#9aa8b8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(px, 174);
      ctx.lineTo(px, 134);
      ctx.stroke();
      ctx.fillStyle = i % 2 === 0 ? '#2f5f8f' : '#7b2a2a';
      ctx.beginPath();
      ctx.moveTo(px, 134);
      ctx.lineTo(px + 42, 138 + whip);
      ctx.lineTo(px, 146);
      ctx.closePath();
      ctx.fill();
    }

    // Cloaked highland spectators
    const excitement = state.crowdCheer > 0 ? 4 : 1;
    for (let i = 0; i < 36; i += 1) {
      const cx = 24 + i * 31;
      const bob = reducedMotion ? 0 : Math.abs(Math.sin(state.time * 5 + i)) * excitement;
      ctx.fillStyle = i % 2 === 0 ? '#2e4152' : '#4a3d35';
      ctx.beginPath();
      ctx.arc(cx, 224 - bob, 8.5, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = '#c8b29b';
      ctx.beginPath();
      ctx.arc(cx, 212 - bob, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  },

  drawListsGround(ctx, width, height, state) {
    const ground = ctx.createLinearGradient(0, 240, 0, height);
    ground.addColorStop(0, '#5a6169');
    ground.addColorStop(0.5, '#484f57');
    ground.addColorStop(1, '#2c3238');
    ctx.fillStyle = ground;
    ctx.fillRect(0, 240, width, height - 240);

    // Wet cobblestone joints
    ctx.fillStyle = 'rgba(200, 225, 245, 0.14)';
    for (let i = 0; i < 28; i += 1) {
      const x = ((i * 84 - state.scroll * 0.15) % width + width) % width;
      ctx.fillRect(x, 268 + (i % 4) * 34, 32, 2);
    }
  },

  drawTiltBarrier(ctx, width, state) {
    const barrierY = 296;
    ctx.fillStyle = '#38414a';
    for (let x = 28; x < width; x += 82) {
      ctx.fillRect(x - 5, barrierY - 24, 10, 40);
    }
    ctx.fillStyle = '#6f7c8a';
    ctx.fillRect(0, barrierY - 14, width, 16);
    ctx.fillStyle = '#47525e';
    ctx.fillRect(0, barrierY - 2, width, 5);
    if (state.phase === 'charge' && state.effectiveAimY > 0.72) {
      ctx.fillStyle = 'rgba(235, 75, 55, 0.25)';
      ctx.fillRect(0, barrierY - 18, width, 24);
    }
  },

  drawAtmosphere(ctx, width, height, state, reducedMotion) {
    if (reducedMotion) return;
    ctx.save();
    ctx.strokeStyle = 'rgba(186, 222, 255, 0.28)';
    ctx.lineWidth = 1.4;
    const t = state.time * 420;
    for (let i = 0; i < 42; i += 1) {
      const rx = ((i * 73 - t * 1.2) % width + width) % width;
      const ry = ((i * 59 + t) % height + height) % height;
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - 14, ry + 18);
      ctx.stroke();
    }
    ctx.restore();
  },
};

const antarcticaTheme = {
  drawSkyAndBackdrop(ctx, width, state, reducedMotion) {
    const sky = ctx.createLinearGradient(0, 0, 0, 225);
    sky.addColorStop(0, '#091829');
    sky.addColorStop(0.55, '#13354c');
    sky.addColorStop(1, '#4c88a3');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, width, 225);

    // Aurora Australis ribbons
    const shift = reducedMotion ? 0 : Math.sin(state.time * 1.4) * 18;
    const aurora = ctx.createLinearGradient(120, 20, 980, 120);
    aurora.addColorStop(0, 'rgba(64, 245, 190, 0)');
    aurora.addColorStop(0.35, 'rgba(72, 242, 188, 0.28)');
    aurora.addColorStop(0.7, 'rgba(116, 175, 255, 0.24)');
    aurora.addColorStop(1, 'rgba(72, 242, 188, 0)');
    ctx.fillStyle = aurora;
    ctx.beginPath();
    ctx.moveTo(80, 95 + shift * 0.4);
    ctx.quadraticCurveTo(380, 24 - shift, 680, 82 + shift * 0.5);
    ctx.quadraticCurveTo(880, 118 - shift * 0.4, 1060, 46);
    ctx.lineTo(1060, 118);
    ctx.quadraticCurveTo(720, 155, 380, 96);
    ctx.lineTo(80, 140);
    ctx.closePath();
    ctx.fill();

    // Glacial icebergs
    ctx.fillStyle = '#9ecae0';
    ctx.beginPath();
    ctx.moveTo(0, 215);
    ctx.lineTo(110, 115);
    ctx.lineTo(220, 170);
    ctx.lineTo(390, 98);
    ctx.lineTo(540, 185);
    ctx.lineTo(790, 112);
    ctx.lineTo(950, 175);
    ctx.lineTo(1120, 130);
    ctx.lineTo(1120, 225);
    ctx.lineTo(0, 225);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#d4eefc';
    ctx.beginPath();
    ctx.moveTo(390, 98);
    ctx.lineTo(445, 185);
    ctx.lineTo(340, 185);
    ctx.closePath();
    ctx.fill();
  },

  drawGalleryAndCrowd(ctx, width, state, reducedMotion) {
    // Polar expedition tents & snow bank
    ctx.fillStyle = '#c4e0f0';
    ctx.fillRect(0, 196, width, 46);
    for (let i = 0; i < 6; i += 1) {
      const tx = 40 + i * 185;
      ctx.fillStyle = i % 2 === 0 ? '#d4622a' : '#255c82';
      ctx.beginPath();
      ctx.roundRect(tx, 162, 72, 38, [18, 18, 0, 0]);
      ctx.fill();
    }

    const excitement = state.crowdCheer > 0 ? 4 : 1;
    for (let i = 0; i < 34; i += 1) {
      const cx = 24 + i * 32;
      const bob = reducedMotion ? 0 : Math.abs(Math.sin(state.time * 5 + i)) * excitement;
      ctx.fillStyle = i % 2 === 0 ? '#1e425e' : '#8c3b2b';
      ctx.beginPath();
      ctx.arc(cx, 226 - bob, 8.5, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = '#e8f5ff';
      ctx.beginPath();
      ctx.arc(cx, 213 - bob, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
  },

  drawListsGround(ctx, width, height, state) {
    const ice = ctx.createLinearGradient(0, 240, 0, height);
    ice.addColorStop(0, '#9bd0e8');
    ice.addColorStop(0.45, '#72b0cf');
    ice.addColorStop(1, '#3d708c');
    ctx.fillStyle = ice;
    ctx.fillRect(0, 240, width, height - 240);

    // Specular ice sheen streaks
    ctx.fillStyle = 'rgba(235, 250, 255, 0.32)';
    for (let i = 0; i < 22; i += 1) {
      const x = ((i * 105 - state.scroll * 0.18) % width + width) % width;
      ctx.fillRect(x, 266 + (i % 4) * 38, 44, 3);
    }
  },

  drawTiltBarrier(ctx, width, state) {
    const barrierY = 296;
    ctx.fillStyle = '#385c73';
    for (let x = 28; x < width; x += 82) {
      ctx.fillRect(x - 4, barrierY - 24, 8, 40);
    }
    ctx.fillStyle = '#bfe8fa';
    ctx.fillRect(0, barrierY - 14, width, 16);
    ctx.fillStyle = '#6da4bf';
    ctx.fillRect(0, barrierY - 2, width, 5);
    if (state.phase === 'charge' && state.effectiveAimY > 0.72) {
      ctx.fillStyle = 'rgba(235, 75, 55, 0.25)';
      ctx.fillRect(0, barrierY - 18, width, 24);
    }
  },

  drawAtmosphere(ctx, width, height, state, reducedMotion) {
    if (reducedMotion) return;
    ctx.save();
    ctx.fillStyle = 'rgba(240, 252, 255, 0.65)';
    const t = state.time * 130;
    for (let i = 0; i < 48; i += 1) {
      const sx = ((i * 89 - t * 1.4) % width + width) % width;
      const sy = ((i * 61 + t * 0.75) % height + height) % height;
      ctx.beginPath();
      ctx.arc(sx, sy, (i % 3) + 1.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  },
};

const volcanoTheme = {
  drawSkyAndBackdrop(ctx, width, state) {
    const sky = ctx.createLinearGradient(0, 0, 0, 225);
    sky.addColorStop(0, '#170a0a');
    sky.addColorStop(0.5, '#4a1814');
    sky.addColorStop(1, '#c4491d');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, width, 225);

    // Basalt caldera walls
    ctx.fillStyle = '#241414';
    ctx.beginPath();
    ctx.moveTo(0, 225);
    ctx.lineTo(0, 120);
    ctx.lineTo(180, 74);
    ctx.lineTo(350, 155);
    ctx.lineTo(540, 88);
    ctx.lineTo(740, 148);
    ctx.lineTo(940, 66);
    ctx.lineTo(1120, 128);
    ctx.lineTo(1120, 225);
    ctx.closePath();
    ctx.fill();

    // Glowing lava falls
    const pulse = 0.75 + Math.sin(state.time * 4) * 0.2;
    ctx.fillStyle = `rgba(255, 122, 33, ${pulse})`;
    ctx.fillRect(174, 88, 16, 125);
    ctx.fillRect(932, 82, 20, 130);
    ctx.fillStyle = '#ffd166';
    ctx.fillRect(179, 88, 6, 125);
    ctx.fillRect(939, 82, 7, 130);
  },

  drawGalleryAndCrowd(ctx, width, state, reducedMotion) {
    ctx.fillStyle = '#2b1b19';
    ctx.fillRect(0, 194, width, 48);
    ctx.fillStyle = '#472822';
    ctx.fillRect(0, 232, width, 10);

    // Braziers along the rim
    for (let i = 0; i < 7; i += 1) {
      const bx = 65 + i * 165;
      const flicker = reducedMotion ? 0 : Math.sin(state.time * 10 + i) * 3;
      ctx.fillStyle = '#ff6d24';
      ctx.beginPath();
      ctx.arc(bx, 186 + flicker * 0.4, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffe082';
      ctx.beginPath();
      ctx.arc(bx, 187, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }

    const excitement = state.crowdCheer > 0 ? 4.5 : 1;
    for (let i = 0; i < 36; i += 1) {
      const cx = 24 + i * 31;
      const bob = reducedMotion ? 0 : Math.abs(Math.sin(state.time * 6 + i)) * excitement;
      ctx.fillStyle = i % 2 === 0 ? '#4d231d' : '#332422';
      ctx.beginPath();
      ctx.arc(cx, 225 - bob, 8.5, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = '#d19b7b';
      ctx.beginPath();
      ctx.arc(cx, 212 - bob, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  },

  drawListsGround(ctx, width, height, state) {
    const ash = ctx.createLinearGradient(0, 240, 0, height);
    ash.addColorStop(0, '#45312c');
    ash.addColorStop(0.5, '#332320');
    ash.addColorStop(1, '#1c1211');
    ctx.fillStyle = ash;
    ctx.fillRect(0, 240, width, height - 240);

    // Glowing magma cracks
    ctx.fillStyle = 'rgba(255, 108, 36, 0.32)';
    for (let i = 0; i < 18; i += 1) {
      const x = ((i * 112 - state.scroll * 0.16) % width + width) % width;
      ctx.fillRect(x, 268 + (i % 4) * 38, 34, 2.5);
    }
  },

  drawTiltBarrier(ctx, width, state) {
    const barrierY = 296;
    ctx.fillStyle = '#241a18';
    for (let x = 28; x < width; x += 82) {
      ctx.fillRect(x - 5, barrierY - 24, 10, 40);
    }
    ctx.fillStyle = '#52342c';
    ctx.fillRect(0, barrierY - 14, width, 16);
    ctx.fillStyle = '#ff6b2b';
    ctx.fillRect(0, barrierY - 4, width, 3);
    if (state.phase === 'charge' && state.effectiveAimY > 0.72) {
      ctx.fillStyle = 'rgba(255, 85, 35, 0.35)';
      ctx.fillRect(0, barrierY - 18, width, 24);
    }
  },

  drawAtmosphere(ctx, width, height, state, reducedMotion) {
    if (reducedMotion) return;
    ctx.save();
    const t = state.time * 95;
    for (let i = 0; i < 36; i += 1) {
      const ex = ((i * 93 + Math.sin(state.time * 2 + i) * 24) % width + width) % width;
      const ey = ((height - ((i * 53 + t) % height)) + height) % height;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 140, 42, 0.7)' : 'rgba(255, 224, 110, 0.65)';
      ctx.beginPath();
      ctx.arc(ex, ey, (i % 2) + 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  },
};

export const ARENA_THEMES = {
  medieval: medievalTheme,
  alpine: alpineTheme,
  antarctica: antarcticaTheme,
  volcano: volcanoTheme,
};

export function getArenaTheme(themeId) {
  return ARENA_THEMES[themeId] || medievalTheme;
}
