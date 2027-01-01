import { CUE_SLIDE } from './cues';
import { PITCH_CY, PITCH_H, PITCH_W } from '../core/constants';
import type { Footballer } from './footballer';
import type { MatchState, TeamState } from './matchState';
import {
  aiShot, clampX, clampY, clearBall, findPass, laneRisk, lobTo, passScore, shortPass,
  throughLead, throughPass,
} from './kicking';
import { standTackle } from './duel';
import { updateAnchors } from './formations';

/**
 * ИИ полевых. Командный уровень (`thinkTeam`) раздаёт роли фазы, личный (`thinkPlayer`)
 * выбирает задачу и точку, `steer` каждый шаг ведёт к ней.
 */

const TEAM_THINK_STEPS = 6;
const PRESS_TACKLE_DIST = 18;

// ───────────────────────── Команда ─────────────────────────

export function thinkTeam(m: MatchState, side: 0 | 1): void {
  if (m.tick % TEAM_THINK_STEPS !== side * 3) return;
  const team = m.teams[side];
  const possession = m.possession();
  const attacking = possession === side;
  // Вратарь с мячом в руках: соперник отходит к центру, а не стережёт штрафную.
  const anchorX = m.keeperHolds() ? (m.ball.x + PITCH_W / 2 * 3) / 4 : m.ball.x;
  updateAnchors(team, anchorX, m.ball.y, attacking);
  updateOffsideLine(m, team);

  team.chaser = team.second = team.contain = team.supportA = team.supportB = -1;
  if (attacking) pickSupport(m, team);
  // Мяч в руках вратаря не отобрать: соперник отходит, а не прессингует.
  else if (!m.keeperHolds()) pickDefenders(m, team, possession);
}

/** Предпоследний по глубине игрок соперника: вдоль него открываются нападающие. */
function updateOffsideLine(m: MatchState, team: TeamState): void {
  const first = (1 - team.side) * 11;
  let last = 0;
  for (let i = first + 1; i < first + 11; i++) {
    if (m.players[i].sentOff) continue;
    const u = (m.players[i].x - team.ownGoalX) * team.dir;
    if (u > last) last = u;
  }
  const ballU = (m.ball.x - team.ownGoalX) * team.dir;
  const line = Math.max(last, ballU, PITCH_W / 2);
  team.offsideX = team.ownGoalX + team.dir * line;
}

/** Двое ближайших к владельцу предлагают короткий пас. */
function pickSupport(m: MatchState, team: TeamState): void {
  const holder = m.owner >= 0 ? m.owner : m.receiver;
  const h = m.players[holder];
  let bestA = 1e9;
  let bestB = 1e9;
  for (let i = team.first + 1; i < team.first + 11; i++) {
    if (i === holder || m.players[i].sentOff) continue;
    const p = m.players[i];
    const dx = p.x - h.x;
    const dy = p.y - h.y;
    // Защитники подстраховывают, а не бегут открываться.
    const d = Math.sqrt(dx * dx + dy * dy) + (p.role === 'DF' ? 120 : 0);
    if (d < bestA) {
      bestB = bestA;
      team.supportB = team.supportA;
      bestA = d;
      team.supportA = i;
    } else if (d < bestB) {
      bestB = d;
      team.supportB = i;
    }
  }
}

/**
 * Кто идёт на мяч. У команды человека первым прессингует он сам: ИИ-партнёр
 * подключается вторым только по `X`, иначе лишь сдерживает (`contain`).
 */
