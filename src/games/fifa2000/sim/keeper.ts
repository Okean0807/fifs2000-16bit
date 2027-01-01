import {
  GOAL_H, GOAL_HALF_W, PENALTY_AREA_D, PENALTY_AREA_HALF_W, PITCH_CY,
} from '../core/constants';
import { CUE_CHANCE, CUE_SAVE } from './cues';
import type { Footballer } from './footballer';
import type { MatchState, TeamState } from './matchState';
import { judgeContact } from './rules';
import { findPass, kickForward, lobTo, passScore, shortPass } from './kicking';

/** Вратарь: позиция, выходы, броски, фиксация или отбитый мяч, ввод в игру. */

const GRAVITY = 300;
/** Ближе этого мяч достаётся без броска. */
const STAND_REACH = 11;
const DIVE_REACH = 17;
const DIVE_TIME = 0.42;
/** Глубина створа, по которой бросок ещё имеет смысл. */
/** Дальше этого от линии на верховой мяч в борьбе не выходит. */
const CLAIM_DEPTH = 48;
const SAVE_MARGIN = 9;
const HOLD_MIN = 1.6;
const HOLD_HUMAN = 3.5;
const HOLD_MAX = 4.5;
/** Вводит мяч, когда соперники отошли хотя бы на столько. */
const CLEAR_SPACE = 85;
const THREAT_SPEED = 170;

export function inOwnBox(team: TeamState, x: number, y: number): boolean {
  const depth = (x - team.ownGoalX) * team.dir;
  return depth > -2 && depth < PENALTY_AREA_D && Math.abs(y - PITCH_CY) < PENALTY_AREA_HALF_W;
}

export function thinkKeeper(m: MatchState, gk: Footballer, dt: number): void {
  const team = m.teams[gk.team];
  const ball = m.ball;
  gk.task = 'keeper';
  if (gk.action === 'hold') {
    distribute(m, gk, team);
    return;
  }
  if (!gk.ready || m.penaltyTimer > 0) return;
  if (m.owner === gk.index) {
    // Мяч в ногах за пределами штрафной — сразу избавиться.
    if (m.humanTeam !== gk.team || gk.carryTime > 1.2) kickOut(m, gk, team);
    return;
  }
  if (reactToShot(m, gk, team, dt)) return;
  if (shouldRush(m, gk, team)) {
    if (m.owner < 0) {
      m.interceptTime(gk);
      goTo(gk, m.predX, m.predY, true);
    } else {
      goTo(gk, ball.x, ball.y, true);
    }
    return;
  }
  holdPosition(gk, team, ball.x, ball.y);
}

/** Стойка на стандарте: на углу — у линии, иначе по биссектрисе. */
export function keeperStance(m: MatchState, gk: Footballer): void {
  const team = m.teams[gk.team];
  if (m.setKind === 'corner' && m.setSide !== gk.team) goTo(gk, team.ownGoalX + team.dir * 12, PITCH_CY, false);
  else holdPosition(gk, team, m.ball.x, m.ball.y);
}

/**
 * Биссектриса угла «штанга — мяч — штанга»: она пересекает линию ворот в точке,
 * делящей створ пропорционально расстояниям до штанг. Вратарь стоит на ней.
 */
function holdPosition(gk: Footballer, team: TeamState, ballX: number, ballY: number): void {
  const gx = team.ownGoalX;
  const dx = ballX - gx;
  const farDy = ballY - (PITCH_CY - GOAL_HALF_W);
  const nearDy = ballY - (PITCH_CY + GOAL_HALF_W);
  const a = Math.sqrt(dx * dx + farDy * farDy);
  const b = Math.sqrt(dx * dx + nearDy * nearDy);
  const lineY = PITCH_CY - GOAL_HALF_W + (2 * GOAL_HALF_W * a) / Math.max(1, a + b);
  const toBallY = ballY - lineY;
  const dist = Math.max(1, Math.sqrt(dx * dx + toBallY * toBallY));
  // Чем лучше `awr`, тем смелее сокращает угол.
  const out = Math.min(dist * 0.4, 10 + Math.min(1, dist / 400) * (22 + 26 * gk.n.awr));
  const depth = Math.max(7, ((dx * team.dir) / dist) * out);
  goTo(gk, gx + team.dir * depth, lineY + (toBallY / dist) * out, dist < 200);
  if (gk.moveX === 0 && gk.moveY === 0) gk.turnTo(dx, toBallY);
}

