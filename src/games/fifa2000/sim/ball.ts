import { PITCH_CX, PITCH_CY } from '../core/constants';
import { PUDDLE_BOUNCE, PUDDLE_DRAG, type Surface, SURFACES, inPuddle } from './weather';

/** 2.5D-физика мяча: плоские координаты поля (x, y) + высота z ≥ 0. Единицы — u и u/с. */

export const BALL_R = 3;

const GRAVITY = 300;
const BOUNCE = 0.58;
/** Доля горизонтальной скорости, остающаяся после касания газона. */
const BOUNCE_GRIP = 0.84;
/** Ниже этой вертикальной скорости мяч перестаёт прыгать и катится. */
const MIN_BOUNCE_VZ = 22;
const ROLL_FRICTION = 48;
const ROLL_DRAG = 0.45;
/** Квадратичное сопротивление воздуха, 1/u. */
const AIR_DRAG = 0.0007;

/** Подкрутка — угловая скорость поворота вектора скорости, рад/с. */
const SPIN_MAX = 1.2;
const SPIN_GAIN = 4.5;
const SPIN_DECAY = 1.1;
const SPIN_ON_GROUND = 0.35;
/** Подъём мяча при оттяжке крестовины назад, u/с². */
const AFTERTOUCH_LIFT = 190;

/** Сдвиг за один подшаг меньше радиуса штанги — мяч не проскакивает сквозь неё. */
const MAX_SUBSTEP_MOVE = 3.5;

export class Ball {
  x = PITCH_CX;
  y = PITCH_CY;
  z = 0;
  vx = 0;
  vy = 0;
  vz = 0;
  spin = 0;

  /** Положение на прошлом шаге — для интерполяции рендера. */
  prevX = PITCH_CX;
  prevY = PITCH_CY;
  prevZ = 0;
  /** x до последнего подшага — для фиксации пересечения линии ворот. */
  lastX = PITCH_CX;

  /** Остаток окна подкрутки, с. */
  aftertouch = 0;
  private curlScale = 1;

  /** Покрытие: меняется погодой через `MatchState.applySettings()`. */
  surface: Surface = SURFACES.clear;
  puddles: Float32Array | null = null;

  /** Самый сильный отскок за шаг, u/с; читает и обнуляет `MatchSim`. */
  thud = 0;

  /** Пройденный путь — фаза анимации вращения. */
  rolled = 0;

  beginStep(): void {
    this.prevX = this.x;
    this.prevY = this.y;
    this.prevZ = this.z;
  }

  place(x: number, y: number): void {
    this.x = this.prevX = this.lastX = x;
    this.y = this.prevY = y;
    this.z = this.prevZ = 0;
    this.stop();
  }

  stop(): void {
    this.vx = this.vy = this.vz = 0;
    this.spin = 0;
    this.aftertouch = 0;
  }

  /** @param curlScale множитель подкрутки от характеристики `cur`. */
  kick(vx: number, vy: number, vz: number, aftertouchWindow: number, curlScale: number): void {
    this.vx = vx;
    this.vy = vy;
    this.vz = vz;
    this.spin = 0;
    this.aftertouch = aftertouchWindow;
    this.curlScale = curlScale;
  }

  /**
   * Ввод сразу после удара: поперёк полёта — подкрутка, назад — подъём мяча.
   * Направление — в координатах поля.
   */
  applyAftertouch(dirX: number, dirY: number, dt: number): void {
    if (this.aftertouch <= 0) return;
    this.aftertouch -= dt;
    const speed = Math.sqrt(this.vx * this.vx + this.vy * this.vy);
    if (speed < 1) return;
    const across = (this.vx * dirY - this.vy * dirX) / speed;
    const along = (this.vx * dirX + this.vy * dirY) / speed;
    const limit = SPIN_MAX * this.curlScale;
    const spin = this.spin + across * SPIN_GAIN * this.curlScale * dt;
    this.spin = spin > limit ? limit : spin < -limit ? -limit : spin;
    if (along < -0.3 && this.z > 0) this.vz -= along * AFTERTOUCH_LIFT * dt;
  }

  private wet(): boolean {
    return this.surface.puddles && this.puddles !== null && inPuddle(this.puddles, this.x, this.y);
  }

  substeps(dt: number): number {
    const speed = Math.sqrt(this.vx * this.vx + this.vy * this.vy + this.vz * this.vz);
    return Math.max(1, Math.ceil((speed * dt) / MAX_SUBSTEP_MOVE));
  }

  step(dt: number): void {
    this.lastX = this.x;
    const speed = Math.sqrt(this.vx * this.vx + this.vy * this.vy);
    const airborne = this.z > 0 || this.vz > 0;

    if (this.spin !== 0) {
      const turn = this.spin * (airborne ? 1 : SPIN_ON_GROUND) * dt;
      const cos = Math.cos(turn);
      const sin = Math.sin(turn);
      const vx = this.vx;
      this.vx = vx * cos - this.vy * sin;
      this.vy = vx * sin + this.vy * cos;
      this.spin -= this.spin * SPIN_DECAY * dt;
    }

    if (airborne) {
      const keep = 1 - AIR_DRAG * speed * dt;
      this.vx *= keep;
      this.vy *= keep;
      this.vz -= GRAVITY * dt;
      this.z += this.vz * dt;
      if (this.z <= 0) {
        this.z = 0;
        if (this.vz < -MIN_BOUNCE_VZ) {
          const soft = this.wet() ? PUDDLE_BOUNCE : 1;
          if (-this.vz > this.thud) this.thud = -this.vz;
          this.vz = -this.vz * BOUNCE * this.surface.bounce * soft;
          this.vx *= BOUNCE_GRIP;
          this.vy *= BOUNCE_GRIP;
        } else {
          this.vz = 0;
        }
      }
    } else if (speed > 0) {
      const drag = this.surface.roll * (this.wet() ? PUDDLE_DRAG : 1);
      const loss = (ROLL_FRICTION + ROLL_DRAG * speed) * drag * dt;
      const keep = loss >= speed ? 0 : 1 - loss / speed;
      this.vx *= keep;
      this.vy *= keep;
    }

    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.rolled += speed * dt;
  }
}