function pickDefenders(m: MatchState, team: TeamState, possession: number): void {
  let first = -1;
  let second = -1;
  let t1 = 1e9;
  let t2 = 1e9;
  const human = team.side === m.humanTeam;
  for (let i = team.first + 1; i < team.first + 11; i++) {
    const p = m.players[i];
    if (p.grounded || (human && i === m.controlled)) continue;
    const t = pursuitTime(m, team, p);
    if (t < t1) {
      t2 = t1;
      second = first;
      t1 = t;
      first = i;
    } else if (t < t2) {
      t2 = t;
      second = i;
    }
  }
  const loose = possession < 0;
  if (human) {
    const mine = m.controlled >= 0 ? pursuitTime(m, team, m.players[m.controlled]) : 1e9;
    if (loose) {
      // Партнёр бежит за ничьим мячом, только если он заметно ближе.
      if (t1 < mine - 0.2) team.chaser = first;
    } else if (m.callSecondPress) {
      team.chaser = first;
    } else if (mine > 0.45) {
      team.contain = first;
    }
    return;
  }
  team.chaser = first;
  const ballU = (m.ball.x - team.ownGoalX) * team.dir;
  if (!loose && second >= 0) {
    if (ballU < 430 || m.players[second].n.agg * team.skill > 0.72) team.second = second;
    else team.contain = second;
  }
}

function pursuitTime(m: MatchState, team: TeamState, p: Footballer): number {
  if (m.owner < 0) return m.interceptTime(p);
  const o = m.players[m.owner];
  const dx = o.x - p.x;
  const dy = o.y - p.y;
  // Тот, кто между мячом и воротами, предпочтительнее догоняющего сзади.
  const behind = (p.x - o.x) * team.dir > 10 ? 0.3 : 0;
  return Math.sqrt(dx * dx + dy * dy) / p.sprintSpeed + behind;
}

// ───────────────────────── Игрок ─────────────────────────

export function thinkPlayer(m: MatchState, p: Footballer, dt: number): void {
  const team = m.teams[p.team];
  if (p.runTimer > 0) p.runTimer -= dt;
  p.shoulder = false;

  if (m.owner === p.index) {
    p.task = 'carry';
    p.thinkTimer -= dt;
    if (p.thinkTimer <= 0 && p.ready) {
      p.thinkTimer = 0.14 + 0.2 * (1.1 - team.skill * p.n.awr);
      thinkCarrier(m, p, team);
    }
    steerCarrier(m, p, team);
    return;
  }

  const possession = m.possession();
  if (m.receiver === p.index) {
    p.task = 'receive';
    m.receivePoint(p);
    steer(p, m.predX, m.predY, true, 4);
    faceBall(m, p);
    return;
  }
  if (possession < 0 && team.chaser === p.index) {
    p.task = 'chase';
    m.interceptTime(p);
    steer(p, m.predX, m.predY, true, 2);
    return;
  }
  if (possession >= 0 && possession !== p.team) {
    if (team.chaser === p.index || team.second === p.index || team.contain === p.index) {
      pressCarrier(m, p, team, dt);
      return;
    }
  }

  p.thinkTimer -= dt;
  if (p.thinkTimer <= 0) {
    p.thinkTimer = 0.2 + 0.25 * (1.1 - p.n.awr) + m.rng.next() * 0.1;
    if (possession === p.team) thinkAttack(m, p, team);
    else thinkDefend(m, p, team, possession >= 0);
  }
  const retreat = m.keeperHolds() && possession !== p.team;
  const urgent = retreat || p.task === 'mark' || p.runTimer > 0 || p.task === 'support';
  steer(p, p.targetX, p.targetY, urgent, 12);
  faceBall(m, p);
}

/** Плавное движение к точке. `slack` — радиус, внутри которого можно стоять. */
function steer(p: Footballer, x: number, y: number, urgent: boolean, slack: number): void {
  const dx = x - p.x;
  const dy = y - p.y;
  const d = Math.sqrt(dx * dx + dy * dy);
  if (d < slack) {
    p.moveX = p.moveY = 0;
    p.wantsSprint = false;
    return;
  }
  const pace = urgent ? 1 : d > 90 ? 1 : 0.45 + 0.5 * (d / 90);
  p.moveX = (dx / d) * pace;
  p.moveY = (dy / d) * pace;
  p.wantsSprint = (urgent ? d > 30 : d > 170) && p.stamina > (urgent ? 0.05 : 0.45);
}

