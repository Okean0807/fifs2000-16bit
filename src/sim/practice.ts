import type { PlayerData } from '../types/contracts';
import type { InputManager } from '../core/input';
import {
  BOARD_DIST, GOAL_AREA_D, GOAL_AREA_HALF_W, GOAL_HALF_W, PITCH_CX, PITCH_CY, PITCH_H, PITCH_W,
} from '../core/constants';
import { BALL_R, Ball } from './ball';
import { Footballer } from './footballer';
import { GoalFrame } from './goal';

/**
 * Сцена Спринта 1.1: один футболист, мяч и двое ворот. Человек атакует вправо.
 * В Спринте 1.2 её место займёт полноценный матч 11v11.
 */

export type PracticePhase = 'play' | 'goal' | 'out';
export type ChargeKind = 'none' | 'lob' | 'shot';

const GOAL_PAUSE = 2.2;
const OUT_PAUSE = 1;

const CONTROL_RADIUS = 12;
const CONTROL_HEIGHT = 14;
/** После удара мяч нельзя сразу подобрать. */
const TOUCH_COOLDOWN = 0.3;
const DRIBBLE_DIST = 8;
const DRIBBLE_SPRINT_DIST = 12;
const DRIBBLE_STIFFNESS = 0.3;

const CHARGE_TIME = 0.75;

const PASS_SPEED = 300;
const THROUGH_SPEED = 410;
const THROUGH_LIFT = 38;
const AFTERTOUCH_SHOT = 0.5;
const AFTERTOUCH_LOB = 0.55;
const AFTERTOUCH_THROUGH = 0.25;

/** Аркадная доводка удара в створ: дальность и косинус допустимого угла. */
const AIM_RANGE = 430;
const AIM_COS = 0.78;

export class PracticeSim {
  readonly ball = new Ball();
  readonly player: Footballer;

  homeScore = 0;
  awayScore = 0;
  /** Секунды игрового времени. */
  clock = 0;
  phase: PracticePhase = 'play';
  hasBall = false;
  charge: ChargeKind = 'none';
  /** Заряд удара или навеса, 0..1. */
  power = 0;

  private phaseTimer = 0;
  private touchCooldown = 0;
  private readonly leftGoal = new GoalFrame(-1);
  private readonly rightGoal = new GoalFrame(1);
  // Результат прицеливания: поля вместо временного объекта.
  private aimX = 1;
  private aimY = 0;

  constructor(playerData: PlayerData) {
    this.player = new Footballer(playerData);
    this.kickOff();
  }

