import type { CameraMode } from '../types/contracts';
import {
  BOARD_DIST, CIRCLE_R, CORNER_R, GOAL_AREA_D, GOAL_AREA_HALF_W, GOAL_DEPTH, GOAL_H, GOAL_HALF_W,
  PENALTY_AREA_D, PENALTY_AREA_HALF_W, PENALTY_SPOT_D, PITCH_CX, PITCH_CY, PITCH_H, PITCH_W,
  VIEW_H, VIEW_W,
} from '../core/constants';
import {
  type Camera, FOCUS_BOUNDS, depthOf, projectX, projectY, unprojectX, unprojectY,
} from './camera';
import { createBuffer, pixelLine, releaseBuffer } from '../../../console/buffer';

/**
 * Газон и ворота рисуются один раз при старте — отдельный буфер на каждый вид камеры.
 * Почему не `setTransform` при копировании: поворот пиксель-арта на 28° без сглаживания
 * рвёт тонкие линии, а со сглаживанием мылит. Здесь каждый пиксель буфера обратной
 * проекцией попадает в точку поля и получает чистый цвет палитры, а кадр стоит
 * одного `drawImage` 1:1.
 */

const LINE_HALF = 1.25;
const STRIPE_W = 60;

/** #rrggbb → 0xAABBGGRR (порядок байт ImageData на little-endian). */
function abgr(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  return ((255 << 24) | ((n & 0xff) << 16) | (n & 0xff00) | (n >> 16)) >>> 0;
}

const GRASS = [
  [abgr('#2c8a3a'), abgr('#28813a'), abgr('#35944a')],
  [abgr('#3a9e48'), abgr('#359645'), abgr('#48ab55')],
];
const LINE = abgr('#eef4e6');
const WORN = abgr('#6f8f3f');
const APRON = abgr('#1f6a33');
const APRON_ALT = abgr('#1b602f');
const BOARD_TRIM = abgr('#f2f2f2');
const BOARDS = ['#c8202c', '#1c3f94', '#e8b820', '#157a48'].map(abgr);
const STAND = abgr('#262a3c');
const STAND_STEP = abgr('#1b1e2c');
const CROWD = ['#d8b090', '#b03030', '#e0e0e8', '#3050a0', '#806050', '#d0a030', '#484c60'].map(abgr);

/** Детерминированный шум 0..255 для дизеринга. */
function noise(x: number, y: number): number {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 8) & 0xff;
}

function onRectOutline(depth: number, across: number, d: number, halfW: number): boolean {
  return (
    depth <= d + LINE_HALF &&
    across <= halfW + LINE_HALF &&
    (depth >= d - LINE_HALF || across >= halfW - LINE_HALF)
  );
}

function onCircle(dx: number, dy: number, r: number): boolean {
  return Math.abs(Math.sqrt(dx * dx + dy * dy) - r) <= LINE_HALF;
}

function isMarking(x: number, y: number): boolean {
  const depth = x < PITCH_CX ? x : PITCH_W - x; // расстояние до ближней линии ворот
  const across = Math.abs(y - PITCH_CY);
  const toTouch = PITCH_CY - across;
  if (depth < -LINE_HALF || toTouch < -LINE_HALF) return false;
  if (depth <= LINE_HALF || toTouch <= LINE_HALF) return true;
  if (Math.abs(x - PITCH_CX) <= LINE_HALF) return true;

  const centerDx = x - PITCH_CX;
  if (centerDx * centerDx + across * across <= 12) return true;
  if (onCircle(centerDx, across, CIRCLE_R)) return true;
  if (onRectOutline(depth, across, PENALTY_AREA_D, PENALTY_AREA_HALF_W)) return true;
  if (onRectOutline(depth, across, GOAL_AREA_D, GOAL_AREA_HALF_W)) return true;

  const spotDx = depth - PENALTY_SPOT_D;
  if (spotDx * spotDx + across * across <= 8) return true;
  if (depth > PENALTY_AREA_D && onCircle(spotDx, across, CIRCLE_R)) return true;
  return onCircle(depth, toTouch, CORNER_R);
}

