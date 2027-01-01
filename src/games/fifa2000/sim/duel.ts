import { PITCH_CY } from '../core/constants';
import type { Footballer } from './footballer';
import { inOwnBox } from './keeper';
import { CONTROL_HEIGHT, type MatchState } from './matchState';
import { clearBall, headerShot } from './kicking';
import { flagOffside, judgeContact } from './rules';

/** Борьба: столкновения корпусом, отбор, подкат, приём и перехват мяча, игра головой. */

const BODY_DIST = 11;
const TACKLE_REACH = 19;
const SLIDE_REACH = 12;
const HEADER_MAX_Z = 31;
const HEADER_RADIUS = 11;
/** Выше этого мяч принимают корпусом, а не ногой (только анимация). */
const CHEST_Z = 7;
const CHEST_SPACE = 20;
/** До этой высоты корпус (и стенка) перекрывает сильный удар. */
const BLOCK_HEIGHT = 20;
/** Быстрее этого мяч не принять чужому — только заблокировать. */
const BLOCK_SPEED = 330;

/** Разводит тела; соперник, упёршийся в владельца, тормозит его и может оттеснить от мяча. */
export function resolveBodies(m: MatchState, dt: number): void {
  const players = m.players;
  for (let i = 0; i < 21; i++) {
    const a = players[i];
    for (let j = i + 1; j < 22; j++) {
      const b = players[j];
      const dx = b.x - a.x;
      if (dx > BODY_DIST || dx < -BODY_DIST) continue;
      const dy = b.y - a.y;
      const d2 = dx * dx + dy * dy;
      if (d2 >= BODY_DIST * BODY_DIST || d2 < 1e-6) continue;
      if (a.grounded || b.grounded || a.action === 'dive' || b.action === 'dive') continue;
      const d = Math.sqrt(d2);
      const push = (BODY_DIST - d) * 0.5;
      // Сильный двигает слабого.
      const wa = (0.25 + b.n.str) / (0.5 + a.n.str + b.n.str);
      const aHeld = a.action === 'hold';
      const bHeld = b.action === 'hold';
      const ka = aHeld ? 0 : bHeld ? 1 : wa;
      a.x -= (dx / d) * push * ka;
      a.y -= (dy / d) * push * ka;
      b.x += (dx / d) * push * (1 - ka);
      b.y += (dy / d) * push * (1 - ka);
      if (a.team !== b.team) {
        if (i === m.owner) lean(m, b, a, dt);
        else if (j === m.owner) lean(m, a, b, dt);
      }
    }
  }
}

function lean(m: MatchState, rival: Footballer, owner: Footballer, dt: number): void {
  if (owner.action === 'hold' || m.protectTimer > 0) return;
  owner.contactSlow = 0.72 + 0.2 * owner.n.str;
  if (!rival.shoulder || !rival.ready) return;
  const rate = 0.9 + 1.6 * (rival.n.str - owner.n.str) + 0.8 * (rival.n.tac - owner.n.dri);
  if (owner.action !== 'skill' && m.rng.chance(Math.max(0.15, rate) * dt)) {
    owner.stumble(0.25);
    owner.touchCooldown = 0.4;
    m.spill(rival.faceX * 60, rival.faceY * 60, 0, rival);
  }
}

/** Отбор стоя по мячу в ногах у соперника. Возвращает `false`, если выпад не начался. */
export function standTackle(m: MatchState, p: Footballer): boolean {
  if (!p.tryTackle(m.ball.x - p.x, m.ball.y - p.y)) return false;
  if (m.owner < 0) return true;
  const o = m.players[m.owner];
  if (o.team === p.team || o.action === 'hold' || m.protectTimer > 0) return true;
  const bx = m.ball.x - p.x;
  const by = m.ball.y - p.y;
  if (bx * bx + by * by > TACKLE_REACH * TACKLE_REACH) return true;

  let chance = 0.42 + 0.55 * (p.n.tac - o.n.dri) + 0.15 * (p.n.str - o.n.str);
  const behind = o.faceX * (p.x - o.x) + o.faceY * (p.y - o.y) < -4;
  if (behind) chance -= 0.16;
  if (o.action === 'skill') chance -= 0.3;
  if (!m.rng.chance(Math.max(0.06, chance))) {
    p.stumble(0.3);
    // Опоздал: по ногам чаще попадают сзади. В своей штрафной играют осторожнее.
    const clumsy = (behind ? 0.3 : 0.1) * (inOwnBox(m.teams[p.team], o.x, o.y) ? 0.5 : 1);
    if (m.rng.chance(clumsy) && judgeContact(m, p, o, 0.25 + 0.25 * m.rng.next() + (behind ? 0.15 : 0))) {
      o.knockDown(0.7);
    }
    return true;
  }
  o.stumble(0.35);
  o.touchCooldown = 0.5;
  if (m.rng.chance(0.3 + 0.45 * p.n.tac)) {
    m.gain(p);
  } else {
    m.spill(p.faceX * 110 + m.rng.spread() * 80, p.faceY * 110 + m.rng.spread() * 80, 0, p);
    p.touchCooldown = 0.15;
  }
  return true;
}