  update(dt: number, input: InputManager): void {
    this.clock += this.phase === 'play' ? dt : 0;
    if (this.touchCooldown > 0) this.touchCooldown -= dt;

    this.handleActions(input);
    this.player.update(
      dt, input.dirX, input.dirY, input.Z.down, this.hasBall, this.charge !== 'none',
    );
    this.updateBall(dt, input);

    if (this.phase !== 'play') {
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0) this.restart();
    }
  }

  private handleActions(input: InputManager): void {
    const p = this.player;
    if (input.X.justPressed && this.charge === 'none') p.trySkill(input.dirX, input.dirY);
    if (!this.hasBall) {
      this.cancelCharge();
      return;
    }

    if (this.charge === 'none') {
      if (input.B.justPressed) {
        this.pass(input);
        return;
      }
      if (input.Y.justPressed) {
        this.throughBall(input);
        return;
      }
      if (input.C.justPressed) this.charge = 'shot';
      else if (input.A.justPressed) this.charge = 'lob';
      else return;
    }

    const button = this.charge === 'shot' ? input.C : input.A;
    this.power = Math.min(1, button.holdTime / CHARGE_TIME);
    if (button.down) return;
    if (this.charge === 'shot') this.shoot(input);
    else this.lob(input);
  }

  private cancelCharge(): void {
    this.charge = 'none';
    this.power = 0;
  }

  private pass(input: InputManager): void {
    this.player.turnTo(input.dirX, input.dirY);
    const speed = PASS_SPEED * (0.9 + (0.2 * this.player.data.stats.pas) / 99);
    this.release(this.player.faceX * speed, this.player.faceY * speed, 0, 0);
  }

  private throughBall(input: InputManager): void {
    this.player.turnTo(input.dirX, input.dirY);
    const speed = THROUGH_SPEED * (0.9 + (0.2 * this.player.data.stats.pas) / 99);
    this.release(
      this.player.faceX * speed, this.player.faceY * speed, THROUGH_LIFT, AFTERTOUCH_THROUGH,
    );
  }

  private lob(input: InputManager): void {
    this.player.turnTo(input.dirX, input.dirY);
    const speed = 170 + 190 * this.power;
    this.release(
      this.player.faceX * speed, this.player.faceY * speed, 150 + 75 * this.power, AFTERTOUCH_LOB,
    );
  }

  private shoot(input: InputManager): void {
    const p = this.player;
    p.turnTo(input.dirX, input.dirY);
    this.aimShot(input.dirY);
    const speed = (330 + 210 * this.power) * (0.88 + (0.2 * p.data.stats.pow) / 99);
    // Сильный удар при полном заряде поднимается до уровня перекладины.
    const lift = 20 + 105 * this.power * this.power;
    this.release(this.aimX * speed, this.aimY * speed, lift, AFTERTOUCH_SHOT);
  }

  /** Если футболист смотрит в сторону ворот, направляет удар в створ; угол выбирает крестовина. */
  private aimShot(dirY: number): void {
    const p = this.player;
    this.aimX = p.faceX;
    this.aimY = p.faceY;
    const goalX = p.faceX >= 0 ? PITCH_W : 0;
    const dx = goalX - this.ball.x;
    const dy = PITCH_CY - this.ball.y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (dist > AIM_RANGE || dist < 1) return;
    if ((dx * p.faceX + dy * p.faceY) / dist < AIM_COS) return;

    const cornerY = dirY * (GOAL_HALF_W - 9);
    const ty = dy + cornerY;
    const len = Math.sqrt(dx * dx + ty * ty);
    if (len < 1) return;
    this.aimX = dx / len;
    this.aimY = ty / len;
  }

  private release(vx: number, vy: number, vz: number, aftertouch: number): void {
    const curl = 0.6 + (0.4 * this.player.data.stats.cur) / 99;
    this.ball.kick(vx, vy, vz, aftertouch, curl);
    this.player.startKick();
    this.hasBall = false;
    this.touchCooldown = TOUCH_COOLDOWN;
    this.cancelCharge();
  }

  private updateBall(dt: number, input: InputManager): void {
    const ball = this.ball;
    const p = this.player;
    ball.beginStep();

    if (!this.hasBall && this.phase === 'play' && this.touchCooldown <= 0) {
      const dx = ball.x - p.x;
      const dy = ball.y - p.y;
      if (dx * dx + dy * dy < CONTROL_RADIUS * CONTROL_RADIUS && ball.z < CONTROL_HEIGHT) {
        this.hasBall = true;
        ball.stop();
      }
    }

    if (this.hasBall) {
      this.dribble(dt);
      this.checkBounds();
      return;
    }

    ball.applyAftertouch(input.dirX, input.dirY, dt);
    const steps = ball.substeps(dt);
    const subDt = dt / steps;
    for (let i = 0; i < steps; i++) {
      ball.step(subDt);
      this.bounceOffBoards();
      this.checkBounds();
    }
  }

  private dribble(dt: number): void {
    const ball = this.ball;
    const p = this.player;
    const dist = p.sprinting ? DRIBBLE_SPRINT_DIST : DRIBBLE_DIST;
    ball.lastX = ball.x;
    const dx = p.x + p.faceX * dist - ball.x;
    const dy = p.y + p.faceY * dist - ball.y;
    // Сначала переносим мяч вместе с игроком, затем подтягиваем к ноге.
    ball.x += p.vx * dt + (dx - p.vx * dt) * DRIBBLE_STIFFNESS;
    ball.y += p.vy * dt + (dy - p.vy * dt) * DRIBBLE_STIFFNESS;
    ball.z *= 0.6;
    if (ball.z < 0.1) ball.z = 0;
    ball.vx = p.vx;
    ball.vy = p.vy;
    ball.vz = 0;
    ball.rolled += p.speed * dt;
  }

  /** Ворота, гол и выход за линии. */
  private checkBounds(): void {
    const ball = this.ball;
    const inLeft = this.leftGoal.collide(ball);
    const inRight = this.rightGoal.collide(ball);
    if (this.phase !== 'play') return;

    if (inLeft || inRight) {
      if (inRight) this.homeScore++;
      else this.awayScore++;
      this.endPlay('goal', GOAL_PAUSE);
      return;
    }
    const out =
      ball.x < -BALL_R || ball.x > PITCH_W + BALL_R || ball.y < -BALL_R || ball.y > PITCH_H + BALL_R;
    // Мяч между штангами, но ещё не целиком за линией, сюда не попадает.
    if (out && !this.leftGoal.ballInside && !this.rightGoal.ballInside) {
      this.endPlay('out', OUT_PAUSE);
    }
  }

  private endPlay(phase: PracticePhase, pause: number): void {
    this.phase = phase;
    this.phaseTimer = pause;
    this.hasBall = false;
    this.ball.aftertouch = 0;
    this.cancelCharge();
  }

  private bounceOffBoards(): void {
    const b = this.ball;
    const limit = BOARD_DIST - BALL_R;
    if (b.x < -limit || b.x > PITCH_W + limit) {
      b.x = b.x < 0 ? -limit : PITCH_W + limit;
      b.vx *= -0.35;
    }
    if (b.y < -limit || b.y > PITCH_H + limit) {
      b.y = b.y < 0 ? -limit : PITCH_H + limit;
      b.vy *= -0.35;
    }
  }

  private restart(): void {
    if (this.phase === 'goal') {
      this.kickOff();
      return;
    }
    // Упрощённое возобновление: настоящие ауты, угловые и удары от ворот — Спринт 1.3.
    const b = this.ball;
    if (b.x < 0 || b.x > PITCH_W) {
      const side = b.y < PITCH_CY ? -1 : 1;
      b.place(b.x < 0 ? GOAL_AREA_D : PITCH_W - GOAL_AREA_D, PITCH_CY + side * GOAL_AREA_HALF_W * 0.6);
    } else {
      b.place(b.x, b.y < PITCH_CY ? 6 : PITCH_H - 6);
    }
    this.resume();
  }

  private kickOff(): void {
    this.ball.place(PITCH_CX, PITCH_CY);
    this.player.place(PITCH_CX - 40, PITCH_CY, 1, 0);
    this.resume();
  }

  private resume(): void {
    this.leftGoal.reset();
    this.rightGoal.reset();
    this.phase = 'play';
    this.phaseTimer = 0;
    this.touchCooldown = 0;
    this.hasBall = false;
  }
}
