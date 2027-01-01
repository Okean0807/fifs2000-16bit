import type { InputManager } from '../../../console/input';
import {
  GOAL_HALF_W, PENALTY_AREA_D, PENALTY_SPOT_D, PITCH_CX, PITCH_CY, PITCH_H, PITCH_W,
} from '../core/constants';
import { bestDefender } from './control';
import type { Footballer } from './footballer';
import { updateAnchors } from './formations';
import { kickOut, keeperStance } from './keeper';
import {
  THROW_Z, chargedLob, clampX, clampY, findPass, freeKickShot, kickForward, lobTo, passScore,
  pickByDistance, shortPass, throwBall, throughPass,
} from './kicking';
import type { MatchState, TeamState } from './matchState';
import { preparePenalty, shootoutTaker, updatePenalty } from './penalties';

/**
 * Стандарты: аут, угловой, удар от ворот, штрафной (пенальти — в `penalties.ts`).
 * Игроки бегом занимают места, исполнитель выбирает направление и силу, удар возвращает фазу `play`.
 */

/** 9.15 м. */
const WALL_DIST = 104;
const THROW_DIST = 42;
/** Ближе этого штрафной бьют по воротам и ставят стенку. */
const DIRECT_RANGE = 330;
const WALL_SPACING = 10.5;

const MIN_WAIT = 0.5;
const MAX_WAIT = 2.4;
const HUSTLE = 1.6;
/** Дальше этого от своего места игрока подтягиваем сразу: он за пределами экрана. */
const SNAP_DIST = 260;
const HUMAN_LIMIT = 8;
const AIM_TURN = 2.6;
const CHARGE_TIME = 0.75;
const RETOUCH_TIME = 1.2;

/** Места атакующих в штрафной: глубина от ворот и смещение к ближнему углу. */
const BOX_DEPTH = [52, 70, 95, 118, 62, 205];
const BOX_ACROSS = [28, -18, -48, 12, -70, 30];
/** Кто идёт в штрафную: нападающие, вингер, центральные защитники, опорный. */
const BOX_SLOTS = [10, 9, 3, 2, 8, 6];
const WALL_SLOTS = [7, 8, 6, 5];

const LABELS = {
  throwIn: 'THROW IN', corner: 'CORNER', goalKick: 'GOAL KICK', freeKick: 'FREE KICK', penalty: 'PENALTY',
} as const;

export function beginSetPiece(m: MatchState): void {
  const team = m.teams[m.setSide];
  const kind = m.setKind;
  m.phase = 'setPiece';
  m.notice = LABELS[kind];
  m.noticeCard = 0;
  m.noticePlayer = -1;
  m.cardIndex = -1;
  m.setTimer = 0;
  m.setReady = false;
  m.leftGoal.reset();
  m.rightGoal.reset();

  const near = m.setY < PITCH_CY ? -1 : 1;
  switch (kind) {
    case 'throwIn':
      m.setX = Math.min(PITCH_W - 12, Math.max(12, m.setX));
      m.setY = near < 0 ? 1 : PITCH_H - 1;
      break;
    case 'corner':
      m.setX = team.targetGoalX - team.dir * 4;
      m.setY = near < 0 ? 4 : PITCH_H - 4;
      break;
    case 'goalKick':
      m.setX = team.ownGoalX + team.dir * 55;
      m.setY = PITCH_CY + near * 34;
      break;
    case 'freeKick':
      m.setX = clampX(m.setX);
      m.setY = clampY(m.setY);
      break;
    case 'penalty':
      m.setX = team.targetGoalX - team.dir * PENALTY_SPOT_D;
      m.setY = PITCH_CY;
      break;
  }
  m.ball.place(m.setX, m.setY);
  m.taker = chooseTaker(m, team);
  m.aiDelay = 0.35 + 0.6 * m.rng.next();

  if (kind === 'penalty') {
    preparePenalty(m);
  } else {
    arrange(m, team);
    initialAim(m, team, near);
    if (m.humanTeam === m.setSide) m.controlled = m.taker;
    else if (m.humanTeam !== -1) m.controlled = bestDefender(m, -1);
  }
  pullInStragglers(m);
}

