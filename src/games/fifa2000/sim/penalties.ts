import type { InputManager } from '../../../console/input';
import { PENALTY_AREA_D, PITCH_CX, PITCH_CY, PITCH_W } from '../core/constants';
import type { Footballer } from './footballer';
import { CUE_WHISTLE } from './cues';
import { penaltyShot } from './kicking';
import { MAX_SHOOTOUT_KICKS, type MatchState } from './matchState';

/**
 * Пенальти в матче и серия. Обе стороны выбирают угол вслепую: крестовина вдоль линии ворот —
 * сторона, к воротам — верх. Бьющий держит и отпускает `C`; вратарь прыгает туда,
 * куда направлена крестовина в момент удара.
 */

const SETTLE_TIME = 0.9;
const HUMAN_LIMIT = 7;
const CHARGE_TIME = 0.75;
const RUN_UP = 24;
const LIVE_TIME = 0.75;
const KICKS_PER_TEAM = 5;
const NEXT_KICK_PAUSE = 1.4;
/** Мяч ещё в игре, но судьба удара уже ясна. */
const DEAD_TIME = 1.5;
const DIVE_TIME = 0.5;

export function preparePenalty(m: MatchState): void {
  const team = m.teams[m.setSide];
  const keeper = (1 - m.setSide) * 11;
  m.aiDelay = 0.7 + 1.1 * m.rng.next();
  m.aimX = team.dir;
  m.aimY = 0;
  for (let i = 0; i < 22; i++) {
    const p = m.players[i];
    p.task = 'setPiece';
    p.markIndex = -1;
    p.thinkTimer = 0.1;
    if (i === keeper) {
      p.targetX = team.targetGoalX - team.dir * 6;
      p.targetY = PITCH_CY;
    } else if (m.shootout) {
      placeAtCentre(m, p);
    } else if (i % 11 === 0) {
      p.targetX = m.teams[p.team].ownGoalX + m.teams[p.team].dir * 60;
      p.targetY = PITCH_CY;
    } else {
      // За штрафной и дугой, соперники вперемешку.
      const spot = ((i % 11) - 1) * 2 + p.team;
      const across = -210 + spot * 22;
      const depth = PENALTY_AREA_D + (Math.abs(across) < 90 ? 48 : 16) + (i % 2) * 12;
      p.targetX = team.targetGoalX - team.dir * depth;
      p.targetY = PITCH_CY + across;
    }
  }
  if (m.humanTeam === m.setSide) m.controlled = m.taker;
  else if (m.humanTeam !== -1) m.controlled = keeper;
}

function placeAtCentre(m: MatchState, p: Footballer): void {
  const side = p.team === 0 ? -1 : 1;
  p.targetX = PITCH_CX - 30 + (p.index % 11 === 0 ? 120 : 0);
  p.targetY = PITCH_CY + side * (20 + (p.index % 11) * 13);
  if (p.index !== m.taker) p.place(p.targetX, p.targetY, 1);
}

export function updatePenalty(
  m: MatchState, input: InputManager, settled: boolean,
): void {
  const taker = m.players[m.taker];
  const team = m.teams[m.setSide];
  const keeper = m.players[(1 - m.setSide) * 11];
  const sx = m.setX - team.dir * RUN_UP;
  if (!m.setReady) {
    if (m.setTimer < SETTLE_TIME || (!settled && m.setTimer < 2.4)) {
      const dx = sx - taker.x;
      const dy = m.setY - taker.y;
      const d = Math.sqrt(dx * dx + dy * dy);
      const k = d < 4 ? 0 : Math.min(1, d / 15) / d;
      taker.moveX = dx * k;
      taker.moveY = dy * k;
      taker.hustle = 1.6;
      return;
    }
    m.setReady = true;
    m.setTimer = 0;
    keeper.place(team.targetGoalX - team.dir * 6, PITCH_CY, -team.dir);
    m.cues.push(CUE_WHISTLE, m.setX, 1);
  }
  taker.place(sx, m.setY, team.dir);

  const human = m.humanTeam === m.setSide;
  if (human && m.setTimer < HUMAN_LIMIT) {
    if (m.charge === 'none') {
      if (input.C.justPressed || input.B.justPressed || input.A.justPressed) {
        m.charge = 'shot';
        m.setTimer = 0;
      }
      return;
    }
    // Шкала растёт от нажатия; отпускание любой кнопки удара — удар.
    m.power = Math.min(1, m.setTimer / CHARGE_TIME);
    if (input.C.down || input.B.down || input.A.down) return;
    const side = Math.abs(input.dirY) > 0.3 ? Math.sign(input.dirY) : 0;
    shoot(m, taker, keeper, side, input.dirX * team.dir > 0.3, m.power, input);
    return;
  }
  if (!human && m.setTimer < m.aiDelay) return;
  const r = m.rng.next();
  const side = r < 0.44 ? -1 : r < 0.88 ? 1 : 0;
  shoot(m, taker, keeper, side, m.rng.chance(0.4), 0.35 + 0.45 * m.rng.next(), input);
}

