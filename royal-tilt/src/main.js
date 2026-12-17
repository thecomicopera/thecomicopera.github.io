import { CRESTS, PALETTES, getRankForRenown } from './data/heraldry.js';
import {
  MAX_UPGRADE_LEVEL,
  EQUIPMENT_CATALOG,
  getItemUpgradeLevel,
  getUpgradeCost,
  getEffectiveItem,
  getItemBonusPills,
  computeLoadoutStats,
} from './data/equipment.js';
import { getArenaById } from './data/arenas.js';
import { TOURNAMENTS, getTournamentById } from './data/tournaments.js';
import { resolveBoonsByIds } from './data/powerups.js';
import { loadSave, persistSave, createDefaultSave } from './storage.js';
import { sound } from './audio.js';
import { JoustRenderer } from './render/renderer.js';
import {
  stepChargePhysics,
  isInStrikeWindow,
  getTimeToImpact,
} from './engine/physics.js';
import { initFoeCourse, updateFoeAI } from './engine/ai.js';
import { evaluateStrike } from './engine/combat.js';
import {
  startTournamentRun,
  getActiveTournament,
  getCurrentRoundOpponent,
  recordRoundOutcome,
  pickDraftBoon,
  abandonTournamentRun,
} from './engine/tournament.js';

function getPalette(save) {
  return PALETTES.find((p) => p.id === save.palette) || PALETTES[0];
}