function goalDistance(m: MatchState, team: TeamState): number {
  const dx = team.targetGoalX - m.setX;
  const dy = PITCH_CY - m.setY;
  return Math.sqrt(dx * dx + dy * dy);
}

function chooseTaker(m: MatchState, team: TeamState): number {
  if (m.shootout) return shootoutTaker(m);
  if (m.setKind === 'goalKick') return team.first;
  const direct = m.setKind === 'freeKick' && goalDistance(m, team) < DIRECT_RANGE;
  let best = -1;
  let bestScore = -1e9;
  for (let i = team.first + 1; i < team.first + 11; i++) {
    const p = m.players[i];
    if (p.sentOff) continue;
    const dx = p.x - m.setX;
    const dy = p.y - m.setY;
    const d = Math.sqrt(dx * dx + dy * dy);
    let score = -d / 100;
    if (m.setKind === 'throwIn') score -= p.role === 'FW' ? 1 : 0;
    else if (m.setKind === 'corner') score = p.n.pas + p.n.cur - d / 900;
    else if (m.setKind === 'penalty') score = p.n.sho + (p.has('penaltyTaker') ? 0.15 : 0);
    else if (direct) score = p.n.sho * 0.5 + p.n.cur + (p.has('freeKick') ? 0.25 : 0);
    if (score > bestScore) {
      bestScore = score;
      best = i;
    }
  }
  return best;
}

function setTarget(p: Footballer, x: number, y: number): void {
  p.task = 'setPiece';
  p.targetX = x;
  p.targetY = y;
  p.markIndex = -1;
  p.runTimer = 0;
  p.thinkTimer = 0.1;
}

function arrange(m: MatchState, team: TeamState): void {
  const kind = m.setKind;
  const other = m.teams[1 - team.side];
  // На ударе от ворот блоки строятся как для мяча ближе к центру.
  const anchorX = kind === 'goalKick' ? (m.setX + PITCH_CX * 2) / 3 : m.setX;
  updateAnchors(team, anchorX, m.setY, true);
  updateAnchors(other, anchorX, m.setY, false);
  for (let s = 0; s < 2; s++) {
    const t = m.teams[s];
    for (let i = 1; i < 11; i++) setTarget(m.players[t.first + i], t.anchorX[i], t.anchorY[i]);
  }

  const dist = goalDistance(m, team);
  const cross = kind === 'corner' || (kind === 'freeKick' && dist < 420);
  if (cross) fillBox(m, team, other, dist);
  if (kind === 'freeKick' && dist < DIRECT_RANGE) buildWall(m, team, other, dist);
  if (kind === 'throwIn') offerThrow(m, team);

  // Партнёры не стоят над мячом.
  if (kind !== 'throwIn') {
    for (let i = team.first + 1; i < team.first + 11; i++) {
      const p = m.players[i];
      const close = Math.abs(p.targetX - m.setX) < 40 && Math.abs(p.targetY - m.setY) < 40;
      if (close) p.targetY = clampY(p.targetY + (m.setY < PITCH_CY ? 60 : -60));
    }
  }
  // Соперник — на положенной дистанции; на ударе от ворот — за пределами штрафной.
  const keep = kind === 'throwIn' ? THROW_DIST : WALL_DIST;
  for (let i = other.first + 1; i < other.first + 11; i++) {
    const p = m.players[i];
    if (kind === 'goalKick') {
      const depth = (p.targetX - team.ownGoalX) * team.dir;
      if (depth < PENALTY_AREA_D + 25) p.targetX = team.ownGoalX + team.dir * (PENALTY_AREA_D + 25);
      continue;
    }
    const dx = p.targetX - m.setX;
    const dy = p.targetY - m.setY;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d >= keep - 1) continue;
    // Отодвигаем в сторону своих ворот, чтобы не вытолкнуть за линию.
    const gx = other.ownGoalX - m.setX;
    const gy = PITCH_CY - m.setY;
    const gd = Math.max(1, Math.sqrt(gx * gx + gy * gy));
    p.targetX = m.setX + (gx / gd) * keep;
    p.targetY = clampY(m.setY + (gy / gd) * keep + (i % 3) * 12 - 12);
  }
}

