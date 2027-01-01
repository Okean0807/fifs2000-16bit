import type { PlayerData } from '../types/contracts';
import { BOARD_DIST, PITCH_H, PITCH_W } from '../core/constants';

/** Движение, стамина и финт одного футболиста. О мяче и правилах не знает. */

const BOARD_GAP = 5;

const SPEED_BASE = 92;
const SPEED_STAT = 36;
const SPRINT_MULT = 1.36;
const DRIBBLE_SLOWDOWN = 0.93;
const CHARGE_SLOWDOWN = 0.85;
const ACCEL_BASE = 420;
const ACCEL_STAT = 420;

const SPRINT_DRAIN = 0.17;
const SPRINT_DRAIN_STAT = 0.1;
const STAMINA_REGEN = 0.07;
/** После полного истощения спринт недоступен, пока не восстановится этот запас. */
const SPRINT_UNLOCK = 0.15;

const SKILL_TIME = 0.24;
const SKILL_COOLDOWN = 0.8;
const SKILL_COST = 0.07;
const SKILL_SPEED = 265;

/** Сколько секунд после удара футболист не управляется (идёт замах). */
const KICK_RECOVERY = 0.24;

export class Footballer {
  x = 0;
  y = 0;
  vx = 0;
  vy = 0;
  prevX = 0;
  prevY = 0;
  /** Единичный вектор взгляда в координатах поля. */
  faceX = 1;
  faceY = 0;

  /** 0..1 */
  stamina = 1;
  sprinting = false;
  private exhausted = false;

  skillTimer = 0;
  private skillCooldown = 0;
  kickTimer = 0;

  /** Пройденный путь — фаза анимации бега. */
  runDistance = 0;

  constructor(readonly data: PlayerData) {}

  place(x: number, y: number, faceX: number, faceY: number): void {
    this.x = this.prevX = x;
    this.y = this.prevY = y;
    this.vx = this.vy = 0;
    this.faceX = faceX;
    this.faceY = faceY;
    this.skillTimer = this.kickTimer = 0;
  }

  get speed(): number {
    return Math.sqrt(this.vx * this.vx + this.vy * this.vy);
  }

  /** Финт: рывок в сторону ввода. Возвращает `false`, если он ещё недоступен. */
  trySkill(dirX: number, dirY: number): boolean {
    if (this.skillCooldown > 0 || this.kickTimer > 0 || this.stamina < SKILL_COST) return false;
    this.turnTo(dirX, dirY);
    this.skillTimer = SKILL_TIME;
    this.skillCooldown = SKILL_COOLDOWN;
    this.stamina -= SKILL_COST;
    return true;
  }

  startKick(): void {
    this.kickTimer = KICK_RECOVERY;
    this.skillTimer = 0;
  }

  /** Мгновенно повернуться; нулевой вектор игнорируется. */
  turnTo(dirX: number, dirY: number): void {
    const len = Math.sqrt(dirX * dirX + dirY * dirY);
    if (len < 0.1) return;
    this.faceX = dirX / len;
    this.faceY = dirY / len;
  }

  update(
    dt: number, dirX: number, dirY: number,
    wantsSprint: boolean, hasBall: boolean, charging: boolean,
  ): void {
    this.prevX = this.x;
    this.prevY = this.y;
    const stats = this.data.stats;

    if (this.skillCooldown > 0) this.skillCooldown -= dt;
    const moving = dirX * dirX + dirY * dirY > 0.01;

    if (this.stamina <= 0) this.exhausted = true;
    else if (this.stamina >= SPRINT_UNLOCK) this.exhausted = false;
    this.sprinting = wantsSprint && moving && !this.exhausted && this.kickTimer <= 0;

    let targetVx = 0;
    let targetVy = 0;
    if (this.kickTimer > 0) {
      this.kickTimer -= dt;
    } else if (this.skillTimer > 0) {
      this.skillTimer -= dt;
      targetVx = this.faceX * SKILL_SPEED;
      targetVy = this.faceY * SKILL_SPEED;
    } else if (moving) {
      this.turnTo(dirX, dirY);
      let max = SPEED_BASE + (SPEED_STAT * stats.spd) / 99;
      if (this.sprinting) max *= SPRINT_MULT;
      if (hasBall) max *= DRIBBLE_SLOWDOWN;
      if (charging) max *= CHARGE_SLOWDOWN;
      targetVx = dirX * max;
      targetVy = dirY * max;
    }

    let accel = ACCEL_BASE + (ACCEL_STAT * stats.acc) / 99;
    if (this.skillTimer > 0) accel *= 5;
    const dvx = targetVx - this.vx;
    const dvy = targetVy - this.vy;
    const dv = Math.sqrt(dvx * dvx + dvy * dvy);
    const k = dv <= accel * dt ? 1 : (accel * dt) / dv;
    this.vx += dvx * k;
    this.vy += dvy * k;

    if (this.sprinting) {
      this.stamina -= (SPRINT_DRAIN - (SPRINT_DRAIN_STAT * stats.sta) / 99) * dt;
      if (this.stamina < 0) this.stamina = 0;
    } else {
      this.stamina += STAMINA_REGEN * dt;
      if (this.stamina > 1) this.stamina = 1;
    }

    this.x += this.vx * dt;
    this.y += this.vy * dt;
    const limit = BOARD_DIST - BOARD_GAP;
    if (this.x < -limit) this.x = -limit;
    else if (this.x > PITCH_W + limit) this.x = PITCH_W + limit;
    if (this.y < -limit) this.y = -limit;
    else if (this.y > PITCH_H + limit) this.y = PITCH_H + limit;
    this.runDistance += this.speed * dt;
  }
}