/** Контакт скользящего игрока с мячом или соперником. Вызывать каждый шаг. */
export function resolveSlides(m: MatchState): void {
  const ball = m.ball;
  for (let i = 0; i < 22; i++) {
    const p = m.players[i];
    if (p.action !== 'slide' || p.slideSpent) continue;
    const footX = p.x + p.faceX * 8;
    const footY = p.y + p.faceY * 8;
    const dx = ball.x - footX;
    const dy = ball.y - footY;
    const onBall = dx * dx + dy * dy < SLIDE_REACH * SLIDE_REACH && ball.z < 10;

    if (m.owner < 0) {
      if (onBall && p.touchCooldown <= 0) {
        p.slideSpent = true;
        m.spill(p.faceX * 190, p.faceY * 190, 25, p);
        p.touchCooldown = 0.4;
      }
      continue;
    }
    const o = m.players[m.owner];
    if (o.team === p.team || o.action === 'hold' || m.protectTimer > 0) continue;

    // Сзади: подкат идёт в ту же сторону, куда бежит владелец.
    const behind = p.faceX * o.faceX + p.faceY * o.faceY > 0.45;
    const rash = 0.25 * m.rng.next() + 0.1 * p.n.agg;
    if (onBall) {
      p.slideSpent = true;
      let chance = 0.6 + 0.4 * (p.n.tac - o.n.dri);
      if (o.action === 'skill') chance -= 0.4;
      if (m.rng.chance(Math.max(0.1, chance))) {
        o.knockDown(0.6);
        o.touchCooldown = 0.7;
        p.touchCooldown = 0.5;
        m.spill(p.faceX * 170 + m.rng.spread() * 60, p.faceY * 170 + m.rng.spread() * 60, 20, p);
        // Мяч сыгран, но сзади через ноги — судья может решить иначе.
        if (behind && m.rng.chance(0.55 * m.tune.strictness)) judgeContact(m, p, o, 0.4 + rash);
      } else if (behind) {
        // Сзади и без мяча — только по ногам.
        o.knockDown(0.7);
        o.touchCooldown = 0.8;
        m.spill(o.vx * 0.5, o.vy * 0.5, 0, o);
        judgeContact(m, p, o, 0.6 + rash);
      }
      if (m.phase !== 'play') return;
      continue;
    }
    const bx = o.x - p.x;
    const by = o.y - p.y;
    if (bx * bx + by * by < 90 && o.action !== 'skill') {
      // Сбил игрока мимо мяча.
      p.slideSpent = true;
      o.knockDown(0.7);
      o.touchCooldown = 0.8;
      m.spill(o.vx * 0.5, o.vy * 0.5, 0, o);
      judgeContact(m, p, o, 0.45 + (behind ? 0.3 : 0) + rash);
      if (m.phase !== 'play') return;
    }
  }
}

