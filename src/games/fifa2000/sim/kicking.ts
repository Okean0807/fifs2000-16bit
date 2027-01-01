import { CUE_HEADER, CUE_LOB, CUE_PASS, CUE_SHOT } from './cues';
import { GOAL_HALF_W, PITCH_CY, PITCH_H, PITCH_W } from '../core/constants';
import type { Footballer } from './footballer';
import { type MatchState, SHOT_FREE_KICK, SHOT_HEADER, SHOT_OPEN, SHOT_PENALTY } from './matchState';

/** Выбор адресата, пасы, навесы и удары — общие для человека и ИИ. */

const AFTERTOUCH_SHOT = 0.5;
const AFTERTOUCH_LOB = 0.55;
const AFTERTOUCH_THROUGH = 0.25;

/** Средняя скорость паса — для оценки перехвата. */
const LANE_BALL_SPEED = 215;
const SAFE_ZONE = 380;
const PASS_MIN = 35;
const PASS_MAX = 480;
const PASS_ARRIVE = 125;
const THROUGH_ARRIVE = 85;
const PASS_SPEED_MAX = 480;

/** Разброс удара, рад: база и добавка за слабый `sho`. */
const SHOT_ERROR = 0.13;
const SHOT_ERROR_STAT = 0.34;

/** Дальше этого удар считается дальним. */
const LONG_SHOT = 185;
/** Сколько секунд после удара гол с рикошета принадлежит бившему. */
const SHOT_CREDIT_TIME = 2;

const AIM_RANGE = 430;

/** Результат последнего `findPass`. */
export const passScore = { value: 0 };

/**
 * Риск перехвата 0..1: успевает ли соперник к линии паса раньше мяча.
 * `skipKeeper` — для оценки удара по воротам.
 */
export function laneRisk(
  m: MatchState, team: number, x0: number, y0: number, x1: number, y1: number,
  ballSpeed: number, skipKeeper: boolean,
): number {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.sqrt(dx * dx + dy * dy);
  if (len < 1) return 0;
  const ux = dx / len;
  const uy = dy / len;
  const first = (1 - team) * 11;
  let risk = 0;
  for (let i = first + (skipKeeper ? 1 : 0); i < first + 11; i++) {
    const o = m.players[i];
    if (o.grounded) continue;
    const ox = o.x - x0;
    const oy = o.y - y0;
    const along = ox * ux + oy * uy;
    if (along < 4 || along > len + 12) continue;
    const off = Math.abs(ox * uy - oy * ux);
    // Сколько защитник пробежит, пока мяч летит до него (минус реакция).
    const reach = 10 + Math.max(0, along / ballSpeed - 0.15) * o.runSpeed * 0.8;
    const r = off < reach ? 1 - (off / reach) * 0.6 : off < reach + 20 ? 0.4 * (1 - (off - reach) / 20) : 0;
    if (r > risk) risk = r;
  }
  return risk;
}

/** Начальная скорость наземного паса, чтобы через `dist` осталось около `arrive`. */
function groundSpeed(dist: number, arrive: number): number {
  return Math.min(PASS_SPEED_MAX, Math.sqrt(arrive * arrive + 96 * dist) + 0.45 * dist);
}

/** Сложность ухудшает точность только ИИ: человек целится сам. */
function errorLevel(m: MatchState, p: Footballer): number {
  return m.teams[p.team].level.error;
}

/** Погрешность направления, рад: растёт под давлением и при слабой технике. */
function aimError(m: MatchState, p: Footballer, skill: number, scale: number): number {
  const pressure = m.nearestOpponent(p.team, p.x, p.y, false) < 24 ? 1.5 : 1;
  return m.rng.spread() * (0.015 + scale * (1 - skill)) * pressure * m.tune.passError * errorLevel(m, p);
}

/**
 * Лучший партнёр. С направлением (человек) важен сектор крестовины,
 * без направления (ИИ) — продвижение, свобода адресата и чистота линии.
 */
