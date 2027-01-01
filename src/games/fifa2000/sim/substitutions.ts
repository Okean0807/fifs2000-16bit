/**
 * Замены по правилам сезона 1999/2000: до трёх на команду, удалённого и уже заменённого на поле
 * не вернуть, место удалённого остаётся пустым. Ничего не аллоцирует.
 */
import { EVENT_SUB } from './eventLog';
import type { Footballer } from './footballer';
import { MAX_SUBSTITUTIONS, type MatchState } from './matchState';
import { logMinute } from './rules';

export const SUB_TACTICAL = 0;
export const SUB_INJURY = 1;
const NOTICE_TIME = 4;

export type SubResult = 'ok' | 'noSubs' | 'sentOff' | 'notAvailable' | 'closed';

export function subsLeft(m: MatchState, side: 0 | 1): number {
  return MAX_SUBSTITUTIONS - m.teams[side].substitutions;
}

export function logSubstitution(
  m: MatchState, side: 0 | 1, playerIn: number, playerOut: number, reason: number,
): void {
  m.log.add(EVENT_SUB, logMinute(m), side, playerIn, playerOut, reason);
  m.subOut = playerOut;
  m.subIn = playerIn;
  m.subInjury = reason === SUB_INJURY;
  m.subTimer = NOTICE_TIME;
}

/** Выпускает запасного `next` на место `p` без проверок: их делает вызывающий. */
export function bringOn(m: MatchState, p: Footballer, next: number, reason: number): void {
  const out = p.squadIndex;
  m.replacePlayer(p, next, 2);
  p.freshBody();
  m.teams[p.team].substitutions++;
  logSubstitution(m, p.team, next, out, reason);
}

export function substitute(m: MatchState, pitchIndex: number, squadIndex: number): SubResult {
  if (m.shootout || m.phase === 'fullTime') return 'closed';
  const p = m.players[pitchIndex];
  if (p.sentOff) return 'sentOff';
  if (m.sideOfSquad(squadIndex) !== p.team || m.squadStatus[squadIndex] !== 0) return 'notAvailable';
  if (subsLeft(m, p.team) <= 0) return 'noSubs';
  bringOn(m, p, squadIndex, p.injured ? SUB_INJURY : SUB_TACTICAL);
  return 'ok';
}

export function swapPositions(m: MatchState, a: number, b: number): SubResult {
  if (m.shootout || m.phase === 'fullTime') return 'closed';
  const first = m.players[a];
  const second = m.players[b];
  if (first.sentOff || second.sentOff) return 'sentOff';
  if (first.team !== second.team || a === b) return 'notAvailable';
  first.swapPersona(second);
  // Недоигранный эпизод не должен записать гол или пас на чужое имя.
  m.assist = m.passer = -1;
  m.shotTimer = 0;
  return 'ok';
}
