import { PITCH_CX, PITCH_CY } from '../core/constants';
import { CUE_OUTRAGE } from './cues';
import { EVENT_CARD, EVENT_INJURY } from './eventLog';
import { bringOn, logSubstitution, SUB_INJURY, SUB_TACTICAL } from './substitutions';
import type { Footballer } from './footballer';
import { inOwnBox } from './keeper';
import type { MatchState } from './matchState';

/** Судейство: фолы, карточки, травмы, офсайд. Каждое правило подчиняется своему флагу `MatchRules`. */

const FOUL_PAUSE = 1.3;
const CARD_PAUSE = 2;
const OFFSIDE_PAUSE = 1;
/** Меньше семи игроков команда остаться не может: дальше судья карточек не даёт. */
const MIN_PLAYERS = 7;

/** Коды `EventLog.detail` для карточек. */
export const CARD_YELLOW = 0;
export const CARD_SECOND_YELLOW = 1;
export const CARD_RED = 2;

/** Минута для протокола: 45+2 записывается как 45. */
export function logMinute(m: MatchState): number {
  const limit = m.period === 1 ? 45 : m.period === 2 ? 90 : m.period === 3 ? 105 : 120;
  return Math.min(limit, Math.floor(m.minute) + 1);
}

/**
 * Грубая игра. `severity` 0..1: касание — около 0.3, подкат сзади мимо мяча — 0.8 и выше.
 * Возвращает `true`, если судья остановил игру.
 */
export function judgeContact(
  m: MatchState, offender: Footballer, victim: Footballer, severity: number,
): boolean {
  if (m.phase !== 'play' || m.shootout) return false;
  const whistle = m.rules.fouls && m.rng.chance(m.tune.strictness + severity * 0.35);
  // Травма зависит от силы столкновения, а не от свистка.
  const hurt =
    m.rules.injuries && severity > 0.5 && m.rng.chance((severity - 0.4) * 0.45 * m.tune.injuries);
  if (whistle) {
    const team = m.teams[offender.team];
    const penalty = inOwnBox(team, victim.x, victim.y);
    const denied = deniesChance(m, offender, victim);
    const side: 0 | 1 = offender.team === 0 ? 1 : 0;
    const x = penalty ? team.ownGoalX : victim.x;
    m.award(
      penalty ? 'penalty' : 'freeKick', side, x, victim.y, 'foul', FOUL_PAUSE,
      penalty ? 'PENALTY!' : 'FOUL',
    );
    m.ball.stop();
    if (m.rules.cards) showCard(m, offender, severity, denied);
    // Свист трибун — за грубость или карточку.
    if (m.cardIndex >= 0 || severity > 0.6) m.cues.push(CUE_OUTRAGE, victim.x, severity);
  }
  if (hurt) injure(m, victim, severity);
  return whistle;
}

/** Сорвал выход к воротам: между жертвой и воротами не было полевых. */
function deniesChance(m: MatchState, offender: Footballer, victim: Footballer): boolean {
  const team = m.teams[offender.team];
  const depth = (victim.x - team.ownGoalX) * team.dir;
  if (depth > PITCH_CX * 0.6 || Math.abs(victim.y - PITCH_CY) > 200) return false;
  for (let i = team.first + 1; i < team.first + 11; i++) {
    const d = m.players[i];
    if (i === offender.index || d.sentOff) continue;
    if ((victim.x - d.x) * team.dir > 5 && Math.abs(d.y - victim.y) < 130) return false;
  }
  return true;
}

function showCard(m: MatchState, p: Footballer, severity: number, denied: boolean): void {
  const strict = m.tune.cards;
  const red = m.rng.chance((severity > 0.9 ? 0.3 : 0) * strict + (denied ? 0.3 * strict : 0));
  const yellow = red || m.rng.chance((severity - 0.4) * 1.5 * strict + (denied ? 0.5 : 0));
  if (!yellow) return;

  const s = p.squadIndex;
  let code = CARD_YELLOW;
  if (red) code = CARD_RED;
  else if (++m.squadYellow[s] >= 2) code = CARD_SECOND_YELLOW;
  const side = p.team;
  if (code !== CARD_YELLOW && m.activeCount(side) <= MIN_PLAYERS) {
    // Лимит удалений: оставляем предупреждение без удаления.
    m.squadYellow[s] = 1;
    return;
  }
  m.log.add(EVENT_CARD, logMinute(m), side, s, -1, code);
  m.phaseTimer = CARD_PAUSE;
  m.noticePlayer = s;
  m.noticeCard = code === CARD_YELLOW ? 1 : 2;
  m.cardIndex = p.index;
  if (code !== CARD_YELLOW) expel(m, p);
}

function expel(m: MatchState, p: Footballer): void {
  const team = m.teams[p.team];
  if (p.index !== team.first) {
    m.squadFatigue[p.squadIndex] = p.fatigue;
    m.squadStatus[p.squadIndex] = 3;
    p.sendOff();
    return;
  }
  // Удалён вратарь: в ворота встаёт запасной, а если его нет — нападающий; поле покидает последний по схеме.
  let victim = team.first + 10;
  while (victim > team.first + 1 && m.players[victim].sentOff) victim--;
  const sacrificed = m.players[victim];
  const sub = m.findSubstitute(p.team, p.data);
  const next = sub >= 0 ? sub : sacrificed.squadIndex;
  m.squadFatigue[sacrificed.squadIndex] = sacrificed.fatigue;
  m.squadStatus[sacrificed.squadIndex] = 2;
  sacrificed.sendOff();
  m.replacePlayer(p, next, 3);
  if (sub >= 0) {
    team.substitutions++;
    logSubstitution(m, p.team, sub, sacrificed.squadIndex, SUB_TACTICAL);
  }
}

function injure(m: MatchState, p: Footballer, severity: number): void {
  const matches = 1 + Math.floor(m.rng.next() * m.rng.next() * 12 * severity);
  m.log.add(EVENT_INJURY, logMinute(m), p.team, p.squadIndex, -1, matches);
  // Команду человека менять решает он: травмированный доигрывает медленнее, пока его не заменят.
  const sub = p.team === m.humanTeam ? -1 : m.findSubstitute(p.team, p.data);
  if (sub >= 0) {
    // Замена ИИ сразу: остановка на носилки ритм аркады не выдерживает.
    bringOn(m, p, sub, SUB_INJURY);
    return;
  }
  p.injured = true;
  m.subOut = p.squadIndex;
  m.subIn = -1;
  m.subInjury = true;
  m.subTimer = 4;
}

/** Игрок, бывший вне игры в момент паса, дотянулся до мяча. */
export function flagOffside(m: MatchState, p: Footballer): boolean {
  if ((m.offsideMask & (1 << p.index)) === 0) return false;
  m.award('freeKick', p.team === 0 ? 1 : 0, p.x, p.y, 'foul', OFFSIDE_PAUSE, 'OFFSIDE');
  m.ball.stop();
  return true;
}