function shoot(
  m: MatchState, taker: Footballer, keeper: Footballer, side: number, high: boolean, power: number,
  input: InputManager,
): void {
  const team = m.teams[taker.team];
  const defending = m.teams[keeper.team];
  let guess: number;
  let guessHigh: boolean;
  if (m.humanTeam === keeper.team) {
    guess = Math.abs(input.dirY) > 0.3 ? Math.sign(input.dirY) : 0;
    guessHigh = input.dirX * team.dir > 0.3;
  } else {
    // Хороший вратарь чаще читает разбег.
    const read = m.rng.chance(0.1 + 0.28 * keeper.n.ref * defending.skill);
    const r = m.rng.next();
    guess = read ? side : r < 0.38 ? -1 : r < 0.76 ? 1 : 0;
    guessHigh = read ? high : m.rng.chance(0.4);
  }

  m.resumePlay();
  m.offsideExempt = true;
  m.noRetouch = taker.index;
  m.noRetouchTimer = 1.2;
  m.taker = -1;
  m.setTimer = 0;
  m.penaltyTimer = LIVE_TIME;
  m.penaltyHigh = high;
  m.penaltyGuessHigh = guessHigh;
  m.penaltyPower = power;
  // Игрок добегает до мяча в том же шаге: разбег остаётся за кадром замаха.
  taker.place(m.setX - team.dir * 8, m.setY, team.dir);
  penaltyShot(m, taker, side, high, power);
  if (guess !== 0) {
    const t = (Math.abs(team.targetGoalX - m.ball.x) - 6) / Math.max(200, Math.abs(m.ball.vx));
    keeper.startDive(0, (guess * 25) / t, DIVE_TIME);
  }
}

// ───────────────────────── Серия ─────────────────────────

export function startShootout(m: MatchState): void {
  m.shootout = true;
  m.period = 5;
  m.shootoutCount = m.homePens = m.awayPens = 0;
  m.shootoutKicks.fill(0);
  m.shootoutFirst = m.rng.chance(0.5) ? 0 : 1;
  nextKick(m);
}

/** Все удары — в правые ворота: сторона атаки переключается вместе с бьющей командой. */
export function nextKick(m: MatchState): void {
  const side = ((m.shootoutCount + m.shootoutFirst) & 1) as 0 | 1;
  m.teams[side].dir = 1;
  m.teams[1 - side].dir = -1;
  m.award('penalty', side, PITCH_W, PITCH_CY, 'foul', 0, 'PENALTIES');
}

/** Очередной бьющий: по убыванию `sho`, вратарь — последним. */
export function shootoutTaker(m: MatchState): number {
  const first = m.setSide * 11;
  const turn = (m.shootoutCount >> 1) % m.activeCount(m.setSide);
  for (let i = first; i < first + 11; i++) {
    const p = m.players[i];
    if (p.sentOff) continue;
    let rank = 0;
    for (let j = first; j < first + 11; j++) {
      const o = m.players[j];
      if (j === i || o.sentOff) continue;
      if (order(o) > order(p) || (order(o) === order(p) && j < i)) rank++;
    }
    if (rank === turn) return i;
  }
  return first + 10;
}

function order(p: Footballer): number {
  return p.index % 11 === 0 ? -1 : p.n.sho + (p.has('penaltyTaker') ? 0.15 : 0);
}

export function recordKick(m: MatchState, scored: boolean): void {
  const side = ((m.shootoutCount + m.shootoutFirst) & 1) as 0 | 1;
  if (m.shootoutCount < MAX_SHOOTOUT_KICKS) m.shootoutKicks[m.shootoutCount] = scored ? 1 : 2;
  if (scored) {
    if (side === 0) m.homePens++;
    else m.awayPens++;
  }
  m.shootoutCount++;
  m.stopPlay(scored ? 'goal' : 'out', NEXT_KICK_PAUSE, scored ? 'SCORED!' : 'MISSED!');
}

/** Удар решён, если мяч взят, остановился или прошло достаточно времени. */
export function kickIsDead(m: MatchState, sinceKick: number): boolean {
  return m.owner >= 0 || sinceKick > DEAD_TIME;
}

export function shootoutDecided(m: MatchState): boolean {
  const n = m.shootoutCount;
  const firstTaken = (n + 1) >> 1;
  const secondTaken = n >> 1;
  const homeTaken = m.shootoutFirst === 0 ? firstTaken : secondTaken;
  const awayTaken = m.shootoutFirst === 0 ? secondTaken : firstTaken;
  const rounds = Math.max(KICKS_PER_TEAM, firstTaken);
  const homeLeft = rounds - homeTaken;
  const awayLeft = rounds - awayTaken;
  return m.homePens > m.awayPens + awayLeft || m.awayPens > m.homePens + homeLeft;
}