export function findPass(
  m: MatchState, from: Footballer, dirX: number, dirY: number, minCos: number,
): number {
  const team = m.teams[from.team];
  const directed = dirX * dirX + dirY * dirY > 0.01;
  let best = -1;
  let bestScore = -1e9;
  for (let i = team.first; i < team.first + 11; i++) {
    if (i === from.index) continue;
    const p = m.players[i];
    if (p.grounded) continue;
    // ИИ с хорошим `awr` замечает офсайд, слабый иногда отдаёт.
    if (!directed && m.rules.offsides && m.isOffside(p) && !m.rng.chance(0.12 * (1.3 - from.n.awr))) continue;
    const dx = p.x - from.x;
    const dy = p.y - from.y;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d < PASS_MIN || d > PASS_MAX) continue;
    const open = Math.min(1, m.nearestOpponent(from.team, p.x, p.y, false) / 70);
    const risk = laneRisk(m, from.team, from.x, from.y, p.x, p.y, LANE_BALL_SPEED, false);
    let score: number;
    if (directed) {
      const cos = (dx * dirX + dy * dirY) / d;
      if (cos < minCos) continue;
      score = cos * 2.4 - Math.abs(d - 140) / 420 + open * 0.4 - risk * 0.5;
    } else {
      const progress = (dx * team.dir) / 300;
      score = (progress > 0 ? progress * 0.8 : progress * 0.45) + open * 0.7 - risk * 2;
      score -= d > 300 ? (d - 300) / 300 : 0;
      // У своих ворот перехват стоит гола: рискованная передача хуже выноса.
      const ownDist = Math.abs(Math.min((p.x - team.ownGoalX) * team.dir, (from.x - team.ownGoalX) * team.dir));
      if (ownDist < SAFE_ZONE) score -= (1 - ownDist / SAFE_ZONE) * (0.35 + risk * 2);
    }
    if (p.role === 'GK') score -= 1;
    if (score > bestScore) {
      bestScore = score;
      best = i;
    }
  }
  passScore.value = bestScore;
  return best;
}

/** Низовой пас в точку. */
function kickTo(
  m: MatchState, p: Footballer, x: number, y: number,
  arrive: number, lift: number, aftertouch: number, receiver: number,
): void {
  const dx = x - m.ball.x;
  const dy = y - m.ball.y;
  const d = Math.max(1, Math.sqrt(dx * dx + dy * dy));
  const angle = Math.atan2(dy, dx) + aimError(m, p, p.n.pas, 0.16);
  const speed = groundSpeed(d, arrive) * (1 + m.rng.spread() * 0.12 * (1 - p.n.pas));
  p.turnTo(dx, dy);
  m.cues.push(CUE_PASS, m.ball.x, speed / 320);
  m.release(p, Math.cos(angle) * speed, Math.sin(angle) * speed, lift, aftertouch, receiver);
}

/** `B`: короткий пас с небольшим упреждением. */
export function shortPass(m: MatchState, p: Footballer, to: number): void {
  const r = m.players[to];
  const dx = r.x - m.ball.x;
  const dy = r.y - m.ball.y;
  const flight = Math.sqrt(dx * dx + dy * dy) / 220;
  kickTo(m, p, clampX(r.x + r.vx * flight * 0.55), clampY(r.y + r.vy * flight * 0.55), PASS_ARRIVE, 0, 0, to);
}

/** На сколько единиц вперёд бегущего отдаётся пас с дистанции `dist`. */
export function throughLead(runner: Footballer, dist: number): number {
  return 40 + 25 * runner.n.awr + dist * 0.15;
}

/** `Y`: пас на ход — в свободную зону перед бегущим партнёром. */
export function throughPass(m: MatchState, p: Footballer, to: number): void {
  const r = m.players[to];
  const dir = m.teams[p.team].dir;
  let lx = dir * 0.9 + r.vx / 130;
  let ly = r.vy / 130;
  const len = Math.max(0.01, Math.sqrt(lx * lx + ly * ly));
  lx /= len;
  ly /= len;
  const dx = r.x - m.ball.x;
  const dy = r.y - m.ball.y;
  const lead = throughLead(r, Math.sqrt(dx * dx + dy * dy));
  r.runTimer = 1.2;
  const x = clampX(r.x + lx * lead);
  const y = clampY(r.y + ly * lead);
  kickTo(m, p, x, y, THROUGH_ARRIVE, 30, AFTERTOUCH_THROUGH, to);
  m.leadRun = true;
  m.leadX = x;
  m.leadY = y;
}