function faceBall(m: MatchState, p: Footballer): void {
  if (p.ready && p.moveX === 0 && p.moveY === 0) p.turnTo(m.ball.x - p.x, m.ball.y - p.y);
}

// ── С мячом ──

function thinkCarrier(m: MatchState, p: Footballer, team: TeamState): void {
  const gx = team.targetGoalX;
  const dx = Math.abs(gx - p.x);
  const offY = Math.abs(p.y - PITCH_CY);
  const press = m.nearestOpponent(p.team, p.x, p.y, false);

  // Удар.
  const dist = Math.sqrt(dx * dx + offY * offY);
  let range = 215 + 95 * p.n.pow;
  if (p.has('power_shot') || p.has('curve_shot')) range += 45;
  if (dist < range && offY < 50 + dx * 0.9) {
    const q = 1 - dist / range;
    let want = q * (0.25 + 0.5 * p.n.sho);
    // Мастера дальнего удара пробуют и издали, если есть место.
    if (dist > 185 && press > 30) want += p.has('power_shot') || p.has('curve_shot') ? 0.14 : 0.04 * p.n.pow;
    if (laneRisk(m, p.team, p.x, p.y, gx, PITCH_CY, 450, true) > 0.6) want *= 0.3;
    if (m.rng.chance(want)) {
      aiShot(m, p);
      return;
    }
  }

  // Навес с фланга.
  if (dx < 230 && offY > 165 && m.rng.chance(0.35 + 0.4 * p.n.pas)) {
    const target = findCrossTarget(m, p, team);
    if (target >= 0) {
      const r = m.players[target];
      lobTo(m, p, clampX(r.x + r.vx * 0.5 + team.dir * 12), clampY(r.y + r.vy * 0.5), target);
      return;
    }
  }

  // Пас на ход забегающему.
  if (p.carryTime > 0.5 && m.rng.chance(0.1 + 0.35 * p.n.pas)) {
    const runner = findRunner(m, p, team);
    if (runner >= 0) {
      throughPass(m, p, runner);
      return;
    }
  }

  // Короткий пас: под давлением соглашается на худший вариант.
  if (p.carryTime > 0.75 || (press < 24 && p.carryTime > 0.3)) {
    const to = findPass(m, p, 0, 0, -1);
    const need = press < 26 ? 0.15 : press < 55 ? 0.65 : 1.05;
    if (to >= 0 && passScore.value > need + 0.25 * p.n.dri * (1 - Math.min(1, p.carryTime / 3))) {
      shortPass(m, p, to);
      return;
    }
  }

  if (press < 24) {
    if (Math.abs(p.x - team.ownGoalX) < 330) {
      clearBall(m, p);
      return;
    }
    if (m.rng.chance(0.55 * p.n.dri)) {
      pickDribble(m, p, team);
      p.trySkill(p.targetX, p.targetY);
      return;
    }
  }
  pickDribble(m, p, team);
}

/** Направление ведения кладётся в targetX/targetY как вектор: к воротам, в обход соперников. */
function pickDribble(m: MatchState, p: Footballer, team: TeamState): void {
  const toGoalX = team.targetGoalX - p.x;
  const wide = Math.abs(p.y - PITCH_CY) > 190 && Math.abs(toGoalX) > 190;
  const goalY = wide ? 0 : PITCH_CY - p.y;
  const base = Math.max(1, Math.sqrt(toGoalX * toGoalX + goalY * goalY));
  let dx = toGoalX / base;
  let dy = goalY / base;
  const first = (1 - p.team) * 11;
  for (let i = first; i < first + 11; i++) {
    const o = m.players[i];
    const ox = o.x - p.x;
    const oy = o.y - p.y;
    const d = Math.sqrt(ox * ox + oy * oy);
    if (d > 75 || d < 0.1 || o.grounded) continue;
    const ahead = (ox * dx + oy * dy) / d;
    if (ahead < 0) continue;
    // Отклоняемся в сторону, противоположную защитнику.
    const side = ox * dy - oy * dx > 0 ? 1 : -1;
    const push = (1 - d / 75) * 1.5 * ahead;
    const px = -dy * side * push;
    const py = dx * side * push;
    dx += px;
    dy += py;
  }
  if (p.y < 30) dy += 0.8;
  else if (p.y > PITCH_H - 30) dy -= 0.8;
  if (Math.abs(toGoalX) < 25) dx *= 0.1;
  const len = Math.max(0.01, Math.sqrt(dx * dx + dy * dy));
  p.targetX = dx / len;
  p.targetY = dy / len;
}

