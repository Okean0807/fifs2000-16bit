import { GOAL_DEPTH, GOAL_H, GOAL_HALF_W, PITCH_CY, PITCH_W } from '../core/constants';
import { BALL_R, type Ball } from './ball';

/** Столкновения мяча с одними воротами: штанги, перекладина, сетка изнутри и снаружи. */

const CONTACT = BALL_R + 1.5;
const POST_BOUNCE = 0.62;
const NET_BOUNCE = 0.12;
const NET_DRAG = 0.55;

export class GoalFrame {
  /** Мяч вошёл через створ и находится внутри. */
  ballInside = false;
  /** Сила ударов о каркас и сетку с прошлого чтения, u/с; обнуляет `MatchSim`. */
  woodwork = 0;
  netting = 0;

  /** @param dir −1 — левые ворота, +1 — правые. */
  constructor(private readonly dir: -1 | 1) {}

  reset(): void {
    this.ballInside = false;
  }

  /** Вызывать после каждого подшага. Возвращает `true`, пока мяч целиком за линией в воротах. */
  collide(ball: Ball): boolean {
    const dir = this.dir;
    const lineX = dir > 0 ? PITCH_W : 0;
    // Локальные оси: depth — вглубь ворот, across — вдоль линии.
    let depth = (ball.x - lineX) * dir;
    let across = ball.y - PITCH_CY;
    if (depth < -CONTACT) {
      this.ballInside = false;
      return false;
    }
    if (depth > GOAL_DEPTH + CONTACT || Math.abs(across) > GOAL_HALF_W + CONTACT) return false;

    let vDepth = ball.vx * dir;
    let vAcross = ball.vy;
    const lastDepth = (ball.lastX - lineX) * dir;
    const postY = across < 0 ? -GOAL_HALF_W : GOAL_HALF_W;

    // Штанга — вертикальный цилиндр.
    const postDy = across - postY;
    const postDist = Math.sqrt(depth * depth + postDy * postDy);
    if (ball.z < GOAL_H && postDist < CONTACT && postDist > 0.001) {
      const nx = depth / postDist;
      const ny = postDy / postDist;
      const into = vDepth * nx + vAcross * ny;
      if (into < 0) {
        vDepth -= (1 + POST_BOUNCE) * into * nx;
        vAcross -= (1 + POST_BOUNCE) * into * ny;
        if (-into > this.woodwork) this.woodwork = -into;
      }
      depth = nx * CONTACT;
      across = postY + ny * CONTACT;
    } else if (Math.abs(across) < GOAL_HALF_W) {
      // Перекладина — горизонтальный цилиндр.
      const barDz = ball.z - GOAL_H;
      const barDist = Math.sqrt(depth * depth + barDz * barDz);
      if (barDist < CONTACT && barDist > 0.001) {
        const nx = depth / barDist;
        const nz = barDz / barDist;
        const into = vDepth * nx + ball.vz * nz;
        if (into < 0) {
          vDepth -= (1 + POST_BOUNCE) * into * nx;
          ball.vz -= (1 + POST_BOUNCE) * into * nz;
          if (-into > this.woodwork) this.woodwork = -into;
        }
        depth = nx * CONTACT;
        ball.z = GOAL_H + nz * CONTACT;
      }
    }

    if (lastDepth <= 0 && depth > 0 && Math.abs(across) < GOAL_HALF_W && ball.z < GOAL_H) {
      this.ballInside = true;
    } else if (depth <= 0) {
      this.ballInside = false;
    }

    if (this.ballInside) {
      if (depth > GOAL_DEPTH - BALL_R) {
        if (vDepth > this.netting) this.netting = vDepth;
        depth = GOAL_DEPTH - BALL_R;
        vDepth *= -NET_BOUNCE;
        vAcross *= NET_DRAG;
      }
      const limit = GOAL_HALF_W - BALL_R;
      if (Math.abs(across) > limit) {
        across = across < 0 ? -limit : limit;
        vAcross *= -NET_BOUNCE;
        vDepth *= NET_DRAG;
      }
      if (ball.z > GOAL_H - BALL_R) {
        ball.z = GOAL_H - BALL_R;
        if (ball.vz > 0) ball.vz *= -NET_BOUNCE;
      }
    } else if (
      depth > 0 && depth < GOAL_DEPTH && Math.abs(across) < GOAL_HALF_W && ball.z < GOAL_H
    ) {
      // Снаружи: выталкиваем через ближайшую грань.
      const toRear = GOAL_DEPTH - depth;
      const toSide = GOAL_HALF_W - Math.abs(across);
      const toRoof = GOAL_H - ball.z;
      // Снаружи сетка шуршит тише.
      const hit = 0.5 * Math.sqrt(vDepth * vDepth + vAcross * vAcross);
      if (hit > this.netting) this.netting = hit;
      if (toRoof <= toRear && toRoof <= toSide) {
        ball.z = GOAL_H;
        if (ball.vz < 0) ball.vz *= -NET_BOUNCE;
        vDepth *= NET_DRAG;
      } else if (toSide <= toRear) {
        across = postY;
        vAcross *= -NET_BOUNCE;
      } else {
        depth = GOAL_DEPTH;
        vDepth *= -NET_BOUNCE;
      }
    }

    ball.x = lineX + depth * dir;
    ball.y = PITCH_CY + across;
    ball.vx = vDepth * dir;
    ball.vy = vAcross;
    return this.ballInside && depth > BALL_R;
  }
}