/** Кто из 22 первым дотянулся до свободного мяча на этом шаге. */
export function resolveTouches(m: MatchState): void {
  const ball = m.ball;
  if (m.owner >= 0 || ball.z > HEADER_MAX_Z || m.penaltyTimer > 0) return;
  const header = ball.z >= CONTROL_HEIGHT;
  const speed = Math.sqrt(ball.vx * ball.vx + ball.vy * ball.vy);
  const passTeam = m.receiver >= 0 ? m.players[m.receiver].team : -1;
  const sx = ball.x - ball.prevX;
  const sy = ball.y - ball.prevY;
  const len2 = sx * sx + sy * sy;

  let best = -1;
  let bestScore = 1e9;
  for (let i = 0; i < 22; i++) {
    const p = m.players[i];
    if (p.touchCooldown > 0 || i === m.noRetouch) continue;
    if (p.action !== 'run' && p.action !== 'tackle' && p.action !== 'skill') continue;
    // Свой пас и свой удар партнёры пропускают.
    if (speed > 190 && i !== m.receiver) {
      if (p.team === passTeam) continue;
      if (speed > BLOCK_SPEED && p.team === m.players[m.lastTouch].team) continue;
    }
    // Сильный удар головой не остановить — только заслонить корпусом, стоя на пути.
    if (header && speed > BLOCK_SPEED && ball.z > BLOCK_HEIGHT) continue;
    // Расстояние до отрезка, который мяч прошёл за шаг.
    let t = len2 > 0 ? ((p.x - ball.prevX) * sx + (p.y - ball.prevY) * sy) / len2 : 1;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const dx = p.x - (ball.prevX + sx * t);
    const dy = p.y - (ball.prevY + sy * t);
    const d = Math.sqrt(dx * dx + dy * dy);
    const radius = header ? HEADER_RADIUS : i === m.receiver ? 14 : 9 + 3 * p.n.dri;
    if (d > radius) continue;
    const score = header ? d * 0.3 - 9 * p.n.hea - 4 * p.n.str + m.rng.next() * 5 : d;
    if (score < bestScore) {
      bestScore = score;
      best = i;
    }
  }
  if (best < 0) return;
  const p = m.players[best];
  if (flagOffside(m, p)) return;
  if (header && speed <= BLOCK_SPEED) headBall(m, p);
  else controlBall(m, p, speed);
}

function controlBall(m: MatchState, p: Footballer, speed: number): void {
  const ball = m.ball;
  const foreign = p.team !== m.players[m.lastTouch].team;
  if (foreign && speed > BLOCK_SPEED) {
    // Удар в упор: защитник либо подставляет ногу, либо не успевает.
    p.touchCooldown = 0.3;
    if (m.rng.chance(p.task === 'setPiece' ? 0.9 : 0.3 + 0.28 * p.n.awr)) {
      // Рикошет за лицевую — угловой.
      const deflect = inOwnBox(m.teams[p.team], p.x, p.y) && m.rng.chance(0.4);
      if (deflect) {
        const side = ball.y < PITCH_CY ? -1 : 1;
        m.spill(ball.vx * 0.55, side * (190 + 90 * m.rng.next()), 90 + 60 * m.rng.next(), p);
        return;
      }
      const back = -0.15 - 0.2 * m.rng.next();
      m.spill(
        ball.vx * back + m.rng.spread() * 130, ball.vy * back + m.rng.spread() * 130,
        40 * m.rng.next(), p,
      );
    }
    return;
  }
  // Тяжёлое первое касание.
  const rough = speed > 200 ? ((speed - 200) / 300) * (1.25 - p.n.dri) * m.tune.roughTouch : 0;
  if (m.rng.chance(rough)) {
    p.touchCooldown = 0.25;
    m.spill(ball.vx * 0.3 + p.vx * 0.5, ball.vy * 0.3 + p.vy * 0.5, 0, p);
    return;
  }
  if (m.ball.z > CHEST_Z) p.show('chest');
  m.gain(p);
}

function headBall(m: MatchState, p: Footballer): void {
  p.show('header');
  const team = m.teams[p.team];
  const toGoal = Math.abs(team.targetGoalX - p.x);
  const toOwn = Math.abs(team.ownGoalX - p.x);
  const human = p.index === m.controlled && p.team === m.humanTeam;
  if (toGoal < 210 && Math.abs(p.y - PITCH_CY) < 190 && (!human || m.wantsHeader)) {
    headerShot(m, p);
    return;
  }
  // Адресат без опеки принимает навес на грудь.
  if (m.receiver === p.index && m.nearestOpponent(p.team, p.x, p.y, false) > CHEST_SPACE) {
    p.show('chest');
    m.gain(p);
    return;
  }
  if (toOwn < 260 && m.receiver !== p.index) {
    // Под давлением у своих ворот безопаснее выбить за лицевую.
    if (toOwn < 75 && Math.abs(p.y - PITCH_CY) > 55 && m.rng.chance(0.5)) {
      m.spill(-team.dir * 170, Math.sign(p.y - PITCH_CY) * 90, 60, p);
      return;
    }
    clearBall(m, p);
    m.ball.vx *= 0.55;
    m.ball.vy *= 0.55;
    m.ball.vz = 110;
    return;
  }
  // Сбросить себе под ноги.
  p.show('chest');
  m.spill(p.vx * 0.7 + team.dir * 25, p.vy * 0.7, -30, p);
  p.touchCooldown = 0.12;
}