/** Атакующие занимают места в штрафной, каждого берёт защитник со стороны ворот. */
function fillBox(m: MatchState, team: TeamState, other: TeamState, dist: number): void {
  const near = m.setY < PITCH_CY ? -1 : 1;
  // При штрафном издали линия обороны выше: не загоняем нападающих в офсайд.
  const push = m.setKind === 'corner' ? 0 : Math.max(0, Math.min(90, dist - 220));
  let marker = 1;
  for (let k = 0; k < BOX_SLOTS.length; k++) {
    const index = team.first + BOX_SLOTS[k];
    const p = m.players[index];
    if (index === m.taker || p.sentOff) continue;
    const x = team.targetGoalX - team.dir * (BOX_DEPTH[k] + push);
    const y = PITCH_CY + near * BOX_ACROSS[k];
    setTarget(p, x, y);
    while (marker < 9 && m.players[other.first + marker].sentOff) marker++;
    if (marker < 9) {
      setTarget(m.players[other.first + marker], x + team.dir * 11, y + near * 5);
      marker++;
    }
  }
}

function buildWall(m: MatchState, team: TeamState, other: TeamState, dist: number): void {
  const count = dist < 240 ? 4 : 3;
  // Стенка закрывает ближний угол, дальний — за вратарём.
  const postY = PITCH_CY + (m.setY < PITCH_CY ? -1 : 1) * GOAL_HALF_W * 0.45;
  const dx = team.targetGoalX - m.setX;
  const dy = postY - m.setY;
  const d = Math.max(1, Math.sqrt(dx * dx + dy * dy));
  const ux = dx / d;
  const uy = dy / d;
  const away = Math.min(WALL_DIST, d * 0.6);
  for (let k = 0; k < count; k++) {
    const p = m.players[other.first + WALL_SLOTS[k]];
    if (p.sentOff) continue;
    const offset = (k - (count - 1) / 2) * WALL_SPACING;
    setTarget(p, m.setX + ux * away - uy * offset, m.setY + uy * away + ux * offset);
    // Держит место, пока мяч не пролетит.
    p.thinkTimer = 0.5;
  }
}

/** Двое ближайших открываются под бросок. */
function offerThrow(m: MatchState, team: TeamState): void {
  const inward = m.setY < PITCH_CY ? 1 : -1;
  for (let k = 0; k < 3; k++) {
    let best = -1;
    let bestD = 1e9;
    for (let i = team.first + 1; i < team.first + 11; i++) {
      const p = m.players[i];
      if (i === m.taker || p.sentOff || p.markIndex === -2) continue;
      const d = Math.abs(p.targetX - m.setX) + Math.abs(p.targetY - m.setY);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    if (best < 0) break;
    const p = m.players[best];
    const along = k === 0 ? 75 : k === 1 ? -55 : 150;
    setTarget(p, clampX(m.setX + team.dir * along), m.setY + inward * (k === 2 ? 45 : 65));
    p.markIndex = -2; // место занято
  }
  for (let i = team.first + 1; i < team.first + 11; i++) m.players[i].markIndex = -1;
}

function pullInStragglers(m: MatchState): void {
  for (let i = 0; i < 22; i++) {
    const p = m.players[i];
    if (p.sentOff) continue;
    const keeper = i % 11 === 0 && m.setKind !== 'penalty';
    const tx = i === m.taker ? m.setX : keeper ? m.teams[p.team].ownGoalX : p.targetX;
    const ty = i === m.taker ? m.setY : keeper ? PITCH_CY : p.targetY;
    const dx = p.x - tx;
    const dy = p.y - ty;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d <= SNAP_DIST) continue;
    const k = (SNAP_DIST * 0.8) / d;
    p.place(tx + dx * k, ty + dy * k, m.teams[p.team].dir);
    p.targetX = tx;
    p.targetY = ty;
  }
}