class JoustGame {
  constructor() {
    this.save = loadSave();
    persistSave(this.save);
    sound.setMuted(this.save.muted);

    this.canvas = document.getElementById('joust-canvas');
    this.renderer = new JoustRenderer(this.canvas);
    this.selectedTournamentId = this.save.activeRun?.tournamentId || TOURNAMENTS[0].id;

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
      lobbyEyebrow: document.getElementById('lobby-eyebrow'),
      lobbyTitle: document.getElementById('lobby-title'),
      tournamentBracketStrip: document.getElementById('tournament-bracket-strip'),
      activeBoonsStrip: document.getElementById('active-boons-strip'),
      opponentGrid: document.getElementById('opponent-grid'),
      equippedSummary: document.getElementById('equipped-summary'),
      startBoutBtn: document.getElementById('start-bout-btn'),
      abandonRunBtn: document.getElementById('abandon-run-btn'),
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
      resultContinueBtn: document.getElementById('result-continue-btn'),
      draftDialog: document.getElementById('draft-dialog'),
      draftEyebrow: document.getElementById('draft-eyebrow'),
      draftGrid: document.getElementById('draft-grid'),
    };
  }

  setupDialogFallbacks() {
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
    this.el.startBoutBtn.addEventListener('click', () => this.handleStartOrContinue());
    this.el.abandonRunBtn.addEventListener('click', () => {
      if (this.save.activeRun && window.confirm('Abandon your current tournament run? Earned Florins and Renown are kept.')) {
        abandonTournamentRun(this.save);
        persistSave(this.save);
        this.resetArenaToIdle();
        this.refreshAllUI();
      }
    });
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
      this.skipNextDraftAutoOpen = true;
      this.el.boutResultDialog.close();
      this.renderArmory();
      this.el.armoryDialog.showModal();
    });

    this.el.boutResultDialog.addEventListener('close', () => {
      if (this.skipNextDraftAutoOpen) {
        this.skipNextDraftAutoOpen = false;
        return;
      }
      if (this.save.activeRun?.pendingDraft?.length) {
        this.openDraftDialog();
      }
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
      if (window.confirm('Reset all Florins, Renown, tournament progress, and Armory upgrades?')) {
        this.save = createDefaultSave();
        persistSave(this.save);
        this.selectedTournamentId = TOURNAMENTS[0].id;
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

  getActiveBoons() {
    return resolveBoonsByIds(this.save.activeRun?.boons || []);
  }

  getLoadout() {
    return computeLoadoutStats(this.save, this.getActiveBoons());
  }

  getCurrentTournament() {
    return getActiveTournament(this.save, this.selectedTournamentId);
  }

  getCurrentOpponent() {
    const opp = getCurrentRoundOpponent(this.save, this.selectedTournamentId);
    return opp || TOURNAMENTS[0].opponents[0];
  }

  resetArenaToIdle() {
    const tourney = this.getCurrentTournament();
    const arena = getArenaById(tourney.arenaId);
    const opp = this.getCurrentOpponent();
    const palette = getPalette(this.save);
    const loadout = this.getLoadout();
    const { lance, armor, steed } = loadout.items;

    this.state = {
      phase: 'lobby',
      arena,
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
      envAimOffset: 0,
      gustOffset: 0,
      superheated: false,
      revealFoeAim: loadout.revealFoeAim,
      inStrikeWindow: false,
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
        hopY: 0,
        speed: 0,
        targetSpeed: 0,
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
        hopY: 0,
        speed: 0,
        targetSpeed: 0,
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
        lanceTier: Math.min(3, Math.floor((opp.round || 1) / 2)),
        armorTier: Math.min(3, Math.floor((opp.round || 1) / 2)),
        steedTier: Math.min(3, Math.floor((opp.round || 1) / 2)),
      },
    };
    this.setPlayerAim(0);
    this.setPlayerGuard('mid');
  }

  syncKnightsAppearance() {
    const palette = getPalette(this.save);
    const loadout = this.getLoadout();
    const { lance, armor, steed } = loadout.items;
    const p = this.state.player;
    p.primaryColor = palette.primary;
    p.secondaryColor = palette.secondary;
    p.crest = this.save.crest;
    p.lanceTier = lance.tier;
    p.armorTier = armor.tier;
    p.steedTier = steed.tier;
    this.state.beatMin = Math.max(0.16, 0.34 - loadout.spurWindowBonus);
    this.state.beatMax = Math.min(0.84, 0.68 + loadout.spurWindowBonus);
    if (this.state.phase === 'lobby') {
      p.poiseMax = loadout.poiseMax;
      p.poise = loadout.poiseMax;
    }
  }

  handleStartOrContinue() {
    if (this.save.activeRun?.pendingDraft?.length) {
      this.openDraftDialog();
      return;
    }
    if (!this.save.activeRun) {
      const tourney = getTournamentById(this.selectedTournamentId);
      if (!tourney.playable) return;
      startTournamentRun(this.save, tourney.id);
      persistSave(this.save);
    }
    this.startBout();
  }

  openDraftDialog() {
    const run = this.save.activeRun;
    if (!run || !run.pendingDraft?.length) return;
    const tourney = getTournamentById(run.tournamentId);
    const choices = resolveBoonsByIds(run.pendingDraft);
    this.el.draftEyebrow.textContent = `${tourney.name} • Prepare for Round ${run.roundIndex + 1}`;
    this.el.draftGrid.innerHTML = '';

    for (const boon of choices) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'draft-card';
      btn.innerHTML = `
        <span class="draft-tag">${this.escapeHtml(boon.tag || 'Boon')}</span>
        <strong>${this.escapeHtml(boon.name)}</strong>
        <p>${this.escapeHtml(boon.desc)}</p>
        <span class="btn btn-primary">Claim Boon</span>
      `;
      btn.addEventListener('click', () => {
        if (pickDraftBoon(this.save, boon.id)) {
          persistSave(this.save);
          sound.playSpur();
          this.el.draftDialog.close();
          this.resetArenaToIdle();
          this.refreshAllUI();
        }
      });
      this.el.draftGrid.appendChild(btn);
    }

    this.el.draftDialog.showModal();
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
    const opp = this.getCurrentOpponent();
    const loadout = this.getLoadout();

    this.el.passBanner.hidden = true;
    this.state.courseNumber += 1;
    this.state.phase = 'charge';
    this.canvas.classList.add('is-charging');
    this.state.impactResolved = false;
    this.state.inStrikeWindow = false;
    this.state.gustOffset = 0;
    this.state.superheated = false;
    this.state.revealFoeAim = loadout.revealFoeAim;
    this.state.timeScale = 1;
    this.state.slowMoTimer = 0;
    this.state.postImpactTimer = 0;
    this.state.shake = 0;
    this.state.crowdCheer = 0;
    this.state.cadencePhase = 0;
    this.state.particles = [];
    this.state.callouts = [];
    this.state.beatMin = Math.max(0.16, 0.34 - loadout.spurWindowBonus);
    this.state.beatMax = Math.min(0.84, 0.68 + loadout.spurWindowBonus);

    const p = this.state.player;
    p.x = 105;
    p.hopY = 0;
    p.speed = 0.72 * loadout.topSpeed;
    p.targetSpeed = p.speed;
    if (this.state.courseNumber > 1 && loadout.coursePoiseRegen > 0 && p.poise < p.poiseMax) {
      p.poise = Math.min(p.poiseMax, p.poise + loadout.coursePoiseRegen);
      this.addCallout(p.x + 20, p.y - 90, `+${loadout.coursePoiseRegen} POISE`, '#9be6ff');
    }
    p.couched = false;
    p.firstSpurUsed = false;
    p.strikeQuality = 0.85;
    p.spurCooldown = 0;
    p.wobbleBoost = 0;
    p.lanceBroken = false;
    p.unhorsed = false;
    p.riderOffsetX = 0;
    p.riderOffsetY = 0;
    p.riderTilt = 0;

    initFoeCourse(this.state.foe, opp, this.state.courseNumber);

    sound.playHorn();
    this.updateMatchHUD();
    this.announce(
      `Round ${opp.round}, Course ${this.state.courseNumber} begins against ${opp.name}. Challenger guards ${this.state.foe.guard}.`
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
    const loadout = this.getLoadout();

    // Time-to-impact Strike Window
    if (isInStrikeWindow(this.state, loadout.strikeWindowSec)) {
      if (!p.couched) {
        const ttc = getTimeToImpact(p, f);
        p.couched = true;
        p.strikeQuality = ttc >= 0.1 && ttc <= 0.34 ? 1.14 : 0.96;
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
      const isOpeningBurst = loadout.openingSpur && !p.firstSpurUsed;
      const boost = isOpeningBurst ? loadout.spurBoost * 2 : loadout.spurBoost;
      p.firstSpurUsed = true;
      p.targetSpeed = Math.min(1.56 * loadout.topSpeed, p.targetSpeed + boost);
      p.wobbleBoost = Math.max(0, p.wobbleBoost - 0.05);
      sound.playSpur();
      this.haptic(10);
      this.spawnDust(p.x - 24, p.y + 38, isOpeningBurst ? 9 : 5, '#d5b98e');
      this.addCallout(
        p.x,
        p.y - 78,
        isOpeningBurst ? 'OPENING BURST!' : 'CLEAN SPUR!',
        isOpeningBurst ? '#ffd56b' : '#88e39c'
      );
    } else {
      p.targetSpeed = Math.min(1.32 * loadout.topSpeed, p.targetSpeed + 0.04);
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
    const loadout = this.getLoadout();
    const opp = this.getCurrentOpponent();

    if (s.phase === 'charge' && !s.impactResolved) {
      let aimDelta = 0;
      if (this.keys.has('w') || this.keys.has('arrowup')) aimDelta -= 1.35 * rawDt;
      if (this.keys.has('s') || this.keys.has('arrowdown')) aimDelta += 1.35 * rawDt;
      if (aimDelta !== 0) {
        this.setPlayerAim(p.aimY + aimDelta);
      }
    }

    const { crossed } = stepChargePhysics(s, loadout, opp, s.arena, rawDt, dt);
    updateFoeAI(s, opp, dt, (x, y, text, color) => this.addCallout(x, y, text, color));

    // Mirror TTC Strike Window & beat onto action button & renderer state
    const inStrike = isInStrikeWindow(s, loadout.strikeWindowSec);
    s.inStrikeWindow = inStrike;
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

    this.hoofTimer -= dt;
    if (this.hoofTimer <= 0 && !s.impactResolved) {
      this.hoofTimer = 0.22;
      sound.playHoof();
      this.spawnDust(p.x - 28, p.y + 38, 2, '#9e7d53');
      this.spawnDust(f.x + 28, f.y + 38, 2, '#9e7d53');
    }

    if (crossed) {
      this.resolveImpact();
    }

    if (s.impactResolved) {
      s.postImpactTimer += rawDt;
      if (s.postImpactTimer >= 1.55) {
        this.finishCourse();
      }
    }
  }

  resolveImpact() {
    const s = this.state;
    s.impactResolved = true;
    s.inStrikeWindow = false;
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
    const opp = this.getCurrentOpponent();
    const loadout = this.getLoadout();
    const highSpeedBonus = p.speed * 26 >= 30 ? loadout.highSpeedPowerBonus : 0;
    const couchedBonus = p.couched ? loadout.couchedPowerBonus : 0;
    const superheatShatter = s.superheated ? 0.15 : 0;
    const knockbackMult = s.arena.physics.knockbackMult || 1.0;

    const pOutcome = evaluateStrike({
      aim: s.effectiveAimY,
      speed: p.speed,
      power: loadout.power + highSpeedBonus + couchedBonus,
      shatterBonus: loadout.shatterBonus + superheatShatter,
      helmShatterBonus: loadout.helmShatterBonus,
      couchedQuality: p.couched ? p.strikeQuality : 0.85,
      defenderGuard: f.guard,
      defenderArmorResist: opp.armorResist,
      defenderGuardPower: opp.guardPower,
      knockbackMult,
      skill: 0.75 + loadout.precision * 0.15,
    });

    const fOutcome = evaluateStrike({
      aim: f.aimY,
      speed: f.speed,
      power: opp.power + (f.bullrushActive ? 0.25 : 0),
      shatterBonus: Math.max(0, (opp.round - 1) * 0.06) + (f.moltenActive ? 0.25 : 0),
      couchedQuality: 0.92 + opp.skill * 0.14,
      defenderGuard: p.guard,
      defenderArmorResist: loadout.armorResist,
      defenderGuardPower: loadout.guardPower,
      defenderShatterReduce: loadout.enemyShatterReduce,
      defenderGuardBlocksShatter: loadout.guardBlocksShatter,
      knockbackMult,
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
      pOutcome.label += ` • Counter-Jolt (+${recoilDmg} Poise)`;
    }
    const burnDmg = pOutcome.shattered && loadout.shatterBurnDmg > 0 ? loadout.shatterBurnDmg : 0;
    if (burnDmg > 0) {
      pOutcome.label += ` • Scorch (+${burnDmg} Poise)`;
    }

    f.poise = Math.max(0, f.poise - pOutcome.poiseDamage - recoilDmg - burnDmg);
    p.poise = Math.max(0, p.poise - fOutcome.poiseDamage);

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

    if (pOutcome.zone !== 'miss' && pOutcome.zone !== 'foul') {
      this.spawnSparks(clashX, clashY - 22, 16);
      if (pOutcome.shattered) this.spawnSplinters(clashX, clashY - 20, 18);
    }
    if (fOutcome.zone !== 'miss' && fOutcome.zone !== 'foul') {
      this.spawnSparks(clashX, clashY - 10, 14);
      if (fOutcome.shattered) this.spawnSplinters(clashX, clashY - 10, 16);
    }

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

    s.phase = 'between';
    const opp = this.getCurrentOpponent();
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
    const opp = this.getCurrentOpponent();
    const tourney = this.getCurrentTournament();

    s.phase = 'finished';

    let playerWon = false;
    if (f.unhorsed && !p.unhorsed) playerWon = true;
    else if (p.unhorsed && !f.unhorsed) playerWon = false;
    else if (p.score !== f.score) playerWon = p.score > f.score;
    else playerWon = p.brokenCount >= f.brokenCount;

    const prevRank = getRankForRenown(this.save.renown).current;
    const loadout = this.getLoadout();

    const baseFlorins = playerWon ? opp.rewardFlorins : Math.round(opp.rewardFlorins * 0.35);
    const bonusFlorins = p.brokenCount * (15 + loadout.brokenLanceGold) + (f.unhorsed ? 40 : 0);
    let totalFlorins = Math.round((baseFlorins + bonusFlorins) * loadout.florinMult);

    const baseRenown = playerWon ? opp.rewardRenown : Math.round(opp.rewardRenown * 0.3);
    const bonusRenown = p.brokenCount * 12 + Math.max(0, p.score) * 5;
    let totalRenown = Math.round((baseRenown + bonusRenown) * loadout.renownMult);

    const roundResult = recordRoundOutcome(this.save, {
      playerWon,
      playerScore: p.score,
      foeScore: f.score,
      oppName: opp.name,
    });

    if (roundResult.tournamentWon) {
      totalFlorins += tourney.completionBonusFlorins;
      totalRenown += tourney.completionBonusRenown;
    }

    this.save.florins += totalFlorins;
    this.save.renown += totalRenown;
    this.save.stats.bouts += 1;
    if (playerWon) {
      this.save.stats.wins += 1;
      sound.playVictory();
    }
    this.save.stats.brokenLances += p.brokenCount;
    if (f.unhorsed) this.save.stats.unhorsings += 1;

    persistSave(this.save);
    const newRank = getRankForRenown(this.save.renown).current;
    const rankedUp = newRank.id !== prevRank.id;

    // Populate result modal
    this.el.resultEyebrow.textContent = `${tourney.name} • Round ${opp.round} of ${tourney.opponents.length}`;
    if (roundResult.tournamentWon) {
      this.el.resultTitle.textContent = `Tournament Champion — ${tourney.trophyName}!`;
    } else if (playerWon) {
      this.el.resultTitle.textContent = f.unhorsed
        ? `Round ${opp.round} Cleared — Glorious Unhorsing!`
        : `Round ${opp.round} Victory!`;
    } else {
      this.el.resultTitle.textContent = `Eliminated in Round ${opp.round}`;
    }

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
        roundResult.tournamentWon
          ? `<div class="reward-box"><span>Trophy Won!</span><strong>${this.escapeHtml(tourney.trophyName)}</strong></div>`
          : ''
      }
      ${
        rankedUp
          ? `<div class="reward-box"><span>Rank Promoted!</span><strong>${this.escapeHtml(newRank.title)}</strong></div>`
          : ''
      }
    `;

    if (this.el.resultContinueBtn) {
      if (this.save.activeRun?.pendingDraft?.length) {
        this.el.resultContinueBtn.textContent = `Draft Tourney Boon → Round ${this.save.activeRun.roundIndex + 1}`;
      } else if (this.save.activeRun) {
        this.el.resultContinueBtn.textContent = `Continue to Round ${this.save.activeRun.roundIndex + 1}`;
      } else {
        this.el.resultContinueBtn.textContent = 'Return to Campaign';
      }
    }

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
      this.el.rankNextLabel.textContent = 'Highest Honor Attained — Star-Marshal';
      this.el.rankPercentLabel.textContent = '100%';
      this.el.rankProgress.max = 100;
      this.el.rankProgress.value = 100;
    }

    const st = this.save.stats;
    this.el.careerRecord.textContent = `Tournaments Won: ${st.tournamentsWon || 0} • Bouts: ${st.bouts} • Wins: ${st.wins} • Lances Broken: ${st.brokenLances} • Unhorsings: ${st.unhorsings}`;

    this.updateMuteUI();
    this.renderLobby();
    this.updateMatchHUD();
  }

  updateMuteUI() {
    this.el.muteBtn.setAttribute('aria-pressed', String(this.save.muted));
    this.el.muteBtn.setAttribute('aria-label', this.save.muted ? 'Unmute sound effects' : 'Mute sound effects');
    this.el.muteIcon.innerHTML = this.save.muted ? '&#128263;' : '&#128266;';
  }

  updateMatchHUD() {
    const opp = this.getCurrentOpponent();
    const tourney = this.getCurrentTournament();
    const p = this.state.player;
    const f = this.state.foe;

    this.el.hudFoeName.textContent = opp.isBoss ? `${opp.name} (Boss)` : opp.name;
    this.el.hudTourneyName.textContent = `${tourney.name} • R${opp.round}/${tourney.opponents.length || 6}`;
    this.el.hudPlayerScore.textContent = `${p.score} pts`;
    this.el.hudPlayerBroken.textContent = String(p.brokenCount);
    this.el.hudPlayerPoise.style.width = `${Math.max(0, Math.round((p.poise / p.poiseMax) * 100))}%`;

    this.el.hudFoeScore.textContent = `${f.score} pts`;
    this.el.hudFoeBroken.textContent = String(f.brokenCount);
    this.el.hudFoePoise.style.width = `${Math.max(0, Math.round((f.poise / f.poiseMax) * 100))}%`;

    if (this.state.phase === 'lobby') {
      this.el.hudPass.textContent = this.save.activeRun
        ? `Round ${this.save.activeRun.roundIndex + 1} / ${tourney.opponents.length}`
        : 'Campaign Ready';
      this.el.hudPhaseHint.textContent = this.save.activeRun
        ? `Next Challenger: ${opp.name}`
        : 'Select a Tournament and Sound the Horns!';
    } else {
      this.el.hudPass.textContent = this.state.tieBreaker
        ? `Course ${this.state.courseNumber} (Honor)`
        : `Course ${this.state.courseNumber} / ${this.state.maxCourses}`;
      this.el.hudPhaseHint.textContent =
        this.state.phase === 'charge'
          ? 'Aim lance, set guard, tap Space/Spur on beat!'
          : 'Impact resolved';
    }
  }

  renderLobby() {
    const loadout = this.getLoadout();
    const { lance, armor, shield, steed, spurs } = loadout.items;
    const fmt = (item) => `${item.name}${item.level > 1 ? ` +${item.level - 1}` : ''}`;
    this.el.equippedSummary.textContent = `Loadout: ${fmt(lance)} • ${fmt(armor)} • ${fmt(shield)} • ${fmt(steed)} • ${fmt(spurs)} (Force ${Math.round(loadout.power * 100)}%, Poise ${loadout.poiseMax})`;

    const run = this.save.activeRun;
    this.el.abandonRunBtn.hidden = !run;
    this.el.opponentGrid.innerHTML = '';

    if (run) {
      const tourney = getTournamentById(run.tournamentId);
      const nextOpp = tourney.opponents[run.roundIndex];
      this.el.lobbyEyebrow.textContent = `${tourney.name} — Active Tournament Run`;
      this.el.lobbyTitle.textContent = `Round ${run.roundIndex + 1} of ${tourney.opponents.length}: ${nextOpp.name}`;

      // 6-Round Bracket Strip
      this.el.tournamentBracketStrip.hidden = false;
      this.el.tournamentBracketStrip.innerHTML = tourney.opponents
        .map((o, idx) => {
          const cleared = idx < run.roundIndex;
          const current = idx === run.roundIndex;
          return `
            <div class="bracket-node${cleared ? ' is-cleared' : ''}${current ? ' is-current' : ''}${o.isBoss ? ' is-boss' : ''}">
              <span class="bracket-round">${o.isBoss ? 'R6 BOSS' : `R${o.round}`}</span>
              <strong>${this.escapeHtml(o.name.split(' ').slice(0, 2).join(' '))}</strong>
            </div>
          `;
        })
        .join('');

      // Active Boons Strip
      const activeBoons = resolveBoonsByIds(run.boons);
      if (activeBoons.length) {
        this.el.activeBoonsStrip.hidden = false;
        this.el.activeBoonsStrip.innerHTML = activeBoons
          .map((b) => `<span class="boon-pill">★ ${this.escapeHtml(b.name)}</span>`)
          .join('');
      } else {
        this.el.activeBoonsStrip.hidden = true;
      }

      // Next challenger spotlight card
      const card = document.createElement('div');
      card.className = 'active-round-card';
      card.innerHTML = `
        <div class="active-round-meta">
          <span class="opp-tier">${nextOpp.isBoss ? this.escapeHtml(nextOpp.bossTag) : `Round ${nextOpp.round} • ${this.escapeHtml(nextOpp.title)}`}</span>
          <strong>${this.escapeHtml(nextOpp.name)}</strong>
          <p>${this.escapeHtml(nextOpp.blurb)}</p>
        </div>
        <div class="active-round-stats">
          <span>Poise: <strong>${nextOpp.poiseMax}</strong></span>
          <span>Purse: <strong>${nextOpp.rewardFlorins} Florins</strong></span>
          <span>Renown: <strong>+${nextOpp.rewardRenown}</strong></span>
        </div>
      `;
      this.el.opponentGrid.appendChild(card);

      this.el.startBoutBtn.disabled = false;
      this.el.startBoutBtn.textContent = run.pendingDraft?.length
        ? `Draft Tourney Boon (Round ${run.roundIndex + 1})`
        : `Ride Round ${run.roundIndex + 1} of ${tourney.opponents.length}`;
      return;
    }

    // Campaign Tournament Selector
    this.el.tournamentBracketStrip.hidden = true;
    this.el.activeBoonsStrip.hidden = true;
    this.el.lobbyEyebrow.textContent = 'Multi-Tournament Campaign';
    this.el.lobbyTitle.textContent = 'Select a Tournament Arena';

    for (const tourney of TOURNAMENTS) {
      const arena = getArenaById(tourney.arenaId);
      const unlocked = tourney.tier <= this.save.unlockedTournament;
      const completed = this.save.completedTournaments.includes(tourney.tier);
      const selected = tourney.id === this.selectedTournamentId;
      const canPlay = unlocked && tourney.playable;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `opponent-card${selected ? ' is-selected' : ''}`;
      btn.disabled = !canPlay;
      btn.setAttribute('role', 'listitem');

      let statusText = 'Ready to Enter (6 Rounds)';
      if (!unlocked) statusText = `Win Tier ${tourney.tier - 1} to unlock`;
      else if (!tourney.playable) statusText = tourney.phaseLabel || 'Coming Soon';
      else if (completed) statusText = `Champion • ${tourney.trophyName}`;

      btn.innerHTML = `
        <span class="opp-tier">Tier ${tourney.tier} &bull; ${this.escapeHtml(arena.subtitle)}</span>
        <strong class="opp-name">${this.escapeHtml(tourney.name)}</strong>
        <span class="opp-meta">${this.escapeHtml(arena.modifierSummary)}</span>
        <span class="opp-meta">Champion Bonus: +${tourney.completionBonusFlorins} Fl &bull; +${tourney.completionBonusRenown} Renown</span>
        <span class="opp-status ${canPlay ? '' : 'opp-status--locked'}">${this.escapeHtml(statusText)}</span>
      `;
      btn.addEventListener('click', () => {
        this.selectedTournamentId = tourney.id;
        this.resetArenaToIdle();
        this.refreshAllUI();
      });
      this.el.opponentGrid.appendChild(btn);
    }

    const activeTourney = getTournamentById(this.selectedTournamentId);
    this.el.startBoutBtn.disabled = !activeTourney.playable;
    this.el.startBoutBtn.textContent = activeTourney.playable
      ? `Enter ${activeTourney.name} — Round 1 of 6`
      : `${activeTourney.name} (${activeTourney.phaseLabel})`;
  }

  renderArmory() {
    this.el.armoryFlorins.textContent = String(this.save.florins);
    const loadout = this.getLoadout();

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
        const reqTier = item.requiredTournament || 1;
        const unlocked = owned || this.save.unlockedTournament >= reqTier;
        const level = owned ? getItemUpgradeLevel(this.save, item.id) : 1;
        const eff = getEffectiveItem(catKey, item, level);
        const pills = getItemBonusPills(catKey, eff);
        const upgradeCost = owned ? getUpgradeCost(item, level) : 0;

        const card = document.createElement('div');
        card.className = `armory-card${equipped ? ' is-equipped' : ''}`;
        card.innerHTML = `
          <div class="armory-card-head">
            <h3>${this.escapeHtml(item.name)}</h3>
            ${
              owned
                ? `<span class="lv-badge">Lv ${level}/${MAX_UPGRADE_LEVEL}</span>`
                : !unlocked
                  ? `<span class="tier-lock-badge">Tier ${reqTier}</span>`
                  : ''
            }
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
        } else if (!unlocked) {
          actionBtn.textContent = `Unlock Tier ${reqTier} Tourney`;
          actionBtn.disabled = true;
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