function steerCarrier(m: MatchState, p: Footballer, team: TeamState): void {
  const len = Math.sqrt(p.targetX * p.targetX + p.targetY * p.targetY);
  // После приёма targetX/Y ещё хранит точку, а не вектор.
  if (len > 1.5 || len < 0.5) {
    p.targetX = team.dir;
    p.targetY = 0;
  }
  p.moveX = p.targetX;
  p.moveY = p.targetY;
  p.wantsSprint =
    p.stamina > 0.3 && m.nearestOpponent(p.team, p.x + p.targetX * 45, p.y + p.targetY * 45, false) > 38;
}

function findCrossTarget(m: MatchState, p: Footballer, team: TeamState): number {
  let best = -1;
  let bestScore = 0.2;
  for (let i = team.first + 1; i < team.first + 11; i++) {
    const r = m.players[i];
    if (i === p.index || r.grounded) continue;
    if (Math.abs(r.x - team.targetGoalX) > 190 || Math.abs(r.y - PITCH_CY) > 150) continue;
    const score = r.n.hea + Math.min(1, m.nearestOpponent(p.team, r.x, r.y, false) / 50);
    if (score > bestScore) {
      bestScore = score;
      best = i;
    }
  }
  return best;
}

function findRunner(m: MatchState, p: Footballer, team: TeamState): number {
  let best = -1;
  let bestScore = 0.8;
  for (let i = team.first + 1; i < team.first + 11; i++) {
    const r = m.players[i];
    if (i === p.index || r.runTimer <= 0.2 || r.grounded) continue;
    if (m.rules.offsides && m.isOffside(r) && !m.rng.chance(0.25 * (1.3 - p.n.awr))) continue;
    const dx = (r.x - p.x) * team.dir;
    const dy = r.y - p.y;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (dx < -20 || d < 60 || d > 340) continue;
    const lead = throughLead(r, d);
    const tx = clampX(r.x + team.dir * lead);
    // Бегущий обязан успеть в зону раньше защитника и вратаря.
    const rival = m.nearestOpponent(p.team, tx, r.y, false);
    if (rival < lead) continue;
    const risk = laneRisk(m, p.team, p.x, p.y, tx, r.y, 230, false);
    if (risk > 0.5) continue;
    const score = 1 - risk + Math.min(0.5, rival / 200);
    if (score > bestScore) {
      bestScore = score;
      best = i;
    }
  }
  return best;
}

// ── Партнёр с мячом ──

