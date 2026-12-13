import {
  RANKS,
  MAX_UPGRADE_LEVEL,
  EQUIPMENT_CATALOG,
  OPPONENTS,
  CRESTS,
  PALETTES,
  getRankForRenown,
  getItemUpgradeLevel,
  getUpgradeCost,
  getEffectiveItem,
  getItemBonusPills,
  computeLoadoutStats,
} from './data.js';
import { sound } from './audio.js';
import { JoustRenderer } from './renderer.js';

const STORAGE_KEY = 'royal_tilt_career_v1';

const DEFAULT_SAVE = {
  knightName: 'Sir Rowan',
  crest: 'lion',
  palette: 'azure',
  florins: 0,
  renown: 0,
  unlockedTier: 1,
  beatenTiers: [],
  owned: {
    lance: ['ash'],
    armor: ['mail'],
    shield: ['heater'],
    steed: ['bay'],
    spurs: ['iron_spurs'],
  },
  equipped: {
    lance: 'ash',
    armor: 'mail',
    shield: 'heater',
    steed: 'bay',
    spurs: 'iron_spurs',
  },
  upgrades: {},
  stats: {
    bouts: 0,
    wins: 0,
    brokenLances: 0,
    unhorsings: 0,
  },
  muted: false,
};

function loadSave() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(DEFAULT_SAVE);
    const parsed = JSON.parse(raw);
    return {
      ...structuredClone(DEFAULT_SAVE),
      ...parsed,
      owned: { ...DEFAULT_SAVE.owned, ...(parsed.owned || {}) },
      equipped: { ...DEFAULT_SAVE.equipped, ...(parsed.equipped || {}) },
      upgrades: { ...(parsed.upgrades || {}) },
      stats: { ...DEFAULT_SAVE.stats, ...(parsed.stats || {}) },
    };
  } catch {
    return structuredClone(DEFAULT_SAVE);
  }
}

function persistSave(save) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(save));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

function getEquippedItem(save, category) {
  const list = EQUIPMENT_CATALOG[category].items;
  const id = save.equipped[category];
  return list.find((item) => item.id === id) || list[0];
}

function getPalette(save) {
  return PALETTES.find((p) => p.id === save.palette) || PALETTES[0];
}

class JoustGame {
  constructor() {
    this.save = loadSave();
    sound.setMuted(this.save.muted);

    this.canvas = document.getElementById('joust-canvas');
    this.renderer = new JoustRenderer(this.canvas);
    this.selectedOpponentId = OPPONENTS[Math.min(this.save.unlockedTier - 1, OPPONENTS.length - 1)].id;

    this.keys = new Set();
    this.lastFrame = performance.now();
    this.hoofTimer = 0;

    this.bindElements();
    this.setupDialogFallbacks();
    this.bindEvents();
    this.resetArenaToIdle();
    this.refreshAllUI();

    requestAnimationFrame((t) => this.loop(t));
  }

  bindElements() {
    this.el = {
      srAnnouncer: document.getElementById('sr-announcer'),
      hudRank: document.getElementById('hud-rank'),
      hudRenown: document.getElementById('hud-renown'),
      hudFlorins: document.getElementById('hud-florins'),
      hudPlayerName: document.getElementById('hud-player-name'),
      hudPlayerScore: document.getElementById('hud-player-score'),
      hudPlayerBroken: document.getElementById('hud-player-broken'),
      hudPlayerPoise: document.getElementById('hud-player-poise'),
      hudFoeName: document.getElementById('hud-foe-name'),
      hudFoeScore: document.getElementById('hud-foe-score'),
      hudFoeBroken: document.getElementById('hud-foe-broken'),
      hudFoePoise: document.getElementById('hud-foe-poise'),
      hudTourneyName: document.getElementById('hud-tourney-name'),
      hudPass: document.getElementById('hud-pass'),
      hudPhaseHint: document.getElementById('hud-phase-hint'),
      lobbyOverlay: document.getElementById('lobby-overlay'),
      opponentGrid: document.getElementById('opponent-grid'),
      equippedSummary: document.getElementById('equipped-summary'),
      startBoutBtn: document.getElementById('start-bout-btn'),
      passBanner: document.getElementById('pass-banner'),
      bannerPassTitle: document.getElementById('banner-pass-title'),
      bannerHeadline: document.getElementById('banner-headline'),
      bannerPName: document.getElementById('banner-p-name'),
      bannerPDetail: document.getElementById('banner-p-detail'),
      bannerFName: document.getElementById('banner-f-name'),
      bannerFDetail: document.getElementById('banner-f-detail'),
      nextPassBtn: document.getElementById('next-pass-btn'),
      spurStrikeBtn: document.getElementById('spur-strike-btn'),
      aimSlider: document.getElementById('aim-slider'),
      aimButtons: [...document.querySelectorAll('[data-aim]')],
      guardButtons: [...document.querySelectorAll('[data-guard]')],
      rankNextLabel: document.getElementById('rank-next-label'),
      rankPercentLabel: document.getElementById('rank-percent-label'),
      rankProgress: document.getElementById('rank-progress'),
      careerRecord: document.getElementById('career-record'),
      muteBtn: document.getElementById('mute-btn'),
      muteIcon: document.getElementById('mute-icon'),
      openArmoryBtn: document.getElementById('open-armory-btn'),
      openHeraldryBtn: document.getElementById('open-heraldry-btn'),
      openManualBtn: document.getElementById('open-manual-btn'),
      armoryDialog: document.getElementById('armory-dialog'),
      armoryFlorins: document.getElementById('armory-florins'),
      armoryLoadoutSummary: document.getElementById('armory-loadout-summary'),
      armoryContent: document.getElementById('armory-content'),
      heraldryDialog: document.getElementById('heraldry-dialog'),
      heraldryForm: document.getElementById('heraldry-form'),
      knightNameInput: document.getElementById('knight-name-input'),
      crestGrid: document.getElementById('crest-grid'),
      paletteGrid: document.getElementById('palette-grid'),
      manualDialog: document.getElementById('manual-dialog'),
      resetProgressBtn: document.getElementById('reset-progress-btn'),
      boutResultDialog: document.getElementById('bout-result-dialog'),
      resultEyebrow: document.getElementById('result-eyebrow'),
      resultTitle: document.getElementById('result-title'),
      resultScoreboard: document.getElementById('result-scoreboard'),
      resultRewards: document.getElementById('result-rewards'),
      resultArmoryBtn: document.getElementById('result-armory-btn'),
    };
  }

