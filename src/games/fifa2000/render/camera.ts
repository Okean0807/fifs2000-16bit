import type { CameraMode } from '../types/contracts';
import type { Vec2, ViewTransform } from '../../../console/input';
import { FIXED_DT, PITCH_CX, PITCH_CY, PITCH_H, PITCH_W, VIEW_H, VIEW_W } from '../core/constants';

/**
 * Проекции поля. Физика о них не знает: режим камеры влияет только на этот файл
 * и на поворот ввода (`screenDirToWorld`, вызывается из `InputManager.poll`).
 *
 * side:  sx = x                      sy = y − z
 * iso:   sx = x·cosθ + y·sinθ        sy = (−x·sinθ + y·cosθ)·scaleY − z
 *
 * В iso правые ворота уходят вправо-вверх, левые — влево-вниз, как в FIFA 98 на Sega.
 */

/** Пикселей на единицу поля: тот же участок, что был в 480×270, но крупнее. */
export const PX_PER_UNIT = 4 / 3;
/** Половина кадра в единицах поля. */
const HALF_W = VIEW_W / 2 / PX_PER_UNIT;
const HALF_H = VIEW_H / 2 / PX_PER_UNIT;

export const ISO_THETA = (28 * Math.PI) / 180;
export const ISO_SCALE_Y = 0.62;
const COS = Math.cos(ISO_THETA);
const SIN = Math.sin(ISO_THETA);

// ── Чистая математика проекций (без смещения камеры) ──

export function projectX(mode: CameraMode, x: number, y: number): number {
  return (mode === 'iso' ? x * COS + y * SIN : x) * PX_PER_UNIT;
}

export function projectY(mode: CameraMode, x: number, y: number, z: number): number {
  return (mode === 'iso' ? (y * COS - x * SIN) * ISO_SCALE_Y - z : y - z) * PX_PER_UNIT;
}

/** Обратная проекция точки газона (z = 0). */
export function unprojectX(mode: CameraMode, sx: number, sy: number): number {
  return (mode === 'iso' ? sx * COS - (sy / ISO_SCALE_Y) * SIN : sx) / PX_PER_UNIT;
}

export function unprojectY(mode: CameraMode, sx: number, sy: number): number {
  return (mode === 'iso' ? sx * SIN + (sy / ISO_SCALE_Y) * COS : sy) / PX_PER_UNIT;
}

/** Глубина для сортировки спрайтов: больше — ближе к зрителю. */
export function depthOf(mode: CameraMode, x: number, y: number): number {
  return projectY(mode, x, y, 0);
}

/** Прямоугольник поля, в котором может находиться центр экрана. */
export interface FocusBounds {
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
}

/** На сколько единиц поля экран в виде side может выйти за линии: чтобы были видны трибуны. */
const SIDE_MARGIN = 120;

export const FOCUS_BOUNDS: Readonly<Record<CameraMode, FocusBounds>> = {
  side: {
    minX: HALF_W - SIDE_MARGIN,
    maxX: PITCH_W - HALF_W + SIDE_MARGIN,
    minY: HALF_H - SIDE_MARGIN,
    maxY: PITCH_H - HALF_H + SIDE_MARGIN,
  },
  // Отступы меньше половины экрана: иначе угловые флаги уходили бы за кадр.
  iso: { minX: 120, maxX: PITCH_W - 120, minY: 80, maxY: PITCH_H - 80 },
};

const FOLLOW_RATE = 5;
const FOLLOW_K = 1 - Math.exp(-FOLLOW_RATE * FIXED_DT);
const LEAD_TIME = 0.3;
const LEAD_MAX = 80;

export class Camera implements ViewTransform {
  mode: CameraMode = 'iso';

  /** Центр кадра в координатах ПОЛЯ — общий для обоих видов, поэтому переключение мгновенно. */
  private focusX = PITCH_CX;
  private focusY = PITCH_CY;
  private prevFocusX = PITCH_CX;
  private prevFocusY = PITCH_CY;

  /** Левый верхний угол экрана в спроецированных координатах, всегда целый. */
  camX = 0;
  camY = 0;

  toggle(): void {
    this.mode = this.mode === 'iso' ? 'side' : 'iso';
    this.clampFocus();
    this.prevFocusX = this.focusX;
    this.prevFocusY = this.focusY;
  }

  snapTo(x: number, y: number): void {
    this.focusX = x;
    this.focusY = y;
    this.clampFocus();
    this.prevFocusX = this.focusX;
    this.prevFocusY = this.focusY;
  }

  /** Плавное слежение с опережением по скорости цели. Один вызов на шаг симуляции. */
  follow(x: number, y: number, vx: number, vy: number): void {
    this.prevFocusX = this.focusX;
    this.prevFocusY = this.focusY;
    let leadX = vx * LEAD_TIME;
    let leadY = vy * LEAD_TIME;
    const lead = Math.sqrt(leadX * leadX + leadY * leadY);
    if (lead > LEAD_MAX) {
      leadX *= LEAD_MAX / lead;
      leadY *= LEAD_MAX / lead;
    }
    this.focusX += (x + leadX - this.focusX) * FOLLOW_K;
    this.focusY += (y + leadY - this.focusY) * FOLLOW_K;
    this.clampFocus();
  }

  /** Фиксирует целочисленное смещение кадра: газон и спрайты не дрожат друг относительно друга. */
  beginFrame(alpha: number): void {
    const fx = this.prevFocusX + (this.focusX - this.prevFocusX) * alpha;
    const fy = this.prevFocusY + (this.focusY - this.prevFocusY) * alpha;
    this.camX = Math.round(projectX(this.mode, fx, fy) - VIEW_W / 2);
    this.camY = Math.round(projectY(this.mode, fx, fy, 0) - VIEW_H / 2);
  }

  toScreenX(x: number, y: number): number {
    return (projectX(this.mode, x, y) - this.camX) | 0;
  }

  toScreenY(x: number, y: number, z: number): number {
    return (projectY(this.mode, x, y, z) - this.camY) | 0;
  }

  /**
   * Экранное направление → направление на поле с сохранением длины.
   * Для iso это поворот на −θ. Сначала снимается сжатие scaleY: без этого диагональ
   * крестовины (45°) давала бы на экране движение под 32°.
   */
  screenDirToWorld(sx: number, sy: number, out: Vec2): void {
    if (this.mode === 'side' || (sx === 0 && sy === 0)) {
      out.x = sx;
      out.y = sy;
      return;
    }
    const uy = sy / ISO_SCALE_Y;
    const k = Math.sqrt((sx * sx + sy * sy) / (sx * sx + uy * uy));
    out.x = (sx * COS - uy * SIN) * k;
    out.y = (sx * SIN + uy * COS) * k;
  }

  private clampFocus(): void {
    const b = FOCUS_BOUNDS[this.mode];
    this.focusX = this.focusX < b.minX ? b.minX : this.focusX > b.maxX ? b.maxX : this.focusX;
    this.focusY = this.focusY < b.minY ? b.minY : this.focusY > b.maxY ? b.maxY : this.focusY;
  }
}