/** Цвет точки плоскости стадиона; (px, py) — пиксель буфера, нужен только для шума. */
function groundColor(x: number, y: number, px: number, py: number): number {
  const outX = x < 0 ? -x : x > PITCH_W ? x - PITCH_W : 0;
  const outY = y < 0 ? -y : y > PITCH_H ? y - PITCH_H : 0;
  const out = Math.max(outX, outY);

  if (out > BOARD_DIST + 10) {
    const row = Math.floor((out - BOARD_DIST) / 9);
    if ((out - BOARD_DIST) % 9 < 2) return STAND_STEP;
    const seat = noise(Math.floor(px / 3) + row * 31, Math.floor(py / 3));
    return seat < 150 ? CROWD[seat % CROWD.length] : STAND;
  }
  if (out > BOARD_DIST) {
    if (out < BOARD_DIST + 2 || out > BOARD_DIST + 8) return BOARD_TRIM;
    const along = outX > outY ? y : x;
    return BOARDS[((Math.floor(along / 90) % 4) + 4) % 4];
  }
  if (isMarking(x, y)) return LINE;
  const n = noise(px, py);
  if (out > 0) return n < 90 ? APRON_ALT : APRON;

  // Вытоптанные пятна у ворот.
  const depth = x < PITCH_CX ? x : PITCH_W - x;
  const wornDx = depth - 14;
  const wornDy = (y - PITCH_CY) * 0.45;
  if (wornDx * wornDx + wornDy * wornDy < 340 && n < 110) return WORN;

  const shades = GRASS[Math.floor(x / STRIPE_W) & 1];
  return n < 40 ? shades[1] : n > 228 ? shades[2] : shades[0];
}

interface GroundBuffer {
  canvas: HTMLCanvasElement;
  originX: number;
  originY: number;
}

function buildGround(mode: CameraMode): GroundBuffer {
  // Буфер покрывает все положения камеры, поэтому за его край кадр не выходит.
  const b = FOCUS_BOUNDS[mode];
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const x of [b.minX, b.maxX]) {
    for (const y of [b.minY, b.maxY]) {
      minX = Math.min(minX, projectX(mode, x, y));
      maxX = Math.max(maxX, projectX(mode, x, y));
      minY = Math.min(minY, projectY(mode, x, y, 0));
      maxY = Math.max(maxY, projectY(mode, x, y, 0));
    }
  }
  const originX = Math.floor(minX - VIEW_W / 2) - 1;
  const originY = Math.floor(minY - VIEW_H / 2) - 1;
  const width = Math.ceil(maxX + VIEW_W / 2) + 1 - originX;
  const height = Math.ceil(maxY + VIEW_H / 2) + 1 - originY;

  const { canvas, ctx } = createBuffer(width, height);
  const image = ctx.createImageData(width, height);
  const pixels = new Uint32Array(image.data.buffer);
  for (let py = 0; py < height; py++) {
    for (let px = 0; px < width; px++) {
      const sx = px + originX + 0.5;
      const sy = py + originY + 0.5;
      pixels[py * width + px] = groundColor(unprojectX(mode, sx, sy), unprojectY(mode, sx, sy), px, py);
    }
  }
  ctx.putImageData(image, 0, 0);
  return { canvas, originX, originY };
}

// ───────────────────────── Ворота ─────────────────────────

const NET_STEP = 6;
const NET_COLOR = 'rgba(232,238,244,0.5)';
const POST_COLOR = '#ffffff';
const POST_SHADE = '#a8b0bc';

interface GoalBuffer {
  back: HTMLCanvasElement;
  front: HTMLCanvasElement;
  originX: number;
  originY: number;
}

function buildGoal(mode: CameraMode, right: boolean): GoalBuffer {
  const mouthX = right ? PITCH_W : 0;
  const rearX = right ? PITCH_W + GOAL_DEPTH : -GOAL_DEPTH;
  const farY = PITCH_CY - GOAL_HALF_W;
  const nearY = PITCH_CY + GOAL_HALF_W;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const x of [mouthX, rearX]) {
    for (const y of [farY, nearY]) {
      minX = Math.min(minX, projectX(mode, x, y));
      maxX = Math.max(maxX, projectX(mode, x, y));
      minY = Math.min(minY, projectY(mode, x, y, GOAL_H));
      maxY = Math.max(maxY, projectY(mode, x, y, 0));
    }
  }
  const originX = Math.floor(minX) - 3;
  const originY = Math.floor(minY) - 3;
  const width = Math.ceil(maxX) + 4 - originX;
  const height = Math.ceil(maxY) + 4 - originY;
  const back = createBuffer(width, height);
  const front = createBuffer(width, height);

  const line = (
    ctx: CanvasRenderingContext2D, color: string, size: number,
    x0: number, y0: number, z0: number, x1: number, y1: number, z1: number,
  ): void => {
    ctx.fillStyle = color;
    pixelLine(
      ctx,
      projectX(mode, x0, y0) - originX, projectY(mode, x0, y0, z0) - originY,
      projectX(mode, x1, y1) - originX, projectY(mode, x1, y1, z1) - originY,
      size,
    );
  };
  const sideNet = (ctx: CanvasRenderingContext2D, y: number): void => {
    for (let d = 0; d <= GOAL_DEPTH; d += NET_STEP) {
      const x = mouthX + Math.sign(rearX - mouthX) * d;
      line(ctx, NET_COLOR, 1, x, y, 0, x, y, GOAL_H);
    }
    for (let z = 0; z < GOAL_H; z += NET_STEP) line(ctx, NET_COLOR, 1, mouthX, y, z, rearX, y, z);
  };
  const rearNet = (ctx: CanvasRenderingContext2D): void => {
    for (let y = farY; y <= nearY; y += NET_STEP) line(ctx, NET_COLOR, 1, rearX, y, 0, rearX, y, GOAL_H);
    for (let z = 0; z < GOAL_H; z += NET_STEP) line(ctx, NET_COLOR, 1, rearX, farY, z, rearX, nearY, z);
  };

  // Дальние от зрителя грани.
  sideNet(back.ctx, farY);
  // В iso левые ворота видны со спины: их задняя сетка ближе к зрителю, чем мяч внутри.
  rearNet(mode === 'iso' && !right ? front.ctx : back.ctx);
  line(back.ctx, POST_SHADE, 2, mouthX, farY, 0, mouthX, farY, GOAL_H);

  // Ближние грани, крыша и рама.
  sideNet(front.ctx, nearY);
  for (let y = farY; y <= nearY; y += NET_STEP) {
    line(front.ctx, NET_COLOR, 1, mouthX, y, GOAL_H, rearX, y, GOAL_H);
  }
  for (let d = NET_STEP; d <= GOAL_DEPTH; d += NET_STEP) {
    const x = mouthX + Math.sign(rearX - mouthX) * d;
    line(front.ctx, NET_COLOR, 1, x, farY, GOAL_H, x, nearY, GOAL_H);
  }
  line(front.ctx, POST_COLOR, 2, mouthX, nearY, 0, mouthX, nearY, GOAL_H);
  line(front.ctx, POST_COLOR, 2, mouthX, farY, GOAL_H, mouthX, nearY, GOAL_H);

  return { back: back.canvas, front: front.canvas, originX, originY };
}

