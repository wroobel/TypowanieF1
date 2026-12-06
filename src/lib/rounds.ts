import { computeStandings, scoreGrandPrix, scoreSprint, type ScoringConfig } from '../scoring';
import type { Prediction, Result, Round } from './types';

export type RoundStatus = 'otwarte' | 'zamknięte' | 'rozliczone';

export function roundStatus(round: Round, results: Result[], now: Date = new Date()): RoundStatus {
  if (results.some((r) => r.round_id === round.id && r.event === 'gp')) return 'rozliczone';
  const sprintOpen = round.sprint_locks_at && new Date(round.sprint_locks_at) > now;
  if (new Date(round.gp_locks_at) > now || sprintOpen) return 'otwarte';
  return 'zamknięte';
}

export const isOpen = (locksAt: string | null | undefined, now: Date = new Date()) =>
  !!locksAt && new Date(locksAt) > now;

export const podiumOf = (r: Result | undefined) => (r ? [r.p1, r.p2, r.p3] : null);

export function findResult(results: Result[], roundId: number, event: 'gp' | 'sprint') {
  return results.find((r) => r.round_id === roundId && r.event === event);
}

export function scoreRoundForPlayer(
  round: Round,
  results: Result[],
  predictions: Prediction[],
  playerId: string,
  config: ScoringConfig,
) {
  const gpPred = predictions.find((p) => p.round_id === round.id && p.player_id === playerId && p.event === 'gp');
  const spPred = predictions.find((p) => p.round_id === round.id && p.player_id === playerId && p.event === 'sprint');
  return {
    gpPred,
    spPred,
    gp: scoreGrandPrix(podiumOf(findResult(results, round.id, 'gp')), gpPred ? [gpPred.p1, gpPred.p2, gpPred.p3] : null, config),
    sprint: round.has_sprint ? scoreSprint(podiumOf(findResult(results, round.id, 'sprint')), spPred?.p1, config) : null,
  };
}

export function seasonStandings(
  rounds: Round[],
  results: Result[],
  predictions: Prediction[],
  playerIds: string[],
  config: ScoringConfig,
) {
  return computeStandings(
    rounds.map((r) => ({
      id: r.id,
      round: r.round,
      gpResult: podiumOf(findResult(results, r.id, 'gp')),
      sprintResult: podiumOf(findResult(results, r.id, 'sprint')),
    })),
    predictions.map((p) => ({ playerId: p.player_id, roundId: p.round_id, event: p.event, picks: [p.p1, p.p2, p.p3] })),
    playerIds,
    config,
  );
}