function thinkAttack(m: MatchState, p: Footballer, team: TeamState): void {
  const slot = p.index - team.first;
  const ax = team.anchorX[slot];
  const ay = team.anchorY[slot];
  const holder = m.players[m.owner >= 0 ? m.owner : m.receiver];
  const ballU = (m.ball.x - team.ownGoalX) * team.dir;

  if (m.keeperHolds()) {
    setTask(p, 'anchor', ax, ay);
    return;
  }
  if (p.role === 'FW') {
    // Держится на линии последнего защитника и время от времени рвётся за спину.
    if (p.runTimer <= 0 && ballU > 380 && m.rng.chance(0.06 + 0.16 * p.n.awr)) p.runTimer = 1.1;
    const line = team.offsideX - team.dir * 10;
    const finalThird = ballU > PITCH_W - 330;
    const y = finalThird ? PITCH_CY + (ay - PITCH_CY) * 0.55 : ay;
    if (p.runTimer > 0) setTask(p, 'runForward', clampX(line + team.dir * 130), y);
    else if (team.supportA === p.index) openUp(m, p, holder, team, ax, ay);
    else setTask(p, 'anchor', (ax - line) * team.dir > 0 ? line : ax, y);
    return;
  }
  const wide = ay < PITCH_H * 0.24 || ay > PITCH_H * 0.76;
  const sameFlank = (ay - PITCH_CY) * (m.ball.y - PITCH_CY) > 0;
  if (wide && p.role !== 'DF' && ballU > 430) {
    // Крайний: забегание по своему флангу, на дальнем — замыкание у штанги.
    if (sameFlank) {
      if (p.runTimer <= 0 && m.rng.chance(0.12 + 0.15 * p.n.sta)) p.runTimer = 1;
      setTask(p, 'overlap', clampX(m.ball.x + team.dir * 120), ay);
    } else if (ballU > PITCH_W - 330) {
      setTask(p, 'runForward', clampX(team.targetGoalX - team.dir * 120), PITCH_CY + Math.sign(ay - PITCH_CY) * 95);
    } else {
      setTask(p, 'anchor', ax, ay);
    }
    return;
  }
  if (wide && p.role === 'DF' && sameFlank && ballU > 560 && p.stamina > 0.4) {
    setTask(p, 'overlap', ax + team.dir * 90, ay);
    return;
  }
  if (p.role !== 'DF' && (team.supportA === p.index || team.supportB === p.index)) {
    openUp(m, p, holder, team, ax, ay);
    return;
  }
  setTask(p, p.role === 'DF' ? 'cover' : 'anchor', ax, ay);
}

/** Выбирает вокруг владельца точку с самой чистой линией паса. */
function openUp(
  m: MatchState, p: Footballer, holder: Footballer, team: TeamState, ax: number, ay: number,
): void {
  let bestScore = -1e9;
  let bx = ax;
  let by = ay;
  for (let k = 0; k < 6; k++) {
    // Углы от 25° до 150° относительно направления атаки, на обе стороны.
    const angle = (0.45 + (k >> 1) * 1.0) * (k & 1 ? 1 : -1);
    const radius = 105 + 25 * p.n.awr;
    const x = clampX(holder.x + Math.cos(angle) * radius * team.dir);
    const y = clampY(holder.y + Math.sin(angle) * radius);
    const risk = laneRisk(m, p.team, holder.x, holder.y, x, y, 260, false);
    const open = Math.min(1, m.nearestOpponent(p.team, x, y, false) / 60);
    const dx = x - p.x;
    const dy = y - p.y;
    const fx = x - ax;
    const fy = y - ay;
    const score =
      open - risk * 1.2 - Math.sqrt(dx * dx + dy * dy) / 220 - Math.sqrt(fx * fx + fy * fy) / 500;
    if (score > bestScore) {
      bestScore = score;
      bx = x;
      by = y;
    }
  }
  setTask(p, 'support', bx, by);
}

// ── Без мяча ──