/** Слой объекта относительно ворот; слои рисуются по возрастанию. */
export const LAYER_BEHIND_GOAL = 0;
export const LAYER_IN_GOAL = 1;
export const LAYER_FRONT = 2;

export function goalLayer(mode: CameraMode, x: number, y: number, z: number): number {
  const right = x > PITCH_CX;
  const minX = right ? PITCH_W : -GOAL_DEPTH;
  const maxX = right ? PITCH_W + GOAL_DEPTH : 0;
  // В iso «ближе к зрителю» — это ещё и «левее по полю»; в side важен только y.
  const iso = mode === 'iso';
  const front = y > PITCH_CY + GOAL_HALF_W || (iso && x < minX);
  const behind = y < PITCH_CY - GOAL_HALF_W || (iso && x > maxX);
  if (front && behind) {
    return depthOf(mode, x, y) > depthOf(mode, (minX + maxX) / 2, PITCH_CY)
      ? LAYER_FRONT
      : LAYER_BEHIND_GOAL;
  }
  if (behind) return LAYER_BEHIND_GOAL;
  return front || z >= GOAL_H ? LAYER_FRONT : LAYER_IN_GOAL;
}

export class PitchRenderer {
  private readonly ground: Record<CameraMode, GroundBuffer>;
  private readonly leftGoal: Record<CameraMode, GoalBuffer>;
  private readonly rightGoal: Record<CameraMode, GoalBuffer>;

  constructor() {
    this.ground = { side: buildGround('side'), iso: buildGround('iso') };
    this.leftGoal = { side: buildGoal('side', false), iso: buildGoal('iso', false) };
    this.rightGoal = { side: buildGoal('side', true), iso: buildGoal('iso', true) };
  }

  destroy(): void {
    for (const mode of ['side', 'iso'] as const) {
      releaseBuffer(this.ground[mode].canvas);
      for (const goal of [this.leftGoal[mode], this.rightGoal[mode]]) {
        releaseBuffer(goal.back);
        releaseBuffer(goal.front);
      }
    }
  }

  drawGround(ctx: CanvasRenderingContext2D, camera: Camera): void {
    const g = this.ground[camera.mode];
    ctx.drawImage(
      g.canvas,
      camera.camX - g.originX, camera.camY - g.originY, VIEW_W, VIEW_H,
      0, 0, VIEW_W, VIEW_H,
    );
  }

  drawGoalsBack(ctx: CanvasRenderingContext2D, camera: Camera): void {
    const l = this.leftGoal[camera.mode];
    const r = this.rightGoal[camera.mode];
    ctx.drawImage(l.back, l.originX - camera.camX, l.originY - camera.camY);
    ctx.drawImage(r.back, r.originX - camera.camX, r.originY - camera.camY);
  }

  drawGoalsFront(ctx: CanvasRenderingContext2D, camera: Camera): void {
    const l = this.leftGoal[camera.mode];
    const r = this.rightGoal[camera.mode];
    ctx.drawImage(l.front, l.originX - camera.camX, l.originY - camera.camY);
    ctx.drawImage(r.front, r.originX - camera.camX, r.originY - camera.camY);
  }
}