function goTo(gk: Footballer, x: number, y: number, hurry: boolean): void {
  const dx = x - gk.x;
  const dy = y - gk.y;
  const d = Math.sqrt(dx * dx + dy * dy);
  const k = d < 2 ? 0 : Math.min(1, d / 10) / d;
  gk.moveX = dx * k;
  gk.moveY = dy * k;
  gk.wantsSprint = hurry && d > 25;
}

/** Видит ли вратарь удар в створ; если да — смещается и бросается. */
function reactToShot(m: MatchState, gk: Footballer, team: TeamState, dt: number): boolean {
  const ball = m.ball;
  const closing = -ball.vx * team.dir;
  const gap = (ball.x - gk.x) * team.dir;
  if (m.owner >= 0 || closing < THREAT_SPEED || gap < -4) {
    gk.reactTimer = 0;
    return false;
  }
  const t = Math.max(0, gap) / closing;
  if (t > 1.1) return false;
  const lineT = ((ball.x - team.ownGoalX) * team.dir) / closing;
  const lineY = ball.y + ball.vy * lineT;
  if (Math.abs(lineY - PITCH_CY) > GOAL_HALF_W + SAVE_MARGIN) return false;
  const lineZ = ball.z + ball.vz * lineT - 0.5 * GRAVITY * lineT * lineT;
  if (lineZ > GOAL_H + 8) return false;

  gk.reactTimer += dt;
  const crossY = ball.y + ball.vy * t;
  const off = crossY - gk.y;
  const need = Math.abs(off) - STAND_REACH;
  gk.moveX = 0;
  gk.moveY = 0;
  gk.turnTo(ball.x - gk.x, ball.y - gk.y);
  const delay = 0.28 - 0.2 * gk.n.ref + team.level.keeperDelay + m.tune.keeperDelay + 0.2 * m.shotSting;
  if (gk.reactTimer < Math.max(0.03, delay)) return true;
  // Верхний мяч перелетит вышедшего вратаря: пятится к линии.
  const crossZ = ball.z + ball.vz * t - 0.5 * GRAVITY * t * t;
  const depth = (gk.x - team.ownGoalX) * team.dir;
  // Запас на инерцию, чтобы не закатиться за линию.
  const coast = Math.max(0, -gk.vx * team.dir) * 0.16;
  if (crossZ > 18 && depth - coast > 8) {
    gk.moveX = -team.dir;
    gk.wantsSprint = true;
    if (t > 0.3) {
      gk.moveY = Math.abs(off) > 3 ? Math.sign(off) * 0.5 : 0;
      return true;
    }
  }
  if (need <= 0) return true;
  const maxDive = 115 + 110 * gk.n.ref;
  if (t < DIVE_TIME) {
    const v = Math.min(maxDive, need / Math.max(0.05, t) + 20);
    gk.startDive(0, off < 0 ? -v : v, DIVE_TIME);
  } else {
    gk.moveY = off < 0 ? -1 : 1;
    gk.wantsSprint = true;
  }
  return true;
}