/** Навес или длинный пас с приземлением в точке. */
export function lobTo(m: MatchState, p: Footballer, x: number, y: number, receiver: number): void {
  const dx = x - m.ball.x;
  const dy = y - m.ball.y;
  const d = Math.max(40, Math.sqrt(dx * dx + dy * dy));
  const vz = Math.min(235, 115 + d * 0.27);
  // Запас 12% компенсирует сопротивление воздуха.
  const speed = Math.min(430, (d / ((2 * vz) / 300)) * 1.12) * (1 + m.rng.spread() * 0.16 * (1 - p.n.pas));
  const angle = Math.atan2(dy, dx) + aimError(m, p, p.n.pas, 0.2);
  p.turnTo(dx, dy);
  m.cues.push(CUE_LOB, m.ball.x, speed / 400);
  m.release(p, Math.cos(angle) * speed, Math.sin(angle) * speed, vz, AFTERTOUCH_LOB, receiver);
}

/**
 * Партнёр в секторе направления, ближайший к дальности `want`, или −1.
 * `tolerance` — допустимый промах по дальности.
 */
export function pickByDistance(
  m: MatchState, p: Footballer, dirX: number, dirY: number, want: number, tolerance: number,
): number {
  const first = m.teams[p.team].first;
  let best = -1;
  let bestScore = 1.1;
  for (let i = first + 1; i < first + 11; i++) {
    if (i === p.index) continue;
    const r = m.players[i];
    if (r.grounded) continue;
    const dx = r.x - p.x;
    const dy = r.y - p.y;
    const d = Math.max(1, Math.sqrt(dx * dx + dy * dy));
    const cos = (dx * dirX + dy * dirY) / d;
    if (cos < 0.75) continue;
    const score = Math.abs(d - want) / tolerance + (1 - cos) * 2;
    if (score < bestScore) {
      bestScore = score;
      best = i;
    }
  }
  return best;
}

/** `A` человека: сила задаёт дальность, в секторе ищется партнёр рядом с этой дальностью. */
export function chargedLob(
  m: MatchState, p: Footballer, dirX: number, dirY: number, power: number,
): void {
  const want = 110 + 360 * power;
  const best = pickByDistance(m, p, dirX, dirY, want, 130);
  if (best >= 0) {
    const r = m.players[best];
    lobTo(m, p, clampX(r.x + r.vx * 0.7), clampY(r.y + r.vy * 0.7), best);
  } else {
    lobTo(m, p, p.x + dirX * want, p.y + dirY * want, -1);
  }
}

/** Пас «в никуда» по направлению, когда в секторе никого нет. */
export function kickForward(m: MatchState, p: Footballer, speed: number, lift: number): void {
  m.cues.push(speed > 300 ? CUE_LOB : CUE_PASS, m.ball.x, speed / 380);
  m.release(p, p.faceX * speed, p.faceY * speed, lift, 0, -1);
}

/** Вынос подальше от своих ворот, ближе к флангу. */
export function clearBall(m: MatchState, p: Footballer): void {
  const dir = m.teams[p.team].dir;
  const wide = p.y < PITCH_CY ? -0.45 : 0.45;
  p.turnTo(dir, wide + m.rng.spread() * 0.4);
  m.cues.push(CUE_LOB, m.ball.x, 0.9);
  m.release(p, p.faceX * 330, p.faceY * 330, 190, 0, -1);
}

/** Отмечает удар: автор нужен для гола после рикошета, вид — для протокола. */
function markShot(m: MatchState, p: Footballer, kind: number, sting: number): void {
  m.shooter = p.index;
  m.shotTimer = SHOT_CREDIT_TIME;
  m.shotKind = kind;
  m.shotSting = sting;
  if (kind !== SHOT_HEADER) p.gesture = 'shot';
}

/** Насколько удар неудобен вратарю: дальний, сильный и закрученный хуже читается. */
function stingOf(m: MatchState, p: Footballer, dist: number, power: number, curved: boolean): number {
  // Опаснее всего из-за линии штрафной; дальше мяч теряет скорость и вратарь успевает.
  const fade = Math.min(1, Math.max(0, (dist - 235) / 90));
  const far = Math.min(1, Math.max(0, (dist - 150) / 70)) * (1 - 1.3 * fade);
  const close = Math.min(1, Math.max(0, (190 - dist) / 70));
  let sting = far * (0.08 + 0.17 * power * p.n.pow) + close * 0.16;
  if (p.has('power_shot')) sting += (0.05 + 0.1 * far) * power;
  if (curved && p.has('curve_shot')) sting += 0.05 + 0.1 * far;
  return sting * m.tune.longShot;
}