function initialAim(m: MatchState, team: TeamState, near: number): void {
  const kind = m.setKind;
  let x: number = team.dir;
  let y = 0;
  if (kind === 'throwIn') {
    x = team.dir * 0.6;
    y = -near * 0.8;
  } else if (kind === 'corner') {
    x = -team.dir * 75;
    y = PITCH_CY - m.setY;
  } else if (kind === 'freeKick' && goalDistance(m, team) < 430) {
    x = team.targetGoalX - m.setX;
    y = PITCH_CY - m.setY;
  }
  const len = Math.sqrt(x * x + y * y);
  m.aimX = x / len;
  m.aimY = y / len;
}

// ───────────────────────── Шаг ─────────────────────────

export function updateSetPiece(m: MatchState, dt: number, input: InputManager): void {
  m.setTimer += dt;
  m.ball.beginStep();
  const settled = runToPlaces(m);
  const taker = m.players[m.taker];
  if (m.setKind === 'penalty') {
    updatePenalty(m, input, settled);
    return;
  }

  const back = m.setKind === 'throwIn' ? 0 : 9;
  const sx = m.setX - m.aimX * back;
  const sy = m.setY - m.aimY * back + (back === 0 ? (m.setY < PITCH_CY ? -4 : 4) : 0);
  if (!m.setReady) {
    const arrived = approach(taker, sx, sy);
    const wait = m.setKind === 'throwIn' ? arrived : settled && arrived;
    if ((wait && m.setTimer > MIN_WAIT) || m.setTimer > MAX_WAIT) {
      m.setReady = true;
      m.setTimer = 0;
      taker.place(sx, sy, 1);
    }
    return;
  }

  taker.place(sx, sy, 1);
  taker.turnTo(m.aimX, m.aimY);
  if (back === 0) {
    m.ball.x = sx;
    m.ball.y = sy;
    m.ball.z = THROW_Z;
  }
  const human = m.humanTeam === m.setSide;
  if (human && m.setTimer < HUMAN_LIMIT) humanTake(m, taker, dt, input);
  else if (!human ? m.setTimer > m.aiDelay : true) aiTake(m, taker);
}

/** Расставляет всех, кроме исполнителя. Возвращает `true`, когда почти все на местах. */
function runToPlaces(m: MatchState): boolean {
  let waiting = 0;
  for (let i = 0; i < 22; i++) {
    const p = m.players[i];
    if (i === m.taker || p.sentOff) continue;
    if (i % 11 === 0 && m.setKind !== 'penalty') {
      keeperStance(m, p);
      p.hustle = HUSTLE;
      continue;
    }
    if (!approach(p, p.targetX, p.targetY)) waiting++;
  }
  return waiting <= 2;
}

/** Бег к точке; на месте — лицом к мячу. */
function approach(p: Footballer, x: number, y: number): boolean {
  const dx = x - p.x;
  const dy = y - p.y;
  const d = Math.sqrt(dx * dx + dy * dy);
  p.hustle = HUSTLE;
  p.wantsSprint = false;
  if (d < 5) {
    p.moveX = p.moveY = 0;
    return true;
  }
  const k = Math.min(1, d / 18) / d;
  p.moveX = dx * k;
  p.moveY = dy * k;
  return d < 12;
}

/** Вернуть мяч в игру: фаза `play`, исполнителю нельзя коснуться мяча снова. */
function putInPlay(m: MatchState): void {
  const kind = m.setKind;
  m.resumePlay();
  m.offsideExempt = kind !== 'freeKick';
  m.noRetouch = m.taker;
  m.noRetouchTimer = RETOUCH_TIME;
  m.taker = -1;
}