function shouldRush(m: MatchState, gk: Footballer, team: TeamState): boolean {
  const ball = m.ball;
  const depth = (ball.x - team.ownGoalX) * team.dir;
  const possession = m.possession();
  if (gk.team === m.humanTeam && m.callKeeper && possession !== gk.team) return depth < 420;
  if (possession === gk.team) return false;
  if (!inOwnBox(team, ball.x, ball.y)) return false;

  if (m.owner >= 0) {
    // Выход один на один, когда между нападающим и воротами никого.
    const o = m.players[m.owner];
    if (depth > 165) return false;
    for (let i = team.first + 1; i < team.first + 11; i++) {
      const d = m.players[i];
      const ahead = (o.x - d.x) * team.dir;
      if (!d.grounded && ahead > 0 && Math.abs(d.y - o.y) < 40) return false;
    }
    return true;
  }
  // Свободный мяч: выходим, только если успеваем первыми.
  const mine = m.interceptTime(gk);
  // Навес в толпу за вратарской площадью оставляет защитникам.
  const drop = (m.predX - team.ownGoalX) * team.dir;
  if (m.ballLandTime > 0.2 && drop > CLAIM_DEPTH && m.nearestOpponent(gk.team, m.predX, m.predY, false) < 35) {
    return false;
  }
  const rival = m.teams[1 - gk.team].chaser;
  return rival < 0 || mine < m.interceptTime(m.players[rival]) - 0.05;
}

/** Контакт вратаря с мячом. Вызывать после каждого подшага, до проверки гола. */
export function keeperContact(m: MatchState, gk: Footballer): void {
  const team = m.teams[gk.team];
  const ball = m.ball;
  if (gk.touchCooldown > 0 || gk.index === m.noRetouch || !inOwnBox(team, gk.x, gk.y)) return;
  if (gk.action !== 'run' && gk.action !== 'dive') return;
  const diving = gk.action === 'dive';
  const dx = ball.x - gk.x;
  const dy = ball.y - gk.y;
  if (ball.z > GOAL_H + 5) return;

  if (m.owner >= 0) {
    // Бросок в ноги.
    const o = m.players[m.owner];
    if (o.team === gk.team || m.protectTimer > 0 || dx * dx + dy * dy > 15 * 15) return;
    gk.touchCooldown = 0.35;
    if (m.rng.chance(0.45 + 0.5 * (gk.n.hnd - o.n.dri) + (o.action === 'skill' ? -0.25 : 0.1))) {
      o.stumble(0.4);
      o.touchCooldown = 0.5;
      hold(m, gk);
    } else {
      gk.stumble(0.4);
      // Не достал мяч и снёс нападающего.
      if (m.rng.chance(0.16) && judgeContact(m, gk, o, 0.35 + 0.2 * m.rng.next())) o.knockDown(0.7);
    }
    return;
  }

  const reach = diving ? DIVE_REACH : STAND_REACH + 2;
  if (Math.abs(dx) > 8 || Math.abs(dy) > reach) return;
  const speed = Math.sqrt(ball.vx * ball.vx + ball.vy * ball.vy);
  if (speed < THREAT_SPEED) {
    hold(m, gk);
    return;
  }
  gk.touchCooldown = 0.3;
  if (m.penaltyTimer > 0) {
    savePenalty(m, gk, team, dy);
    return;
  }
  // Мощный или крайний мяч может пройти под рукой.
  const stretch = Math.abs(dy) / reach;
  const top = ball.z > 15 ? 0.2 * stretch : 0;
  const miss = (speed - 260) / 520 + 0.3 * stretch + top + m.shotSting - 0.42 * gk.n.ref;
  if (m.rng.chance(Math.min(0.85, Math.max(0.03, miss)))) return;

  const catchChance = 1.15 * gk.n.hnd - (speed - 200) / 420 - (diving ? 0.18 : 0) - 0.15 * stretch;
  if (m.rng.chance(catchChance)) {
    hold(m, gk);
    return;
  }
  if ((stretch > 0.35 || ball.z > 15) && m.rng.chance(0.6)) tipBehind(m, gk, team);
  // Отбил перед собой — возможно добивание.
  else parry(m, gk, team, dy);
}

