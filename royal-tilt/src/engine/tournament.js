import { getTournamentById, TOURNAMENTS } from '../data/tournaments.js';
import { rollDraftChoices } from '../data/powerups.js';

export function startTournamentRun(save, tournamentId) {
  const tourney = getTournamentById(tournamentId);
  if (!tourney.playable || !tourney.opponents.length) {
    return null;
  }
  save.activeRun = {
    tournamentId: tourney.id,
    roundIndex: 0,
    boons: [],
    pendingDraft: [],
    roundResults: [],
  };
  return save.activeRun;
}

export function getActiveTournament(save, selectedTournamentId) {
  if (save.activeRun) {
    return getTournamentById(save.activeRun.tournamentId);
  }
  return getTournamentById(selectedTournamentId);
}

export function getCurrentRoundOpponent(save, selectedTournamentId) {
  const tourney = getActiveTournament(save, selectedTournamentId);
  const idx = save.activeRun ? save.activeRun.roundIndex : 0;
  return tourney.opponents[Math.min(idx, Math.max(0, tourney.opponents.length - 1))] || null;
}

export function recordRoundOutcome(save, { playerWon, playerScore, foeScore, oppName }) {
  if (!save.activeRun) {
    return { tournamentWon: false, eliminated: false, draftOffered: false, tournament: null };
  }

  const tourney = getTournamentById(save.activeRun.tournamentId);
  save.activeRun.roundResults.push({
    round: save.activeRun.roundIndex + 1,
    oppName,
    playerScore,
    foeScore,
    won: playerWon,
  });

  if (!playerWon) {
    save.activeRun = null;
    return { tournamentWon: false, eliminated: true, draftOffered: false, tournament: tourney };
  }

  const isFinalRound = save.activeRun.roundIndex >= tourney.opponents.length - 1;
  if (isFinalRound) {
    if (!save.completedTournaments.includes(tourney.tier)) {
      save.completedTournaments.push(tourney.tier);
    }
    if (tourney.tier >= save.unlockedTournament && tourney.tier < TOURNAMENTS.length) {
      save.unlockedTournament = tourney.tier + 1;
    }
    save.stats.tournamentsWon = (save.stats.tournamentsWon || 0) + 1;
    save.activeRun = null;
    return { tournamentWon: true, eliminated: false, draftOffered: false, tournament: tourney };
  }

  save.activeRun.roundIndex += 1;
  const choices = rollDraftChoices(tourney.tier, save.activeRun.boons, 3);
  save.activeRun.pendingDraft = choices;
  return {
    tournamentWon: false,
    eliminated: false,
    draftOffered: choices.length > 0,
    tournament: tourney,
  };
}

export function pickDraftBoon(save, boonId) {
  if (!save.activeRun || !Array.isArray(save.activeRun.pendingDraft)) return false;
  if (!save.activeRun.pendingDraft.includes(boonId)) return false;
  if (!save.activeRun.boons.includes(boonId)) {
    save.activeRun.boons.push(boonId);
  }
  save.activeRun.pendingDraft = [];
  return true;
}

export function abandonTournamentRun(save) {
  save.activeRun = null;
}