  setupDialogFallbacks() {
    // Progressive enhancement fallback for browsers lacking <dialog closedby="any">
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      const isOutside = (e, dialog) => {
        const r = dialog.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      for (const dialog of document.querySelectorAll('dialog[closedby="any"]')) {
        let pressedOutside = false;
        dialog.addEventListener('pointerdown', (e) => {
          pressedOutside = isOutside(e, dialog);
        });
        dialog.addEventListener('pointerup', (e) => {
          if (pressedOutside && isOutside(e, dialog)) dialog.close();
        });
      }
    }

    for (const dialog of document.querySelectorAll('dialog')) {
      dialog.addEventListener('close', () => {
        dialog.returnValue = '';
      });
    }
  }

  bindEvents() {
    this.el.startBoutBtn.addEventListener('click', () => this.startBout());
    this.el.nextPassBtn.addEventListener('click', () => this.startNextCourse());
    this.el.spurStrikeBtn.addEventListener('click', () => this.handleActionTrigger());

    this.el.aimButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const preset = btn.dataset.aim;
        if (preset === 'helm') this.setPlayerAim(-0.62);
        else if (preset === 'torso') this.setPlayerAim(0.46);
        else this.setPlayerAim(0.0);
      });
    });

    this.el.aimSlider.addEventListener('input', () => {
      this.setPlayerAim(Number(this.el.aimSlider.value) / 100);
    });

    this.el.guardButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.setPlayerGuard(btn.dataset.guard);
      });
    });

    // Canvas mouse hover aim + touch drag-to-aim / tap-to-spur
    let activePointerId = null;
    let pointerStartX = 0;
    let pointerStartY = 0;
    let pointerDragged = false;

    const mapPointerToAim = (clientY) => {
      const rect = this.canvas.getBoundingClientRect();
      const normY = (clientY - rect.top) / rect.height;
      const mapped = ((normY - 0.56) / 0.24) * 0.85;
      this.setPlayerAim(Math.max(-0.92, Math.min(0.88, mapped)));
    };

    this.canvas.addEventListener('pointerdown', (e) => {
      if (e.button === 2 || this.state.phase !== 'charge') return;
      activePointerId = e.pointerId;
      pointerStartX = e.clientX;
      pointerStartY = e.clientY;
      pointerDragged = false;
      this.canvas.setPointerCapture?.(e.pointerId);
      if (e.pointerType !== 'mouse') {
        mapPointerToAim(e.clientY);
      }
    });

    this.canvas.addEventListener('pointermove', (e) => {
      if (this.state.phase !== 'charge') return;
      if (e.pointerType === 'mouse' && activePointerId === null) {
        mapPointerToAim(e.clientY);
        return;
      }
      if (e.pointerId !== activePointerId) return;
      if (Math.hypot(e.clientX - pointerStartX, e.clientY - pointerStartY) > 10) {
        pointerDragged = true;
      }
      mapPointerToAim(e.clientY);
    });

    const endCanvasPointer = (e, shouldTrigger) => {
      if (e.pointerId !== activePointerId) return;
      activePointerId = null;
      if (shouldTrigger && !pointerDragged && this.state.phase === 'charge') {
        this.handleActionTrigger();
      }
    };

    this.canvas.addEventListener('pointerup', (e) => endCanvasPointer(e, true));
    this.canvas.addEventListener('pointercancel', (e) => endCanvasPointer(e, false));

    // Keyboard controls
    window.addEventListener('keydown', (e) => {
      if (document.querySelector('dialog[open]')) return;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) {
        if (this.state.phase === 'charge') {
          e.preventDefault();
        }
      }
      this.keys.add(e.key.toLowerCase());

      if (this.state.phase === 'charge') {
        if (e.key === ' ' && !e.repeat) {
          this.handleActionTrigger();
        } else if (e.key.toLowerCase() === 'a' || e.key === 'ArrowLeft') {
          this.setPlayerGuard('high');
        } else if (e.key.toLowerCase() === 'd' || e.key === 'ArrowRight') {
          this.setPlayerGuard('mid');
        }
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.key.toLowerCase());
    });

    // Header & Modal Triggers
    this.el.muteBtn.addEventListener('click', () => {
      this.save.muted = !this.save.muted;
      sound.setMuted(this.save.muted);
      persistSave(this.save);
      this.updateMuteUI();
    });

    this.el.openArmoryBtn.addEventListener('click', () => {
      this.renderArmory();
      this.el.armoryDialog.showModal();
    });

    this.el.resultArmoryBtn.addEventListener('click', () => {
      this.el.boutResultDialog.close();
      this.renderArmory();
      this.el.armoryDialog.showModal();
    });

    this.el.openHeraldryBtn.addEventListener('click', () => {
      this.renderHeraldryForm();
      this.el.heraldryDialog.showModal();
    });

    this.el.heraldryForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const name = this.el.knightNameInput.value.trim() || 'Sir Rowan';
      const crest = this.el.heraldryForm.querySelector('input[name="crest"]:checked')?.value || 'lion';
      const palette = this.el.heraldryForm.querySelector('input[name="palette"]:checked')?.value || 'azure';
      this.save.knightName = name;
      this.save.crest = crest;
      this.save.palette = palette;
      persistSave(this.save);
      this.syncKnightsAppearance();
      this.refreshAllUI();
      this.el.heraldryDialog.close();
    });

    this.el.openManualBtn.addEventListener('click', () => {
      this.el.manualDialog.showModal();
    });

    this.el.resetProgressBtn.addEventListener('click', () => {
      if (window.confirm('Reset all Florins, Renown, unlocked challengers, and Armory upgrades?')) {
        this.save = structuredClone(DEFAULT_SAVE);
        persistSave(this.save);
        this.selectedOpponentId = OPPONENTS[0].id;
        this.resetArenaToIdle();
        this.refreshAllUI();
        this.el.manualDialog.close();
      }
    });
  }

  haptic(pattern) {
    if (!this.save.muted && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  }

  announce(text) {
    this.el.srAnnouncer.textContent = text;
  }

  getSelectedOpponent() {
    return OPPONENTS.find((o) => o.id === this.selectedOpponentId) || OPPONENTS[0];
  }

  resetArenaToIdle() {
    const opp = this.getSelectedOpponent();
    const palette = getPalette(this.save);
    const loadout = computeLoadoutStats(this.save);
    const { lance, armor, steed } = loadout.items;

    this.state = {
      phase: 'lobby',
      time: 0,
      scroll: 0,
      cadencePhase: 0,
      shake: 0,
      crowdCheer: 0,
      timeScale: 1,
      slowMoTimer: 0,
      postImpactTimer: 0,
      impactResolved: false,
      effectiveAimY: 0,
      strikeWindowMax: 285 + loadout.strikeWindowBonus,
      beatMin: Math.max(0.16, 0.34 - loadout.spurWindowBonus),
      beatMax: Math.min(0.84, 0.68 + loadout.spurWindowBonus),
      courseNumber: 0,
      maxCourses: 3,
      tieBreaker: false,
      courseLog: [],
      particles: [],
      callouts: [],
      player: {
        x: 130,
        y: 326,
        speed: 0,
        gallopPhase: 0,
        aimY: 0,
        guard: 'mid',
        couched: false,
        strikeQuality: 0.85,
        spurCooldown: 0,
        wobbleBoost: 0,
        lanceBroken: false,
        unhorsed: false,
        riderOffsetX: 0,
        riderOffsetY: 0,
        riderTilt: 0,
        score: 0,
        brokenCount: 0,
        poise: loadout.poiseMax,
        poiseMax: loadout.poiseMax,
        primaryColor: palette.primary,
        secondaryColor: palette.secondary,
        horseColor: '#664026',
        crest: this.save.crest,
        lanceTier: lance.tier,
        armorTier: armor.tier,
        steedTier: steed.tier,
      },
      foe: {
        x: 990,
        y: 276,
        speed: 0,
        gallopPhase: 0,
        aimY: 0,
        targetAimY: 0,
        guard: 'mid',
        feinted: false,
        lanceBroken: false,
        unhorsed: false,
        riderOffsetX: 0,
        riderOffsetY: 0,
        riderTilt: 0,
        score: 0,
        brokenCount: 0,
        poise: opp.poiseMax,
        poiseMax: opp.poiseMax,
        primaryColor: opp.colors.primary,
        secondaryColor: opp.colors.secondary,
        horseColor: opp.colors.horse,
        crest: opp.crest,
        lanceTier: Math.min(3, Math.floor(opp.tier / 2) + (opp.tier >= 4 ? 1 : 0)),
        armorTier: Math.min(3, opp.tier - 1),
        steedTier: Math.min(3, Math.floor(opp.tier / 2) + 1),
      },
    };
    this.setPlayerAim(0);
    this.setPlayerGuard('mid');
  }

  syncKnightsAppearance() {
    const palette = getPalette(this.save);
    const loadout = computeLoadoutStats(this.save);
    const { lance, armor, steed } = loadout.items;
    const p = this.state.player;
    p.primaryColor = palette.primary;
    p.secondaryColor = palette.secondary;
    p.crest = this.save.crest;
    p.lanceTier = lance.tier;
    p.armorTier = armor.tier;
    p.steedTier = steed.tier;
    this.state.strikeWindowMax = 285 + loadout.strikeWindowBonus;
    this.state.beatMin = Math.max(0.16, 0.34 - loadout.spurWindowBonus);
    this.state.beatMax = Math.min(0.84, 0.68 + loadout.spurWindowBonus);
    if (this.state.phase === 'lobby') {
      p.poiseMax = loadout.poiseMax;
      p.poise = loadout.poiseMax;
    }
  }

  startBout() {
    this.resetArenaToIdle();
    document.body.classList.add('is-bout-active');
    this.el.lobbyOverlay.hidden = true;
    this.el.passBanner.hidden = true;
    this.state.courseNumber = 0;
    this.state.courseLog = [];
    this.startNextCourse();
  }

  startNextCourse() {
    const opp = this.getSelectedOpponent();
    const loadout = computeLoadoutStats(this.save);

    this.el.passBanner.hidden = true;
    this.state.courseNumber += 1;
    this.state.phase = 'charge';
    this.canvas.classList.add('is-charging');
    this.state.impactResolved = false;
    this.state.timeScale = 1;
    this.state.slowMoTimer = 0;
    this.state.postImpactTimer = 0;
    this.state.shake = 0;
    this.state.crowdCheer = 0;
    this.state.cadencePhase = 0;
    this.state.particles = [];
    this.state.callouts = [];
    this.state.strikeWindowMax = 285 + loadout.strikeWindowBonus;
    this.state.beatMin = Math.max(0.16, 0.34 - loadout.spurWindowBonus);
    this.state.beatMax = Math.min(0.84, 0.68 + loadout.spurWindowBonus);

    const p = this.state.player;
    p.x = 105;
    p.speed = 0.72 * loadout.topSpeed;
    if (this.state.courseNumber > 1 && loadout.coursePoiseRegen > 0 && p.poise < p.poiseMax) {
      p.poise = Math.min(p.poiseMax, p.poise + loadout.coursePoiseRegen);
      this.addCallout(p.x + 20, p.y - 90, `+${loadout.coursePoiseRegen} POISE`, '#9be6ff');
    }
    p.couched = false;
    p.strikeQuality = 0.85;
    p.spurCooldown = 0;
    p.wobbleBoost = 0;
    p.lanceBroken = false;
    p.unhorsed = false;
    p.riderOffsetX = 0;
    p.riderOffsetY = 0;
    p.riderTilt = 0;

    const f = this.state.foe;
    f.x = 1015;
    f.speed = 0.76 * opp.speed;
    f.lanceBroken = false;
    f.unhorsed = false;
    f.riderOffsetX = 0;
    f.riderOffsetY = 0;
    f.riderTilt = 0;
    f.feinted = false;

    // Choose AI target and initial guard for this pass
    const preferred = opp.preferredTargets[(this.state.courseNumber - 1) % opp.preferredTargets.length];
    const targetChoice = Math.random() < 0.7 ? preferred : ['helm', 'shield', 'torso'][Math.floor(Math.random() * 3)];
    f.targetAimY = targetChoice === 'helm' ? -0.6 : targetChoice === 'torso' ? 0.44 : 0.0;
    f.aimY = f.targetAimY;
    f.guard = Math.random() < 0.48 ? 'high' : 'mid';

    sound.playHorn();
    this.updateMatchHUD();
    this.announce(
      `Course ${this.state.courseNumber} begins against ${opp.name}. Challenger guards ${f.guard}.`
    );
  }

  setPlayerAim(val) {
    this.state.player.aimY = Math.max(-0.92, Math.min(0.88, val));
    if (this.el.aimSlider) {
      this.el.aimSlider.value = String(Math.round(this.state.player.aimY * 100));
    }
    const zone = this.state.player.aimY < -0.25 ? 'helm' : this.state.player.aimY > 0.25 ? 'torso' : 'shield';
    this.el.aimButtons.forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.aim === zone);
    });
  }

  setPlayerGuard(guard) {
    this.state.player.guard = guard;
    this.el.guardButtons.forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.guard === guard);
    });
  }

  handleActionTrigger() {
    if (this.state.phase !== 'charge' || this.state.impactResolved) return;
    const p = this.state.player;
    const f = this.state.foe;
    const loadout = computeLoadoutStats(this.save);
    const dist = f.x - p.x;

    // Strike window close to crossing
    if (dist < this.state.strikeWindowMax && dist > 95) {
      if (!p.couched) {
        p.couched = true;
        // Closer to ideal crossing yields higher strike quality
        p.strikeQuality = dist >= 130 && dist <= 235 + loadout.strikeWindowBonus * 0.5 ? 1.14 : 0.96;
        sound.playSpur();
        this.haptic(18);
        this.addCallout(p.x + 25, p.y - 82, 'LANCE COUCHED!', '#ffd56b');
      }
      return;
    }

    // Gallop spur timing
    if (p.spurCooldown > 0) return;
    p.spurCooldown = 0.24;

    const pulse = (Math.sin(this.state.cadencePhase) + 1) * 0.5;
    if (pulse >= this.state.beatMin && pulse <= this.state.beatMax) {
      p.speed = Math.min(1.52 * loadout.topSpeed, p.speed + loadout.spurBoost);
      p.wobbleBoost = Math.max(0, p.wobbleBoost - 0.05);
      sound.playSpur();
      this.haptic(10);
      this.spawnDust(p.x - 24, p.y + 38, 5, '#d5b98e');
      this.addCallout(p.x, p.y - 78, 'CLEAN SPUR!', '#88e39c');
    } else {
      p.speed = Math.min(1.32 * loadout.topSpeed, p.speed + 0.04);
      p.wobbleBoost = Math.min(0.28, p.wobbleBoost + 0.09);
      this.addCallout(p.x, p.y - 78, 'OFF BEAT', '#f0a27a');
    }
  }

  loop(now) {
    const rawDt = Math.min(0.05, (now - this.lastFrame) / 1000);
    this.lastFrame = now;

    this.update(rawDt);
    this.renderer.render(this.state);

    requestAnimationFrame((t) => this.loop(t));
  }

  update(rawDt) {
    const s = this.state;

    // Slow motion decay on impact
    if (s.slowMoTimer > 0) {
      s.slowMoTimer -= rawDt;
      if (s.slowMoTimer <= 0) {
        s.timeScale = 1;
      }
    }

    const dt = rawDt * s.timeScale;
    s.time += dt;
    s.shake = Math.max(0, s.shake - rawDt * 24);
    s.crowdCheer = Math.max(0, s.crowdCheer - rawDt * 1.4);

    this.updateParticles(dt);
    this.updateCallouts(dt);

    if (s.phase !== 'charge' && s.phase !== 'impact') {
      return;
    }

    const p = s.player;
    const f = s.foe;
    const loadout = computeLoadoutStats(this.save);
    const opp = this.getSelectedOpponent();

    // Keyboard continuous aim adjustment
    if (s.phase === 'charge' && !s.impactResolved) {
      let aimDelta = 0;
      if (this.keys.has('w') || this.keys.has('arrowup')) aimDelta -= 1.35 * rawDt;
      if (this.keys.has('s') || this.keys.has('arrowdown')) aimDelta += 1.35 * rawDt;
      if (aimDelta !== 0) {
        this.setPlayerAim(p.aimY + aimDelta);
      }
    }

    p.spurCooldown = Math.max(0, p.spurCooldown - rawDt);
    p.wobbleBoost = Math.max(0, p.wobbleBoost - rawDt * 0.16);

    // Cadence oscillation & gentle natural acceleration
    s.cadencePhase += rawDt * (5.2 + p.speed * 1.4);
    if (!s.impactResolved) {
      p.speed = Math.min(1.22 * loadout.topSpeed, Math.max(p.speed, 0.82 * loadout.topSpeed) + dt * 0.14);
      f.speed = Math.min(1.26 * opp.speed, f.speed + dt * 0.16);
    }

    // Mirror beat & strike window feedback onto the action button for thumb play
    const distNow = f.x - p.x;
    const inStrike = s.phase === 'charge' && !s.impactResolved && distNow < s.strikeWindowMax && distNow > 95;
    const pulseNow = (Math.sin(s.cadencePhase) + 1) * 0.5;
    const inBeat = s.phase === 'charge' && !s.impactResolved && !inStrike && pulseNow >= s.beatMin && pulseNow <= s.beatMax;
    this.el.spurStrikeBtn.classList.toggle('is-strike-window', inStrike && !p.couched);
    this.el.spurStrikeBtn.classList.toggle('is-beat', inBeat);
    if (p.couched && !s.impactResolved) {
      this.el.spurStrikeBtn.textContent = 'Lance Couched!';
    } else if (inStrike) {
      this.el.spurStrikeBtn.textContent = 'STRIKE NOW! — Couch Lance';
    } else {
      this.el.spurStrikeBtn.textContent = 'Spur & Couch Lance';
    }

    // Effective aim with subtle horse gallop sway
    const swayAmp = (0.14 / (loadout.steadiness * loadout.precision)) + p.wobbleBoost;
    s.effectiveAimY = Math.max(
      -0.95,
      Math.min(0.92, p.aimY + Math.sin(s.time * 7.5) * swayAmp)
    );

    // AI feint at mid-range for higher-tier opponents
    const dist = f.x - p.x;
    if (!s.impactResolved && !f.feinted && opp.tier >= 3 && dist < 440) {
      f.feinted = true;
      if (Math.random() < opp.skill * 0.65) {
        f.guard = p.aimY < -0.25 ? 'high' : 'mid';
      }
      if (opp.tier >= 4 && Math.random() < 0.5) {
        f.targetAimY = Math.random() < 0.5 ? -0.6 : 0.0;
      }
    }
    f.aimY += (f.targetAimY - f.aimY) * Math.min(1, dt * 6);

    // Advance horses horizontally
    const pxPerSec = 250;
    p.x += p.speed * pxPerSec * dt;
    f.x -= f.speed * pxPerSec * dt;
    s.scroll += (p.speed + f.speed) * 100 * dt;

    p.gallopPhase += p.speed * 12 * dt;
    f.gallopPhase += f.speed * 12 * dt;

    // Periodic hoofbeats & dust
    this.hoofTimer -= dt;
    if (this.hoofTimer <= 0 && !s.impactResolved) {
      this.hoofTimer = 0.22;
      sound.playHoof();
      this.spawnDust(p.x - 28, p.y + 38, 2, '#9e7d53');
      this.spawnDust(f.x + 28, f.y + 38, 2, '#9e7d53');
    }

    // Unhorsed rider tumble physics
    if (p.unhorsed) {
      p.riderOffsetX -= 95 * dt;
      p.riderOffsetY += 65 * dt;
      p.riderTilt -= 2.8 * dt;
    }
    if (f.unhorsed) {
      f.riderOffsetX -= 95 * dt;
      f.riderOffsetY += 65 * dt;
      f.riderTilt -= 2.8 * dt;
    }

    // Check impact crossing!
    if (!s.impactResolved && f.x - p.x <= 122) {
      this.resolveImpact();
    }

    // Post-impact ride-out
    if (s.impactResolved) {
      s.postImpactTimer += rawDt;
      if (s.postImpactTimer >= 1.55) {
        this.finishCourse();
      }
    }
  }

  evaluateStrike({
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
    skill,
  }) {
    if (aim > 0.72) {
      return {
        zone: 'foul',
        points: -1,
        shattered: false,
        poiseDamage: 0,
        label: 'Barrier Foul (-1 pt)',
      };
    }

    // Determine target zone
    let zone = 'shield';
    if (aim < -0.25) zone = 'helm';
    else if (aim > 0.25) zone = 'torso';

    // Miss check if poorly aligned or low skill
    const missChance = Math.max(0.03, 0.22 - skill * 0.16);
    if (Math.random() < missChance) {
      return {
        zone: 'miss',
        points: 0,
        shattered: false,
        poiseDamage: 0,
        label: 'Lance Missed Wide (0 pts)',
      };
    }

    const guarded =
      (defenderGuard === 'high' && zone === 'helm') ||
      (defenderGuard === 'mid' && (zone === 'shield' || zone === 'torso'));

    const basePoints = zone === 'helm' ? 2 : 1;
    const guardMitigation = guarded ? defenderGuardPower : 0;

    // Shatter probability: higher when couched cleanly, fast, strong lance, and unguarded!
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
              0.9,
              rawShatter *
                (1 - guardMitigation * 0.65) *
                (1 - defenderArmorResist * 0.35) *
                (1 - defenderShatterReduce)
            )
          );
    const shattered = Math.random() < shatterChance;

    const totalPoints = basePoints + (shattered ? 2 : 0);
    const basePoiseDmg = (zone === 'helm' ? 42 : 30) * power * speed * couchedQuality * (shattered ? 1.25 : 1.0);
    const poiseDamage = Math.round(basePoiseDmg * (1 - guardMitigation * 0.72) * (1 - defenderArmorResist));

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

  resolveImpact() {
    const s = this.state;
    s.impactResolved = true;
    s.phase = 'impact';
    this.canvas.classList.remove('is-charging');
    this.el.spurStrikeBtn.classList.remove('is-strike-window', 'is-beat');
    this.el.spurStrikeBtn.textContent = 'Spur & Couch Lance';
    s.timeScale = 0.28;
    s.slowMoTimer = 0.65;
    s.shake = 12;
    s.crowdCheer = 2.0;

    const p = s.player;
    const f = s.foe;
    const opp = this.getSelectedOpponent();
    const loadout = computeLoadoutStats(this.save);
    const highSpeedBonus = p.speed * 26 >= 30 ? loadout.highSpeedPowerBonus : 0;

    const pOutcome = this.evaluateStrike({
      aim: s.effectiveAimY,
      speed: p.speed,
      power: loadout.power + highSpeedBonus,
      shatterBonus: loadout.shatterBonus,
      helmShatterBonus: loadout.helmShatterBonus,
      couchedQuality: p.couched ? p.strikeQuality : 0.85,
      defenderGuard: f.guard,
      defenderArmorResist: opp.armorResist,
      defenderGuardPower: opp.guardPower,
      skill: 0.75 + loadout.precision * 0.15,
    });

    const fOutcome = this.evaluateStrike({
      aim: f.aimY,
      speed: f.speed,
      power: opp.power,
      shatterBonus: (opp.tier - 1) * 0.08,
      couchedQuality: 0.92 + opp.skill * 0.14,
      defenderGuard: p.guard,
      defenderArmorResist: loadout.armorResist,
      defenderGuardPower: loadout.guardPower,
      defenderShatterReduce: loadout.enemyShatterReduce,
      defenderGuardBlocksShatter: loadout.guardBlocksShatter,
      skill: opp.skill,
    });

    p.score += pOutcome.points;
    f.score += fOutcome.points;

    if (pOutcome.shattered) {
      p.brokenCount += 1;
      p.lanceBroken = true;
    }
    if (fOutcome.shattered) {
      f.brokenCount += 1;
      f.lanceBroken = true;
    }

    const recoilDmg = fOutcome.guarded && loadout.guardRecoil > 0 ? loadout.guardRecoil : 0;
    if (recoilDmg > 0) {
      pOutcome.label += ` • Counter-Jolt (+${recoilDmg} Poise dmg)`;
    }

    f.poise = Math.max(0, f.poise - pOutcome.poiseDamage - recoilDmg);
    p.poise = Math.max(0, p.poise - fOutcome.poiseDamage);

    // Check Unhorsing!
    if (f.poise <= 0) {
      f.unhorsed = true;
      pOutcome.unhorsed = true;
      pOutcome.points += 3;
      p.score += 3;
      pOutcome.label += ' • UNHORSED! (+3)';
    }
    if (p.poise <= 0) {
      p.unhorsed = true;
      fOutcome.unhorsed = true;
      fOutcome.points += 3;
      f.score += 3;
      fOutcome.label += ' • UNHORSED! (+3)';
    }

    const clashX = (p.x + f.x) * 0.5;
    const clashY = 278;

    // Visual sparks & splinters
    if (pOutcome.zone !== 'miss' && pOutcome.zone !== 'foul') {
      this.spawnSparks(clashX, clashY - 22, 16);
      if (pOutcome.shattered) this.spawnSplinters(clashX, clashY - 20, 18);
    }
    if (fOutcome.zone !== 'miss' && fOutcome.zone !== 'foul') {
      this.spawnSparks(clashX, clashY - 10, 14);
      if (fOutcome.shattered) this.spawnSplinters(clashX, clashY - 10, 16);
    }

    // Floating callouts
    if (pOutcome.unhorsed) {
      this.addCallout(f.x, f.y - 95, 'UNHORSED! +3', '#ffd56b');
    } else if (pOutcome.shattered) {
      this.addCallout(clashX, 188, 'LANCE SHATTERED! +2', '#ffd56b');
    } else if (pOutcome.zone === 'helm') {
      this.addCallout(clashX, 188, 'HELM STRIKE! +2', '#9be6ff');
    } else if (pOutcome.zone === 'foul') {
      this.addCallout(clashX, 240, 'BARRIER FOUL! -1', '#ff7070');
    } else if (pOutcome.zone === 'miss') {
      this.addCallout(clashX, 200, 'WIDE MISS', '#d4c3aa');
    } else {
      this.addCallout(clashX, 195, `${pOutcome.zone.toUpperCase()} HIT +1`, '#e8f4ff');
    }

    sound.playImpact({
      shattered: pOutcome.shattered || fOutcome.shattered,
      hit: pOutcome.zone !== 'miss' || fOutcome.zone !== 'miss',
      foul: pOutcome.zone === 'foul',
    });

    if (pOutcome.unhorsed || pOutcome.shattered || fOutcome.shattered) {
      this.haptic([35, 25, 50]);
    } else if (pOutcome.zone !== 'miss') {
      this.haptic(22);
    }

    s.courseLog.push({
      course: s.courseNumber,
      player: pOutcome,
      foe: fOutcome,
    });

    this.updateMatchHUD();
  }

  finishCourse() {
    const s = this.state;
    const p = s.player;
    const f = s.foe;
    const latest = s.courseLog[s.courseLog.length - 1];

    const someoneUnhorsed = p.unhorsed || f.unhorsed;
    const coursesDone = s.courseNumber >= s.maxCourses;
    const tied = p.score === f.score && p.brokenCount === f.brokenCount;

    if (someoneUnhorsed || (coursesDone && !tied)) {
      this.concludeBout();
      return;
    }

    if (coursesDone && tied && !s.tieBreaker) {
      s.tieBreaker = true;
      s.maxCourses += 1;
    }

    // Show inter-pass summary banner
    s.phase = 'between';
    const opp = this.getSelectedOpponent();
    this.el.bannerPassTitle.textContent = s.tieBreaker
      ? `Course ${s.courseNumber} Complete — Tied! Sudden-Death Next`
      : `Course ${s.courseNumber} of ${s.maxCourses} Complete`;

    let headline = 'A Solid Clash!';
    if (latest.player.shattered && latest.foe.shattered) headline = 'Double Splintered Lances!';
    else if (latest.player.shattered) headline = 'Your Lance Shatters True!';
    else if (latest.player.zone === 'helm') headline = 'Ringing Blow to the Helm!';
    else if (latest.player.zone === 'foul') headline = 'Foul Against the Tilt Barrier!';
    else if (latest.foe.shattered) headline = `${opp.name} Breaks a Lance!`;

    this.el.bannerHeadline.textContent = headline;
    this.el.bannerPName.textContent = `${this.save.knightName} (${p.score} pts)`;
    this.el.bannerPDetail.textContent = latest.player.label;
    this.el.bannerFName.textContent = `${opp.name} (${f.score} pts)`;
    this.el.bannerFDetail.textContent = latest.foe.label;
    this.el.nextPassBtn.textContent = s.tieBreaker ? 'Ride Course of Honor' : 'Ride Next Course';
    this.el.passBanner.hidden = false;
    this.el.nextPassBtn.focus();
  }

  concludeBout() {
    const s = this.state;
    const p = s.player;
    const f = s.foe;
    const opp = this.getSelectedOpponent();

    s.phase = 'finished';

    // Determine winner: unhorsing overrides points, otherwise higher points, then broken lances
    let playerWon = false;
    if (f.unhorsed && !p.unhorsed) playerWon = true;
    else if (p.unhorsed && !f.unhorsed) playerWon = false;
    else if (p.score !== f.score) playerWon = p.score > f.score;
    else playerWon = p.brokenCount >= f.brokenCount;

    const prevRank = getRankForRenown(this.save.renown).current;

    // Calculate rewards (with Spurs/Favor & Lance perks)
    const loadout = computeLoadoutStats(this.save);
    const baseFlorins = playerWon ? opp.rewardFlorins : Math.round(opp.rewardFlorins * 0.35);
    const bonusFlorins = p.brokenCount * (15 + loadout.brokenLanceGold) + (f.unhorsed ? 40 : 0);
    const totalFlorins = Math.round((baseFlorins + bonusFlorins) * loadout.florinMult);

    const baseRenown = playerWon ? opp.rewardRenown : Math.round(opp.rewardRenown * 0.3);
    const bonusRenown = p.brokenCount * 12 + Math.max(0, p.score) * 5;
    const totalRenown = Math.round((baseRenown + bonusRenown) * loadout.renownMult);

    this.save.florins += totalFlorins;
    this.save.renown += totalRenown;
    this.save.stats.bouts += 1;
    if (playerWon) {
      this.save.stats.wins += 1;
      if (!this.save.beatenTiers.includes(opp.tier)) {
        this.save.beatenTiers.push(opp.tier);
      }
      if (opp.tier >= this.save.unlockedTier && opp.tier < OPPONENTS.length) {
        this.save.unlockedTier = opp.tier + 1;
      }
      sound.playVictory();
    }
    this.save.stats.brokenLances += p.brokenCount;
    if (f.unhorsed) this.save.stats.unhorsings += 1;

    persistSave(this.save);
    const newRank = getRankForRenown(this.save.renown).current;
    const rankedUp = newRank.id !== prevRank.id;

    // Populate result modal
    this.el.resultEyebrow.textContent = opp.tourney;
    this.el.resultTitle.textContent = playerWon
      ? (f.unhorsed ? 'Glorious Unhorsing — Victory!' : 'Victory in the Lists!')
      : 'Defeat in the Lists';

    const rows = s.courseLog
      .map(
        (entry) => `
        <tr>
          <td>Course ${entry.course}</td>
          <td>${this.escapeHtml(entry.player.label)} <strong>(${entry.player.points})</strong></td>
          <td>${this.escapeHtml(entry.foe.label)} <strong>(${entry.foe.points})</strong></td>
        </tr>`
      )
      .join('');

    this.el.resultScoreboard.innerHTML = `
      <table class="result-table">
        <caption>Final Cheque: ${this.escapeHtml(this.save.knightName)} ${p.score} &mdash; ${f.score} ${this.escapeHtml(opp.name)}</caption>
        <thead>
          <tr>
            <th scope="col">Course</th>
            <th scope="col">${this.escapeHtml(this.save.knightName)} (${p.brokenCount} broken)</th>
            <th scope="col">${this.escapeHtml(opp.name)} (${f.brokenCount} broken)</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    `;

    this.el.resultRewards.innerHTML = `
      <div class="reward-box">
        <span>Tournament Purse</span>
        <strong>+${totalFlorins} Florins</strong>
      </div>
      <div class="reward-box">
        <span>Chivalric Renown</span>
        <strong>+${totalRenown} Renown</strong>
      </div>
      ${
        rankedUp
          ? `<div class="reward-box"><span>Rank Promoted!</span><strong>${this.escapeHtml(newRank.title)}</strong></div>`
          : ''
      }
    `;

    // Return to lobby behind modal so player is ready for next bout
    document.body.classList.remove('is-bout-active');
    this.canvas.classList.remove('is-charging');
    this.resetArenaToIdle();
    this.el.lobbyOverlay.hidden = false;
    this.refreshAllUI();
    this.el.boutResultDialog.showModal();
    this.announce(
      `${this.el.resultTitle.textContent} Final score ${p.score} to ${f.score}. Earned ${totalFlorins} Florins and ${totalRenown} Renown.`
    );
  }

  spawnDust(x, y, count, color) {
    for (let i = 0; i < count; i += 1) {
      this.state.particles.push({
        x: x + (Math.random() - 0.5) * 18,
        y: y + (Math.random() - 0.5) * 8,
        vx: (Math.random() - 0.5) * 65,
        vy: -15 - Math.random() * 35,
        size: 3 + Math.random() * 4,
        color,
        life: 0.45 + Math.random() * 0.25,
        maxLife: 0.7,
        shape: 'circle',
      });
    }
  }

  spawnSparks(x, y, count) {
    for (let i = 0; i < count; i += 1) {
      const a = Math.random() * Math.PI * 2;
      const spd = 80 + Math.random() * 190;
      this.state.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 40,
        size: 2.2 + Math.random() * 2.2,
        color: Math.random() < 0.5 ? '#ffe885' : '#ff9d47',
        life: 0.35 + Math.random() * 0.25,
        maxLife: 0.6,
        shape: 'circle',
      });
    }
  }

  spawnSplinters(x, y, count) {
    for (let i = 0; i < count; i += 1) {
      const a = Math.random() * Math.PI * 2;
      const spd = 90 + Math.random() * 220;
      this.state.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 90,
        size: 4 + Math.random() * 5,
        rot: Math.random() * Math.PI,
        vrot: (Math.random() - 0.5) * 14,
        color: Math.random() < 0.5 ? '#cfa063' : '#f1d4a4',
        life: 0.7 + Math.random() * 0.35,
        maxLife: 1.05,
        shape: 'splinter',
      });
    }
  }

  addCallout(x, y, text, color) {
    this.state.callouts.push({ x, y, text, color, life: 1.1 });
  }

  updateParticles(dt) {
    const list = this.state.particles;
    for (let i = list.length - 1; i >= 0; i -= 1) {
      const p = list[i];
      p.life -= dt;
      if (p.life <= 0) {
        list.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 260 * dt;
      if (p.vrot) p.rot += p.vrot * dt;
    }
  }

  updateCallouts(dt) {
    const list = this.state.callouts;
    for (let i = list.length - 1; i >= 0; i -= 1) {
      list[i].life -= dt;
      list[i].y -= 26 * dt;
      if (list[i].life <= 0) list.splice(i, 1);
    }
  }

  refreshAllUI() {
    const { current, next } = getRankForRenown(this.save.renown);
    this.el.hudRank.textContent = current.title;
    this.el.hudRenown.textContent = String(this.save.renown);
    this.el.hudFlorins.textContent = String(this.save.florins);
    this.el.hudPlayerName.textContent = this.save.knightName;

    if (next) {
      const span = next.minRenown - current.minRenown;
      const gained = this.save.renown - current.minRenown;
      const pct = Math.min(100, Math.round((gained / span) * 100));
      this.el.rankNextLabel.textContent = `Next: ${next.title} (${next.minRenown} Renown)`;
      this.el.rankPercentLabel.textContent = `${pct}%`;
      this.el.rankProgress.max = span;
      this.el.rankProgress.value = gained;
    } else {
      this.el.rankNextLabel.textContent = 'Highest Honor Attained — Grand Marshal';
      this.el.rankPercentLabel.textContent = '100%';
      this.el.rankProgress.max = 100;
      this.el.rankProgress.value = 100;
    }

    const st = this.save.stats;
    this.el.careerRecord.textContent = `Bouts: ${st.bouts} • Wins: ${st.wins} • Lances Broken: ${st.brokenLances} • Unhorsings: ${st.unhorsings}`;

    this.updateMuteUI();
    this.renderOpponentGrid();
    this.updateMatchHUD();
  }

  updateMuteUI() {
    this.el.muteBtn.setAttribute('aria-pressed', String(this.save.muted));
    this.el.muteBtn.setAttribute('aria-label', this.save.muted ? 'Unmute sound effects' : 'Mute sound effects');
    this.el.muteIcon.innerHTML = this.save.muted ? '&#128263;' : '&#128266;';
  }

  updateMatchHUD() {
    const opp = this.getSelectedOpponent();
    const p = this.state.player;
    const f = this.state.foe;

    this.el.hudFoeName.textContent = opp.name;
    this.el.hudTourneyName.textContent = opp.tourney;
    this.el.hudPlayerScore.textContent = `${p.score} pts`;
    this.el.hudPlayerBroken.textContent = String(p.brokenCount);
    this.el.hudPlayerPoise.style.width = `${Math.max(0, Math.round((p.poise / p.poiseMax) * 100))}%`;

    this.el.hudFoeScore.textContent = `${f.score} pts`;
    this.el.hudFoeBroken.textContent = String(f.brokenCount);
    this.el.hudFoePoise.style.width = `${Math.max(0, Math.round((f.poise / f.poiseMax) * 100))}%`;

    if (this.state.phase === 'lobby') {
      this.el.hudPass.textContent = 'Ready';
      this.el.hudPhaseHint.textContent = 'Select a challenger and Sound the Horns!';
    } else {
      this.el.hudPass.textContent = this.state.tieBreaker
        ? `Course ${this.state.courseNumber} (Honor)`
        : `Course ${this.state.courseNumber} / ${this.state.maxCourses}`;
      this.el.hudPhaseHint.textContent =
        this.state.phase === 'charge'
          ? 'Aim lance, set guard, tap Space to spur & strike!'
          : 'Impact resolved';
    }
  }

  renderOpponentGrid() {
    const loadout = computeLoadoutStats(this.save);
    const { lance, armor, shield, steed, spurs } = loadout.items;
    const fmt = (item) => `${item.name}${item.level > 1 ? ` +${item.level - 1}` : ''}`;

    this.el.equippedSummary.textContent = `Loadout: ${fmt(lance)} • ${fmt(armor)} • ${fmt(shield)} • ${fmt(steed)} • ${fmt(spurs)} (Force ${Math.round(loadout.power * 100)}%, Poise ${loadout.poiseMax})`;

    this.el.opponentGrid.innerHTML = '';
    for (const opp of OPPONENTS) {
      const unlocked = opp.tier <= this.save.unlockedTier;
      const beaten = this.save.beatenTiers.includes(opp.tier);
      const selected = opp.id === this.selectedOpponentId;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `opponent-card${selected ? ' is-selected' : ''}`;
      btn.disabled = !unlocked;
      btn.setAttribute('role', 'listitem');
      btn.innerHTML = `
        <span class="opp-tier">Tier ${opp.tier} &bull; ${this.escapeHtml(opp.tourney)}</span>
        <strong class="opp-name">${this.escapeHtml(opp.name)}</strong>
        <span class="opp-meta">${this.escapeHtml(opp.blurb)}</span>
        <span class="opp-meta">Purse: ${opp.rewardFlorins} Florins &bull; ${opp.rewardRenown} Renown</span>
        <span class="opp-status ${unlocked ? '' : 'opp-status--locked'}">
          ${!unlocked ? `Beat Tier ${opp.tier - 1} to unlock` : beaten ? 'Champion Defeated' : 'Ready to Challenge'}
        </span>
      `;
      btn.addEventListener('click', () => {
        this.selectedOpponentId = opp.id;
        this.resetArenaToIdle();
        this.refreshAllUI();
      });
      this.el.opponentGrid.appendChild(btn);
    }
  }

  renderArmory() {
    this.el.armoryFlorins.textContent = String(this.save.florins);
    const loadout = computeLoadoutStats(this.save);

    const perksHtml = loadout.perks.length
      ? `<div class="loadout-perks">${loadout.perks
          .map((pk) => `<span class="perk-chip"><strong>${this.escapeHtml(pk.name)}:</strong> ${this.escapeHtml(pk.desc)}</span>`)
          .join('')}</div>`
      : '';

    this.el.armoryLoadoutSummary.innerHTML = `
      <h2 class="loadout-summary-title">Active Knight Bonuses</h2>
      <div class="loadout-stat-grid">
        <div class="loadout-stat-box"><span>Impact Force</span><strong>${Math.round(loadout.power * 100)}%</strong></div>
        <div class="loadout-stat-box"><span>Shatter Bonus</span><strong>+${Math.round(loadout.shatterBonus * 100)}%</strong></div>
        <div class="loadout-stat-box"><span>Max Poise</span><strong>${loadout.poiseMax}</strong></div>
        <div class="loadout-stat-box"><span>Guard Block</span><strong>${Math.round(loadout.guardPower * 100)}%</strong></div>
        <div class="loadout-stat-box"><span>Charge Speed</span><strong>${Math.round(loadout.topSpeed * 100)}%</strong></div>
        <div class="loadout-stat-box"><span>Aim Steadiness</span><strong>${Math.round(loadout.steadiness * loadout.precision * 100)}%</strong></div>
      </div>
      ${perksHtml}
    `;

    this.el.armoryContent.innerHTML = '';

    for (const [catKey, category] of Object.entries(EQUIPMENT_CATALOG)) {
      const section = document.createElement('section');
      section.className = 'armory-category';

      const head = document.createElement('div');
      head.className = 'armory-category-head';
      head.innerHTML = `
        <h2>${this.escapeHtml(category.label)}</h2>
        <span class="cat-upgrade-note">Tempering: ${this.escapeHtml(category.upgradeSummary)}</span>
      `;
      section.appendChild(head);

      const grid = document.createElement('div');
      grid.className = 'armory-items';

      for (const item of category.items) {
        const ownedList = this.save.owned[catKey] || [];
        const owned = ownedList.includes(item.id);
        const equipped = this.save.equipped[catKey] === item.id;
        const level = owned ? getItemUpgradeLevel(this.save, item.id) : 1;
        const eff = getEffectiveItem(catKey, item, level);
        const pills = getItemBonusPills(catKey, eff);
        const upgradeCost = owned ? getUpgradeCost(item, level) : 0;

        const card = document.createElement('div');
        card.className = `armory-card${equipped ? ' is-equipped' : ''}`;
        card.innerHTML = `
          <div class="armory-card-head">
            <h3>${this.escapeHtml(item.name)}</h3>
            ${owned ? `<span class="lv-badge">Lv ${level}/${MAX_UPGRADE_LEVEL}</span>` : ''}
          </div>
          <div class="bonus-pill-list">
            ${pills.map((p) => `<span class="bonus-pill">${this.escapeHtml(p)}</span>`).join('')}
          </div>
          ${
            item.perk
              ? `<p class="perk-badge"><strong>${this.escapeHtml(item.perk.name)}:</strong> ${this.escapeHtml(item.perk.desc)}</p>`
              : ''
          }
          <p class="armory-stat">${this.escapeHtml(item.desc)}</p>
        `;

        const actions = document.createElement('div');
        actions.className = 'armory-card-actions';

        const actionBtn = document.createElement('button');
        actionBtn.type = 'button';
        actionBtn.className = `btn ${equipped ? 'btn-secondary' : 'btn-primary'}`;

        if (equipped) {
          actionBtn.textContent = 'Equipped';
          actionBtn.disabled = true;
        } else if (owned) {
          actionBtn.textContent = 'Equip';
          actionBtn.addEventListener('click', () => {
            this.save.equipped[catKey] = item.id;
            persistSave(this.save);
            this.syncKnightsAppearance();
            this.renderArmory();
            this.refreshAllUI();
          });
        } else {
          actionBtn.textContent = `Buy (${item.cost} Florins)`;
          actionBtn.disabled = this.save.florins < item.cost;
          actionBtn.addEventListener('click', () => {
            if (this.save.florins < item.cost) return;
            this.save.florins -= item.cost;
            if (!this.save.owned[catKey]) this.save.owned[catKey] = [];
            this.save.owned[catKey].push(item.id);
            this.save.equipped[catKey] = item.id;
            this.save.upgrades[item.id] = 1;
            persistSave(this.save);
            this.syncKnightsAppearance();
            this.renderArmory();
            this.refreshAllUI();
          });
        }
        actions.appendChild(actionBtn);

        // Blacksmith Tempering upgrade button for owned items
        if (owned) {
          const temperBtn = document.createElement('button');
          temperBtn.type = 'button';
          temperBtn.className = 'btn btn-temper';
          if (level >= MAX_UPGRADE_LEVEL) {
            temperBtn.textContent = 'Masterwork (Max Lv)';
            temperBtn.disabled = true;
          } else {
            temperBtn.textContent = `Temper to Lv ${level + 1} (${upgradeCost} Fl)`;
            temperBtn.disabled = this.save.florins < upgradeCost;
            temperBtn.addEventListener('click', () => {
              if (this.save.florins < upgradeCost) return;
              this.save.florins -= upgradeCost;
              this.save.upgrades[item.id] = level + 1;
              persistSave(this.save);
              sound.playSpur();
              this.syncKnightsAppearance();
              this.renderArmory();
              this.refreshAllUI();
            });
          }
          actions.appendChild(temperBtn);
        }

        card.appendChild(actions);
        grid.appendChild(card);
      }

      section.appendChild(grid);
      this.el.armoryContent.appendChild(section);
    }
  }

  renderHeraldryForm() {
    this.el.knightNameInput.value = this.save.knightName;

    this.el.crestGrid.innerHTML = CRESTS.map(
      (c) => `
      <label class="choice-chip">
        <input type="radio" name="crest" value="${c.id}" ${this.save.crest === c.id ? 'checked' : ''}>
        <span>${this.escapeHtml(c.name)}</span>
      </label>`
    ).join('');

    this.el.paletteGrid.innerHTML = PALETTES.map(
      (pal) => `
      <label class="choice-chip">
        <input type="radio" name="palette" value="${pal.id}" ${this.save.palette === pal.id ? 'checked' : ''}>
        <span class="swatch" style="background: linear-gradient(135deg, ${pal.primary} 55%, ${pal.secondary} 55%);"></span>
        <span>${this.escapeHtml(pal.name)}</span>
      </label>`
    ).join('');
  }

  escapeHtml(str) {
    return String(str)
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#39;');
  }
}

new JoustGame();