// ── Человек ──

function humanTake(m: MatchState, p: Footballer, dt: number, input: InputManager): void {
  turnAim(m, dt, input);
  m.passDirX = input.dirX;
  m.passDirY = input.dirY;
  const ux = m.aimX;
  const uy = m.aimY;

  if (m.setKind === 'throwIn') {
    if (input.B.justPressed || input.A.justPressed || input.Y.justPressed) {
      const want = input.B.justPressed ? 80 : 190;
      const to = pickByDistance(m, p, ux, uy, want, 90);
      putInPlay(m);
      if (to >= 0) throwBall(m, p, m.players[to].x, m.players[to].y, to);
      else throwBall(m, p, p.x + ux * want, p.y + uy * want, -1);
    }
    return;
  }

  if (m.charge === 'none') {
    if (input.B.justPressed || input.Y.justPressed) {
      const through = input.Y.justPressed;
      const to = findPass(m, p, ux, uy, 0.7);
      putInPlay(m);
      if (to < 0) kickForward(m, p, 290, 0);
      else if (through) throughPass(m, p, to);
      else shortPass(m, p, to);
      return;
    }
    if (input.C.justPressed) m.charge = 'shot';
    else if (input.A.justPressed) m.charge = 'lob';
    else return;
  }
  const button = m.charge === 'shot' ? input.C : input.A;
  m.power = Math.min(1, button.holdTime / CHARGE_TIME);
  if (button.down) return;

  const power = m.power;
  const shot = m.charge === 'shot';
  putInPlay(m);
  if (!shot) {
    lobAhead(m, p, ux, uy, power);
    return;
  }
  const gx = m.teams[p.team].targetGoalX - m.ball.x;
  const reach = ux * gx > 0 ? Math.abs(gx / ux) : 1e9;
  if (m.setKind === 'freeKick' && reach < 480) {
    freeKickShot(m, p, ux, uy, reach, power, 6 + 24 * power, 0, m.tune.humanShotError);
  } else if (m.setKind === 'goalKick') {
    chargedLob(m, p, ux, uy, 0.4 + 0.6 * power);
  } else {
    // Прострел низом.
    kickForward(m, p, 260 + 240 * power, 25 + 45 * power);
  }
}

/** Стрелка плавно поворачивается к направлению крестовины. */
function turnAim(m: MatchState, dt: number, input: InputManager): void {
  const held = input.dirX * input.dirX + input.dirY * input.dirY > 0.04;
  if (!held) return;
  const cross = m.aimX * input.dirY - m.aimY * input.dirX;
  const dot = m.aimX * input.dirX + m.aimY * input.dirY;
  const want = Math.atan2(cross, dot);
  const step = Math.max(-AIM_TURN * dt, Math.min(AIM_TURN * dt, want));
  const cos = Math.cos(step);
  const sin = Math.sin(step);
  let x = m.aimX * cos - m.aimY * sin;
  let y = m.aimX * sin + m.aimY * cos;
  // Стрелка не разворачивается за пределы поля.
  if (m.setKind === 'throwIn' || m.setKind === 'corner') {
    const inward = m.setY < PITCH_CY ? 1 : -1;
    if (y * inward < 0.12) y = 0.12 * inward;
    if (m.setKind === 'corner') {
      const dir = m.teams[m.setSide].dir;
      if (x * dir > -0.02) x = -0.02 * dir;
    }
  }
  const len = Math.sqrt(x * x + y * y);
  m.aimX = x / len;
  m.aimY = y / len;
}

/** Навес точно по стрелке: дальность задаёт шкала, управление получает ближайший к точке падения. */
function lobAhead(m: MatchState, p: Footballer, ux: number, uy: number, power: number): void {
  const range = 90 + 400 * power;
  const x = clampX(m.ball.x + ux * range);
  const y = clampY(m.ball.y + uy * range);
  lobTo(m, p, x, y, nearestMate(m, p, x, y, 130));
}