function thinkDefend(m: MatchState, p: Footballer, team: TeamState, theyHaveBall: boolean): void {
  const slot = p.index - team.first;
  const ax = team.anchorX[slot];
  const ay = team.anchorY[slot];
  p.markIndex = -1;
  if (!theyHaveBall || p.role === 'FW' || m.keeperHolds()) {
    setTask(p, 'anchor', ax, ay);
    return;
  }
  // Ближайший к своей зоне соперник, которого ещё никто не взял.
  const first = (1 - p.team) * 11;
  const zone = p.role === 'DF' ? 175 : 150;
  let best = -1;
  let bestD = zone;
  for (let i = first + 1; i < first + 11; i++) {
    if (i === m.owner || m.players[i].sentOff) continue;
    const o = m.players[i];
    const dx = o.x - ax;
    const dy = o.y - ay;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d < bestD && !isMarked(m, team, i, p.index)) {
      bestD = d;
      best = i;
    }
  }
  if (best < 0) {
    setTask(p, 'anchor', ax, ay);
    return;
  }
  p.markIndex = best;
  const o = m.players[best];
  // Между соперником и воротами, со сдвигом на линию паса. Тесноту задаёт `awr`.
  const goalDx = team.ownGoalX - o.x;
  const goalDy = PITCH_CY - o.y;
  const goalD = Math.max(1, Math.sqrt(goalDx * goalDx + goalDy * goalDy));
  const ballDx = m.ball.x - o.x;
  const ballDy = m.ball.y - o.y;
  const ballD = Math.max(1, Math.sqrt(ballDx * ballDx + ballDy * ballDy));
  const gap = 30 - 14 * p.n.awr;
  const tx = o.x + (goalDx / goalD) * gap + (ballDx / ballD) * 10;
  const ty = o.y + (goalDy / goalD) * gap + (ballDy / ballD) * 10;
  // У ворот опека плотная, вдали — компромисс с линией обороны.
  const danger = 1 - Math.min(1, goalD / 520);
  const w = 0.4 + 0.3 * p.n.awr + 0.3 * danger;
  setTask(p, 'mark', ax + (tx - ax) * w, ay + (ty - ay) * w);
}

function isMarked(m: MatchState, team: TeamState, target: number, except: number): boolean {
  for (let i = team.first + 1; i < team.first + 11; i++) {
    if (i !== except && m.players[i].markIndex === target) return true;
  }
  return false;
}

/** Прессинг (`press`) или сдерживание на дистанции (`contain`). */
function pressCarrier(m: MatchState, p: Footballer, team: TeamState, dt: number): void {
  const contain = team.contain === p.index;
  p.task = contain ? 'contain' : 'press';
  p.markIndex = -1;
  const c = m.players[m.owner >= 0 ? m.owner : m.receiver];
  const gx = team.ownGoalX - c.x;
  const gy = PITCH_CY - c.y;
  const gd = Math.max(1, Math.sqrt(gx * gx + gy * gy));
  const near = gd < 260;
  // Вторым заходит со стороны ворот, отрезая проход.
  const gap = contain && !near ? 48 : team.second === p.index ? 26 : 7;

  if (m.owner < 0) {
    // Пас ещё летит: попробовать перехватить, иначе встретить адресата.
    const mine = m.interceptTime(p);
    const ix = m.predX;
    const iy = m.predY;
    if (mine < m.interceptTime(c) - 0.05) {
      steer(p, ix, iy, true, 2);
      return;
    }
  }
  const aimX = c.x + c.vx * 0.2 + (gx / gd) * gap;
  const aimY = c.y + c.vy * 0.2 + (gy / gd) * gap;
  steer(p, aimX, aimY, true, 3);
  faceBall(m, p);

  if (m.owner < 0 || m.keeperHolds() || (contain && !near)) return;
  const bx = m.ball.x - p.x;
  const by = m.ball.y - p.y;
  const d = Math.sqrt(bx * bx + by * by);
  p.shoulder = d < 20;
  // С жёлтой карточкой играют осторожнее.
  const careful = m.squadYellow[p.squadIndex] > 0 ? 0.55 : 1;
  const eagerness = (0.5 + p.n.agg) * team.skill * careful;
  if (d < PRESS_TACKLE_DIST) {
    if (m.rng.chance(3.2 * eagerness * dt)) standTackle(m, p);
  } else if (d < 36 && c.speed > 105 && !near && m.rng.chance(0.35 * eagerness * p.n.agg * dt)) {
    if (p.trySlide(bx + c.vx * 0.15, by + c.vy * 0.15)) m.cues.push(CUE_SLIDE, p.x, 1);
  }
}

export function setTask(p: Footballer, task: Footballer['task'], x: number, y: number): void {
  p.task = task;
  p.targetX = x;
  p.targetY = y;
}
