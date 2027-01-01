/**
 * Плановые замены ИИ во втором тайме: свежие ноги около 60', затем по усталости и по счёту —
 * усиление атаки, когда команда уступает, и обороны, когда ведёт. Ничего не аллоцирует.
 */
import type { Position } from '../types/contracts';
import type { Footballer } from './footballer';
import type { MatchState } from './matchState';
import { bringOn, SUB_INJURY, SUB_TACTICAL, subsLeft, swapPositions } from './substitutions';

/** Минуты трёх окон; к каждой добавляется до трёх минут по зерну матча. */
const WINDOWS = [60, 68, 76];
const TIRED = 0.3;

export function aiSubstitutions(m: MatchState): void {
  if (m.phase === 'fullTime') return;
  for (let side = 0 as 0 | 1; side < 2; side++) {
    if (side === m.humanTeam) continue;
    const window = m.aiSubWindows[side];
    if (window >= WINDOWS.length) continue;
    if (m.minute < WINDOWS[window] + ((m.request.seed >>> (side * 5 + window * 3)) & 3)) continue;
    m.aiSubWindows[side] = window + 1;
    if (subsLeft(m, side) > 0) decide(m, side, window);
  }
}

function decide(m: MatchState, side: 0 | 1, window: number): void {
  const margin = side === 0 ? m.homeScore - m.awayScore : m.awayScore - m.homeScore;
  for (let i = side * 11; i < side * 11 + 11; i++) {
    const p = m.players[i];
    if (p.injured && !p.sentOff && bring(m, p, p.data.position, SUB_INJURY)) return;
  }
  if (window > 0 && margin < 0) {
    // Уступаем: свежий нападающий вместо самого уставшего полузащитника и третий форвард.
    const out = mostTired(m, side, 'MF', 'DF');
    if (out && bring(m, out, 'FW', SUB_TACTICAL)) {
      reshape(m, side, out, '4-3-3');
      return;
    }
  }
  if (window > 1 && margin > 0) {
    // Ведём: нападающего на защитника и плотнее середина.
    const out = mostTired(m, side, 'FW', 'MF');
    if (out && bring(m, out, 'DF', SUB_TACTICAL)) {
      reshape(m, side, out, '5-3-2');
      return;
    }
  }
  const out = mostTired(m, side, null, null);
  if (out && (window === 0 || out.fatigue > TIRED)) bring(m, out, out.data.position, SUB_TACTICAL);
}

/** Самый уставший полевой заданного амплуа; без усталости — самый невыносливый. */
function mostTired(
  m: MatchState, side: 0 | 1, first: Position | null, second: Position | null,
): Footballer | null {
  let best: Footballer | null = null;
  let score = -1;
  for (let i = side * 11 + 1; i < side * 11 + 11; i++) {
    const p = m.players[i];
    if (p.sentOff || (first !== null && p.data.position !== first && p.data.position !== second)) continue;
    const tired = p.fatigue * 2 + (1 - p.n.sta) * 0.2 + (p.data.position === first ? 0.05 : 0);
    if (tired > score) {
      score = tired;
      best = p;
    }
  }
  return best;
}

function quality(m: MatchState, index: number): number {
  const s = m.squad[index].stats;
  const position = m.squad[index].position;
  if (position === 'GK') return s.ref + s.hnd;
  if (position === 'DF') return s.tac + s.awr;
  if (position === 'MF') return s.pas + s.dri;
  return s.sho + s.spd;
}

/** Лучший свободный запасной амплуа `position` на место `out`. */
function bring(m: MatchState, out: Footballer, position: Position, reason: number): boolean {
  let best = -1;
  for (let i = 0; i < m.squad.length; i++) {
    if (m.squadStatus[i] !== 0 || m.sideOfSquad(i) !== out.team || m.squad[i].position !== position) continue;
    if (best < 0 || quality(m, i) > quality(m, best)) best = i;
  }
  if (best < 0) return false;
  bringOn(m, out, best, reason);
  return true;
}

/** Новая схема; вышедшего ставит на место своего амплуа, если есть с кем поменяться. */
function reshape(m: MatchState, side: 0 | 1, incoming: Footballer, formation: '4-3-3' | '5-3-2'): void {
  m.setFormation(side, formation);
  const wanted = incoming.data.position;
  if (incoming.role === wanted) return;
  for (let i = side * 11 + 1; i < side * 11 + 11; i++) {
    const p = m.players[i];
    if (!p.sentOff && p.role === wanted && p.data.position !== wanted) {
      swapPositions(m, incoming.index, i);
      return;
    }
  }
}