function nearestMate(m: MatchState, p: Footballer, x: number, y: number, limit: number): number {
  const first = m.teams[p.team].first;
  let best = -1;
  let bestD = limit * limit;
  for (let i = first + 1; i < first + 11; i++) {
    const r = m.players[i];
    if (i === p.index || r.sentOff) continue;
    const d = (r.x - x) * (r.x - x) + (r.y - y) * (r.y - y);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

// ── ИИ (и человек, если тянул дольше `HUMAN_LIMIT`) ──

function aiTake(m: MatchState, p: Footballer): void {
  const team = m.teams[p.team];
  const kind = m.setKind;
  const dist = goalDistance(m, team);
  putInPlay(m);

  if (kind === 'throwIn') {
    let best = -1;
    let bestScore = -1e9;
    for (let i = team.first + 1; i < team.first + 11; i++) {
      const r = m.players[i];
      if (i === p.index || r.grounded) continue;
      const dx = r.x - p.x;
      const dy = r.y - p.y;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d > 210 || d < 25) continue;
      const open = Math.min(60, m.nearestOpponent(p.team, r.x, r.y, false));
      const score = open / 30 + (dx * team.dir) / 250 - d / 300;
      if (score > bestScore) {
        bestScore = score;
        best = i;
      }
    }
    if (best >= 0) throwBall(m, p, m.players[best].x, m.players[best].y, best);
    else throwBall(m, p, clampX(p.x + team.dir * 90), p.y + (p.y < PITCH_CY ? 60 : -60), -1);
    return;
  }
  if (kind === 'goalKick') {
    kickOut(m, p, team);
    return;
  }
  if (kind === 'freeKick' && dist < DIRECT_RANGE) {
    const desire = 0.45 + 0.5 * p.n.cur + (p.has('freeKick') ? 0.15 : 0) - dist / 900;
    if (m.rng.chance(desire)) {
      aiFreeKick(m, p, team, dist);
      return;
    }
  }
  if (kind === 'corner' || dist < 420) {
    const target = boxTarget(m, p, team);
    if (target >= 0) {
      const r = m.players[target];
      lobTo(m, p, r.x + team.dir * 6, r.y, target);
      return;
    }
  }
  const to = findPass(m, p, 0, 0, -1);
  if (to >= 0 && passScore.value > 0) shortPass(m, p, to);
  else if (to >= 0) lobTo(m, p, m.players[to].x, m.players[to].y, to);
  else kickForward(m, p, 300, 120);
}

/** Через стенку под перекладину, с закруткой к дальнему углу. */
function aiFreeKick(m: MatchState, p: Footballer, team: TeamState, dist: number): void {
  const near = m.setY < PITCH_CY ? -1 : 1;
  const side = m.rng.chance(0.6) ? -near : near;
  const power = 0.45 + 0.4 * m.rng.next();
  const spin = side * team.dir * (0.15 + 0.25 * p.n.cur);
  const dx = team.targetGoalX - m.ball.x;
  const dy = PITCH_CY + side * (GOAL_HALF_W - 9) - m.ball.y;
  // Поправка на закрутку: вектор скорости повернётся примерно на spin·t/2.
  const bend = -spin * (dist / 420) * 0.42;
  const angle = Math.atan2(dy, dx) + bend;
  freeKickShot(m, p, Math.cos(angle), Math.sin(angle), dist, power, 19 + 4 * m.rng.next(), spin, 1);
}

function boxTarget(m: MatchState, p: Footballer, team: TeamState): number {
  let best = -1;
  let bestScore = -1e9;
  for (let k = 0; k < BOX_SLOTS.length; k++) {
    const i = team.first + BOX_SLOTS[k];
    const r = m.players[i];
    if (i === p.index || r.grounded) continue;
    if (Math.abs(r.x - team.targetGoalX) > 230) continue;
    const score = r.n.hea + m.rng.next() * 0.5;
    if (score > bestScore) {
      bestScore = score;
      best = i;
    }
  }
  return best;
}