/** Вертикальная скорость, при которой мяч окажется на высоте `z` через `dist`. */
export function liftFor(z: number, dist: number, speed: number): number {
  // Сопротивление воздуха удлиняет полёт.
  const t = (dist / speed) * (1 + 0.00035 * dist);
  return (z + 150 * t * t) / t;
}

/** Удар в направлении (ux, uy) — единичный вектор. Меткость — `sho`, скорость — `pow`. */
function strike(
  m: MatchState, p: Footballer, ux: number, uy: number, power: number, spin: number,
  assist: number,
): void {
  const pressed = m.nearestOpponent(p.team, p.x, p.y, false) < 24 ? 1.35 : 1;
  const error =
    m.rng.spread() * (SHOT_ERROR + SHOT_ERROR_STAT * (1 - p.n.sho)) * (0.7 + 0.6 * power) * pressed * assist *
    errorLevel(m, p);
  const cos = Math.cos(error);
  const sin = Math.sin(error);
  const strong = p.has('power_shot') ? 1.08 : 1;
  const speed = (320 + 200 * power) * (0.82 + 0.26 * p.n.pow) * strong;
  const team = m.teams[p.team];
  const gx = team.targetGoalX - m.ball.x;
  const gy = PITCH_CY - m.ball.y;
  const dist = Math.sqrt(gx * gx + gy * gy);
  let lift = 18 + 92 * power * power * (1 + m.rng.spread() * 0.5 * (1.15 - p.n.sho));
  if (dist > LONG_SHOT && dist < AIM_RANGE && power > 0.45 && ux * gx + uy * gy > 0) {
    // Издали — под перекладину: прежняя «прямая» траектория опускалась вратарю в руки.
    const high = 12 + 13 * power + m.rng.spread() * 16 * (1.3 - p.n.sho) * assist;
    lift = liftFor(high, dist, speed);
  }
  p.turnTo(ux, uy);
  m.cues.push(CUE_SHOT, m.ball.x, power);
  m.release(
    p, (ux * cos - uy * sin) * speed, (ux * sin + uy * cos) * speed, lift, AFTERTOUCH_SHOT, -1,
  );
  m.ball.spin = spin;
  markShot(m, p, SHOT_OPEN, stingOf(m, p, dist, power, spin !== 0));
}

/** Прямой штрафной в точку (`x`, `y`) створа на высоте `z`; `spin` огибает стенку. */
export function freeKickShot(
  m: MatchState, p: Footballer, ux: number, uy: number, dist: number, power: number, z: number, spin: number,
  errorScale: number,
): void {
  const skill = Math.min(1, (p.n.sho + p.n.cur) / 2 + (p.has('freeKick') ? 0.06 : 0));
  const error = m.rng.spread() * (0.03 + 0.25 * (1 - skill)) * errorScale * errorLevel(m, p);
  const cos = Math.cos(error);
  const sin = Math.sin(error);
  // С близкой точки бьют мягче: мяч должен успеть подняться над стенкой и опуститься.
  const soft = Math.min(1, 0.55 + dist / 560);
  const speed = (330 + 130 * power) * (0.85 + 0.2 * p.n.pow) * soft;
  const lift = liftFor(z + m.rng.spread() * 14 * (1.25 - skill) * errorScale, dist, speed);
  p.turnTo(ux, uy);
  m.cues.push(CUE_SHOT, m.ball.x, power);
  m.release(p, (ux * cos - uy * sin) * speed, (ux * sin + uy * cos) * speed, lift, AFTERTOUCH_SHOT, -1);
  m.ball.spin = spin;
  markShot(m, p, SHOT_FREE_KICK, 0.12 + stingOf(m, p, dist, power, true));
}

/** Пенальти: точка в створе уже выбрана, ошибка растёт с силой удара. */
export function penaltyShot(m: MatchState, p: Footballer, side: number, high: boolean, power: number): void {
  const nerve = p.has('penaltyTaker') ? 0.55 : 1;
  const wild = (0.35 + 0.9 * Math.max(0, power - 0.55)) * (1.45 - p.n.sho) * nerve * errorLevel(m, p);
  const y = PITCH_CY + side * 31 + m.rng.spread() * 32 * wild;
  const z = (high ? 19 : 4) + m.rng.spread() * 20 * wild;
  const dx = m.teams[p.team].targetGoalX - m.ball.x;
  const dy = y - m.ball.y;
  const dist = Math.sqrt(dx * dx + dy * dy);
  const speed = 340 + 130 * power;
  p.turnTo(dx, dy);
  m.cues.push(CUE_SHOT, m.ball.x, power);
  m.release(p, (dx / dist) * speed, (dy / dist) * speed, liftFor(Math.max(1, z), dist, speed), 0, -1);
  markShot(m, p, SHOT_PENALTY, 0);
}

