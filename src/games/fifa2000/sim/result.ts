import type { MatchCardEvent, MatchResult, TeamSide } from '../types/contracts';
import { EVENT_CARD, EVENT_GOAL, EVENT_INJURY, EVENT_SUB } from './eventLog';
import { GOAL_KINDS, type MatchState } from './matchState';
import { SUB_INJURY } from './substitutions';

const CARDS: readonly MatchCardEvent['card'][] = ['yellow', 'secondYellow', 'red'];

/** Собирает `MatchResult` из протокола. Аллоцирует — вызывать один раз после финала. */
export function buildResult(m: MatchState): MatchResult {
  const { log, squad } = m;
  const pens = m.decidedBy === 'penalties';
  const result: MatchResult = {
    matchId: m.request.matchId,
    homeGoals: m.homeScore,
    awayGoals: m.awayScore,
    decidedBy: m.decidedBy,
    homePenalties: pens ? m.homePens : null,
    awayPenalties: pens ? m.awayPens : null,
    goals: [],
    cards: [],
    injuries: [],
    substitutions: [],
    fatigueDelta: {},
  };
  for (let i = 0; i < log.count; i++) {
    const minute = log.minute[i];
    const side: TeamSide = log.side[i] === 0 ? 'home' : 'away';
    const playerId = squad[log.player[i]].id;
    const detail = log.detail[i];
    if (log.kind[i] === EVENT_GOAL) {
      const assist = log.other[i];
      result.goals.push({
        minute, side, scorerId: playerId, assistId: assist < 0 ? null : squad[assist].id, kind: GOAL_KINDS[detail],
      });
    } else if (log.kind[i] === EVENT_CARD) {
      result.cards.push({ minute, side, playerId, card: CARDS[detail] });
    } else if (log.kind[i] === EVENT_INJURY) {
      result.injuries.push({ minute, side, playerId, matchesOut: detail });
    } else if (log.kind[i] === EVENT_SUB) {
      result.substitutions.push({
        minute, side, playerInId: playerId, playerOutId: squad[log.other[i]].id,
        reason: detail === SUB_INJURY ? 'injury' : 'tactical',
      });
    }
  }
  if (m.rules.fatigue) {
    for (let i = 0; i < squad.length; i++) {
      if (m.squadStatus[i] !== 0) result.fatigueDelta[squad[i].id] = Math.round(m.squadFatigue[i] * 1000) / 1000;
    }
  }
  return result;
}