/** Пенальти: угадан угол — решает ещё и высота. */
function savePenalty(m: MatchState, gk: Footballer, team: TeamState, dy: number): void {
  const sameHeight = m.penaltyHigh === m.penaltyGuessHigh;
  const chance = (sameHeight ? 0.9 : 0.35) * (0.45 + 0.6 * gk.n.ref) - 0.3 * m.penaltyPower;
  if (!m.rng.chance(chance)) return;
  if (m.rng.chance(0.55 * gk.n.hnd)) hold(m, gk);
  else parry(m, gk, team, dy);
}

/** Переводит мяч на угловой: верхний — над перекладиной, крайний — мимо стойки. */
function tipBehind(m: MatchState, gk: Footballer, team: TeamState): void {
  cueSave(m);
  const ball = m.ball;
  const depth = Math.max(1, Math.abs(ball.x - team.ownGoalX));
  const off = ball.y - PITCH_CY;
  if (ball.z > 15) {
    // Поднять мяч выше перекладины раньше, чем он дойдёт до линии.
    m.spill(-team.dir * Math.min(140, depth / 0.16), (off < 0 ? -1 : 1) * 40, 200, gk);
    return;
  }
  const side = off < 0 ? -1 : 1;
  const rest = Math.max(0, GOAL_HALF_W + 12 - Math.abs(off));
  m.spill(-team.dir * Math.min(150, (depth * 240) / (rest + 12)), side * 300, 25, gk);
}

function parry(m: MatchState, gk: Footballer, team: TeamState, dy: number): void {
  cueSave(m);
  const side = dy === 0 ? m.rng.spread() : Math.sign(dy);
  m.spill(team.dir * (60 + 90 * m.rng.next()), side * (40 + 130 * m.rng.next()), 30 + 50 * m.rng.next(), gk);
}

/** Перчатки по мячу; после удара по воротам — ещё и «ах» трибун. Вызывать до смены владельца. */
function cueSave(m: MatchState): void {
  const ball = m.ball;
  const speed = Math.sqrt(ball.vx * ball.vx + ball.vy * ball.vy);
  m.cues.push(CUE_SAVE, ball.x, speed / 380);
  if (m.shotTimer > 0 && speed >= THREAT_SPEED) m.cues.push(CUE_CHANCE, ball.x, 1);
}

export function hold(m: MatchState, gk: Footballer): void {
  cueSave(m);
  m.gain(gk);
  gk.startHold();
  gk.faceX = m.teams[gk.team].dir;
  gk.faceY = 0;
}

function distribute(m: MatchState, gk: Footballer, team: TeamState): void {
  if (gk.carryTime < (gk.team === m.humanTeam ? HOLD_HUMAN : HOLD_MIN)) return;
  if (gk.carryTime < HOLD_MAX && m.nearestOpponent(gk.team, gk.x, gk.y, true) < CLEAR_SPACE) return;
  kickOut(m, gk, team);
}

/** Пас свободному ближнему, иначе длинный вынос нападающему. */
export function kickOut(m: MatchState, gk: Footballer, team: TeamState): void {
  const near = findPass(m, gk, 0, 0, -1);
  const open = near >= 0 ? m.nearestOpponent(gk.team, m.players[near].x, m.players[near].y, true) : 0;
  if (open > 75 && passScore.value > 0.25) {
    shortPass(m, gk, near);
    return;
  }
  longKick(m, gk, team);
}

export function longKick(m: MatchState, gk: Footballer, team: TeamState): void {
  let best = -1;
  let bestOpen = 0;
  for (let i = team.first + 5; i < team.first + 11; i++) {
    const p = m.players[i];
    const d = Math.abs(p.x - gk.x);
    if (d < 180 || d > 620 || p.grounded) continue;
    const open = m.nearestOpponent(gk.team, p.x, p.y, true) + 40 * p.n.hea;
    if (open > bestOpen) {
      bestOpen = open;
      best = i;
    }
  }
  if (best < 0) {
    gk.turnTo(team.dir, 0);
    kickForward(m, gk, 350, 210);
    return;
  }
  const r = m.players[best];
  lobTo(m, gk, r.x, r.y, best);
}