/** Высота рук над головой. */
export const THROW_Z = 24;

/** Вбрасывание партнёру `receiver` в точку (`x`, `y`). */
export function throwBall(
  m: MatchState, p: Footballer, x: number, y: number, receiver: number,
): void {
  const dx = x - m.ball.x;
  const dy = y - m.ball.y;
  const d = Math.max(30, Math.sqrt(dx * dx + dy * dy));
  const vz = d < 120 ? 45 : 110;
  // Время полёта с высоты рук до высоты приёма.
  const t = (vz + Math.sqrt(vz * vz + 600 * (THROW_Z - 10))) / 300;
  const speed = Math.min(150 + 190 * p.n.str, d / t) * (1 + m.rng.spread() * 0.06);
  const angle = Math.atan2(dy, dx) + m.rng.spread() * 0.05;
  m.ball.z = THROW_Z;
  m.release(p, Math.cos(angle) * speed, Math.sin(angle) * speed, vz, 0, receiver);
  p.startThrow();
}

/** `C` человека: при взгляде на ворота удар доводится в створ, угол выбирает крестовина. */
export function humanShot(m: MatchState, p: Footballer, dirY: number, power: number): void {
  let ux = p.faceX;
  let uy = p.faceY;
  const dx = m.teams[p.team].targetGoalX - m.ball.x;
  const dy = PITCH_CY - m.ball.y;
  const dist = Math.max(1, Math.sqrt(dx * dx + dy * dy));
  if (dist < AIM_RANGE && (dx * ux + dy * uy) / dist > m.tune.aimCos) {
    const ty = dy + dirY * (GOAL_HALF_W - 8);
    const len = Math.max(1, Math.sqrt(dx * dx + ty * ty));
    ux = dx / len;
    uy = ty / len;
  }
  strike(m, p, ux, uy, power, 0, m.tune.humanShotError);
}

/** Удар ИИ: в дальний от вратаря угол, с закруткой по `cur`. */
export function aiShot(m: MatchState, p: Footballer): void {
  const team = m.teams[p.team];
  const keeper = m.players[(1 - p.team) * 11];
  const corner = keeper.y > PITCH_CY + m.rng.spread() * 14 ? -1 : 1;
  const dx = team.targetGoalX - m.ball.x;
  const dist = Math.abs(dx);
  const spin = corner * (dx > 0 ? 1 : -1) * 0.3 * p.n.cur * m.rng.next();
  // Закрутка уводит мяч к штанге — целимся на столько же ближе к центру.
  const bend = Math.min(16, Math.abs(spin) * dist * 0.14);
  const dy = PITCH_CY + corner * (GOAL_HALF_W - 9 - bend) - m.ball.y;
  const len = Math.max(1, Math.sqrt(dx * dx + dy * dy));
  const power = Math.min(0.95, 0.3 + dist / 420 + m.rng.spread() * 0.15);
  strike(m, p, dx / len, dy / len, power, spin, m.tune.aiShotError);
}

/** Удар головой по воротам с лёта. */
export function headerShot(m: MatchState, p: Footballer): void {
  const dx = m.teams[p.team].targetGoalX - m.ball.x;
  const dy = PITCH_CY + m.rng.spread() * (GOAL_HALF_W - 6) - m.ball.y;
  const angle = Math.atan2(dy, dx) + aimError(m, p, p.n.hea, 0.3);
  const speed = 200 + 130 * p.n.hea;
  m.cues.push(CUE_HEADER, m.ball.x, 1);
  m.release(p, Math.cos(angle) * speed, Math.sin(angle) * speed, -10 + m.rng.spread() * 40, 0, -1);
  markShot(m, p, SHOT_HEADER, 0);
  p.show('header');
}

export function clampX(x: number): number {
  return x < 15 ? 15 : x > PITCH_W - 15 ? PITCH_W - 15 : x;
}
export function clampY(y: number): number {
  return y < 15 ? 15 : y > PITCH_H - 15 ? PITCH_H - 15 : y;
}
