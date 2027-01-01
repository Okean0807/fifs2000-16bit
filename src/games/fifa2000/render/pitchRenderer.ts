import type { CameraMode } from '../types/contracts';
import {
  BOARD_DIST, CIRCLE_R, CORNER_R, GOAL_AREA_D, GOAL_AREA_HALF_W, GOAL_DEPTH, GOAL_H, GOAL_HALF_W,
  PENALTY_AREA_D, PENALTY_AREA_HALF_W, PENALTY_SPOT_D, PITCH_CX, PITCH_CY, PITCH_H, PITCH_W,
  VIEW_H, VIEW_W,
} from '../core/constants';
import {
  type Camera, FOCUS_BOUNDS, PX_PER_UNIT, depthOf, projectX, projectY, unprojectX, unprojectY,
} from './camera';
import { type BufferPool, pixelLine } from '../../../console/buffer';
import { PixelFont } from '../../../console/pixelFont';

/**
 * Газон и ворота рисуются один раз при старте — отдельный буфер на каждый вид камеры.
 * Почему не `setTransform` при копировании: поворот пиксель-арта на 28° без сглаживания
 * рвёт тонкие линии, а со сглаживанием мылит. Здесь каждый пиксель буфера обратной
 * проекцией попадает в точку поля и получает чистый цвет палитры, а кадр стоит
 * одного `drawImage` 1:1.
 */

const LINE_HALF = 1.1;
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
const BOARD_BASE = abgr('#2a3050');
const TRACK = abgr('#55596a');
const WALL = [abgr('#8c2030'), abgr('#1c3570'), abgr('#3a3f55')];
const WALL_TRIM = abgr('#c9ced8');
const SEAT_STEP = abgr('#1b1e2c');
const AISLE = abgr('#767b8c');
const ROOF = abgr('#0e1020');
const ROOF_EDGE = abgr('#4a5068');

/** Трибуны начинаются за щитами и дорожкой и идут ярусами. */
const STAND_FROM = BOARD_DIST + 12;
const TIER = 40;
const TIERS = 3;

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

  if (out >= STAND_FROM) {
    const deep = out - STAND_FROM;
    const tier = Math.floor(deep / TIER);
    if (tier >= TIERS) return deep - TIERS * TIER < 5 ? ROOF_EDGE : ROOF;
    const row = deep - tier * TIER;
    if (row < 6) return row < 1.5 ? WALL_TRIM : WALL[tier];
    const along = outX > outY ? y : x;
    if (((along % 170) + 170) % 170 < 9) return AISLE;
    // Прозрачные ряды: под ними анимированная толпа.
    return (row - 6) % 9 < 1.5 ? SEAT_STEP : 0;
  }
  if (out > BOARD_DIST + 2) return TRACK;
  if (out > BOARD_DIST - 2) return BOARD_BASE;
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

// ───────────────────────── Рекламные щиты ─────────────────────────

const BOARD_H = 14;
const BOARD_LEN = 128;
/** Вымышленные бренды в духе рубежа веков: текст, фон, цвет букв. */
const ADS: readonly (readonly [string, string, string])[] = [
  ['TURBO COLA', '#c8202c', '#ffffff'],
  ['NETZONE.COM', '#1c3f94', '#ffe14a'],
  ['MILLENNIUM AIR', '#e8e8f0', '#101860'],
  ['Y2K TELECOM', '#157a48', '#ffffff'],
  ['PIXELVISION', '#101018', '#58c8ff'],
  ['KICKSPORT', '#e8b820', '#101018'],
  ['DIGIPHONE 2000', '#6a2a8a', '#ffffff'],
];

/** Щиты вдоль отрезка поля стоят вертикально: текст наклоняется вдоль линии, но не заваливается. */
function drawBoards(
  ctx: CanvasRenderingContext2D, mode: CameraMode,
  originX: number, originY: number, x0: number, y0: number, x1: number, y1: number, first: number,
): void {
  const total = Math.hypot(x1 - x0, y1 - y0);
  const count = Math.ceil(total / BOARD_LEN);
  for (let i = 0; i < count; i++) {
    const ax = x0 + ((x1 - x0) * i) / count;
    const ay = y0 + ((y1 - y0) * i) / count;
    const bx = x0 + ((x1 - x0) * (i + 1)) / count;
    const by = y0 + ((y1 - y0) * (i + 1)) / count;
    let px = projectX(mode, ax, ay) - originX;
    let py = projectY(mode, ax, ay, 0) - originY;
    let qx = projectX(mode, bx, by) - originX;
    let qy = projectY(mode, bx, by, 0) - originY;
    if (qx < px) {
      [px, qx] = [qx, px];
      [py, qy] = [qy, py];
    }
    const width = Math.round(qx - px);
    const height = Math.round(BOARD_H * PX_PER_UNIT);
    const [text, back, ink] = ADS[(first + i) % ADS.length];
    ctx.setTransform(1, (qy - py) / width, 0, 1, Math.round(px), Math.round(py) - height);
    ctx.fillStyle = back;
    ctx.fillRect(0, 0, width + 1, height);
    ctx.fillStyle = '#f2f2f2';
    ctx.fillRect(0, 0, width + 1, 2);
    ctx.fillRect(0, 0, 1, height);
    new PixelFont(ink).drawCentered(ctx, text, width / 2, 7);
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

function buildGround(pool: BufferPool, mode: CameraMode): GroundBuffer {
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

  const { canvas, ctx } = pool.create(width, height);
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
  // Щиты — только на дальних от зрителя сторонах: ближние загораживали бы игроков.
  const left = -BOARD_DIST;
  const right = PITCH_W + BOARD_DIST;
  const far = -BOARD_DIST;
  drawBoards(ctx, mode, originX, originY, left, far, right, far, 0);
  if (mode === 'iso') drawBoards(ctx, mode, originX, originY, right, far, right, PITCH_H + BOARD_DIST, 3);
  return { canvas, originX, originY };
}

// ───────────────────────── Толпа ─────────────────────────

const CROWD_TILE = 160;
const SHIRTS = ['#e8e8f0', '#c83038', '#3458b0', '#20242c', '#e0b030', '#f0f0f4', '#6a7088', '#1c8a50'];
const SKINS = ['#ecbc94', '#d49c6c', '#8a5634'];

/** Кадры: 0–1 спокойные, 2–3 ликующие. Тайл бесшовный и прибит к координатам мира. */
function buildCrowd(pool: BufferPool, frame: number): HTMLCanvasElement {
  const { canvas, ctx } = pool.create(CROWD_TILE, CROWD_TILE);
  ctx.fillStyle = '#262a3c';
  ctx.fillRect(0, 0, CROWD_TILE, CROWD_TILE);
  const cheer = frame >= 2;
  const phase = frame & 1;
  for (let row = 0; row < CROWD_TILE / 8; row++) {
    for (let col = 0; col < CROWD_TILE / 8; col++) {
      const h = noise(col, row);
      const x = col * 8 + (row & 1 ? 3 : 0) + (h & 1);
      // Часть болельщиков привстаёт; на голе прыгают все.
      const lift = cheer ? ((col + row + phase) & 1) * 3 : (h + phase * 128) % 256 < 40 ? 1 : 0;
      const y = row * 8 + 2 - lift;
      ctx.fillStyle = SHIRTS[(h >> 1) % SHIRTS.length];
      ctx.fillRect(x, y + 3, 6, 5 + lift);
      if (cheer && h % 3 !== 0) {
        ctx.fillRect(x - 1, y, 1, 4);
        ctx.fillRect(x + 6, y, 1, 4);
      }
      ctx.fillStyle = SKINS[h % SKINS.length];
      ctx.fillRect(x + 1, y, 4, 4);
      ctx.fillStyle = h & 4 ? '#2c1c14' : '#a87838';
      ctx.fillRect(x + 1, y, 4, 1);
    }
  }
  return canvas;
}

// ───────────────────────── Ворота ─────────────────────────

const NET_STEP = 5;
const NET_COLOR = 'rgba(232,238,244,0.5)';
const POST_COLOR = '#ffffff';
const POST_SHADE = '#a8b0bc';

interface GoalFrames {
  /** [0] — сетка в покое, далее зоны удара × амплитуды прогиба. */
  back: HTMLCanvasElement[];
  front: HTMLCanvasElement[];
  originX: number;
  originY: number;
}

/** Зоны удара по ширине ворот: дальняя, центр, ближняя. */
export const NET_ZONES = 3;
const NET_AMPLITUDES = [10, -4];
export const NET_LEVELS = NET_AMPLITUDES.length;

/** Номер кадра сетки; `zone < 0` — покой. */
export function netFrame(zone: number, level: number): number {
  return zone < 0 ? 0 : 1 + zone * NET_LEVELS + level;
}

function buildGoal(pool: BufferPool, mode: CameraMode, right: boolean): GoalFrames {
  const out = right ? 1 : -1;
  const mouthX = right ? PITCH_W : 0;
  const rearX = mouthX + out * GOAL_DEPTH;
  const farY = PITCH_CY - GOAL_HALF_W;
  const nearY = PITCH_CY + GOAL_HALF_W;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const x of [mouthX, rearX + out * NET_AMPLITUDES[0]]) {
    for (const y of [farY, nearY]) {
      minX = Math.min(minX, projectX(mode, x, y));
      maxX = Math.max(maxX, projectX(mode, x, y));
      minY = Math.min(minY, projectY(mode, x, y, GOAL_H));
      maxY = Math.max(maxY, projectY(mode, x, y, 0));
    }
  }
  const originX = Math.floor(minX) - 4;
  const originY = Math.floor(minY) - 4;
  const width = Math.ceil(maxX) + 5 - originX;
  const height = Math.ceil(maxY) + 5 - originY;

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
      const x = mouthX + out * d;
      line(ctx, NET_COLOR, 1, x, y, 0, x, y, GOAL_H);
    }
    for (let z = 0; z < GOAL_H; z += NET_STEP) line(ctx, NET_COLOR, 1, mouthX, y, z, rearX, y, z);
  };
  /** Задняя сетка: узлы смещаются наружу колоколом вокруг точки удара, края закреплены. */
  const rearNet = (ctx: CanvasRenderingContext2D, zone: number, amplitude: number): void => {
    const at = (y: number, z: number): number => {
      if (zone < 0) return rearX;
      const center = PITCH_CY + (zone - 1) * GOAL_HALF_W * 0.55;
      const across = (y - PITCH_CY) / GOAL_HALF_W;
      const bell = Math.max(0, 1 - Math.abs(y - center) / 40);
      return rearX + out * amplitude * bell * (1 - across * across) * Math.sin((Math.PI * z) / GOAL_H) * 1.4;
    };
    const cols = Math.round((GOAL_HALF_W * 2) / NET_STEP);
    const rows = Math.round(GOAL_H / NET_STEP);
    for (let c = 0; c <= cols; c++) {
      const y = farY + ((nearY - farY) * c) / cols;
      for (let r = 0; r <= rows; r++) {
        const z = (GOAL_H * r) / rows;
        const x = at(y, z);
        if (r < rows) {
          const z2 = (GOAL_H * (r + 1)) / rows;
          line(ctx, NET_COLOR, 1, x, y, z, at(y, z2), y, z2);
        }
        if (c < cols) {
          const y2 = farY + ((nearY - farY) * (c + 1)) / cols;
          line(ctx, NET_COLOR, 1, x, y, z, at(y2, z), y2, z);
        }
      }
    }
  };

  const back: HTMLCanvasElement[] = [];
  const front: HTMLCanvasElement[] = [];
  for (let f = 0; f <= NET_ZONES * NET_LEVELS; f++) {
    const zone = f === 0 ? -1 : ((f - 1) / NET_LEVELS) | 0;
    const amplitude = f === 0 ? 0 : NET_AMPLITUDES[(f - 1) % NET_LEVELS];
    const b = pool.create(width, height);
    const n = pool.create(width, height);
    // Дальние от зрителя грани.
    sideNet(b.ctx, farY);
    // В iso левые ворота видны со спины: их задняя сетка ближе к зрителю, чем мяч внутри.
    rearNet(mode === 'iso' && !right ? n.ctx : b.ctx, zone, amplitude);
    line(b.ctx, POST_SHADE, 3, mouthX, farY, 0, mouthX, farY, GOAL_H);
    // Ближние грани, крыша и рама.
    sideNet(n.ctx, nearY);
    for (let y = farY; y <= nearY; y += NET_STEP) {
      line(n.ctx, NET_COLOR, 1, mouthX, y, GOAL_H, rearX, y, GOAL_H);
    }
    for (let d = NET_STEP; d <= GOAL_DEPTH; d += NET_STEP) {
      const x = mouthX + out * d;
      line(n.ctx, NET_COLOR, 1, x, farY, GOAL_H, x, nearY, GOAL_H);
    }
    line(n.ctx, POST_COLOR, 3, mouthX, nearY, 0, mouthX, nearY, GOAL_H);
    line(n.ctx, POST_COLOR, 3, mouthX, farY, GOAL_H, mouthX, nearY, GOAL_H);
    back.push(b.canvas);
    front.push(n.canvas);
  }
  return { back, front, originX, originY };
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
  private readonly leftGoal: Record<CameraMode, GoalFrames>;
  private readonly rightGoal: Record<CameraMode, GoalFrames>;
  private readonly crowd: HTMLCanvasElement[];

  constructor(pool: BufferPool) {
    this.ground = { side: buildGround(pool, 'side'), iso: buildGround(pool, 'iso') };
    this.leftGoal = { side: buildGoal(pool, 'side', false), iso: buildGoal(pool, 'iso', false) };
    this.rightGoal = { side: buildGoal(pool, 'side', true), iso: buildGoal(pool, 'iso', true) };
    this.crowd = [0, 1, 2, 3].map((f) => buildCrowd(pool, f));
  }

  drawGround(ctx: CanvasRenderingContext2D, camera: Camera, crowdFrame: number): void {
    if (standsVisible(camera)) this.drawCrowd(ctx, camera, this.crowd[crowdFrame]);
    const g = this.ground[camera.mode];
    ctx.drawImage(
      g.canvas,
      camera.camX - g.originX, camera.camY - g.originY, VIEW_W, VIEW_H,
      0, 0, VIEW_W, VIEW_H,
    );
  }

  private drawCrowd(ctx: CanvasRenderingContext2D, camera: Camera, tile: HTMLCanvasElement): void {
    const startX = -(((camera.camX % CROWD_TILE) + CROWD_TILE) % CROWD_TILE);
    const startY = -(((camera.camY % CROWD_TILE) + CROWD_TILE) % CROWD_TILE);
    for (let y = startY; y < VIEW_H; y += CROWD_TILE) {
      for (let x = startX; x < VIEW_W; x += CROWD_TILE) ctx.drawImage(tile, x, y);
    }
  }

  drawGoalsBack(ctx: CanvasRenderingContext2D, camera: Camera, leftNet: number, rightNet: number): void {
    const l = this.leftGoal[camera.mode];
    const r = this.rightGoal[camera.mode];
    ctx.drawImage(l.back[leftNet], l.originX - camera.camX, l.originY - camera.camY);
    ctx.drawImage(r.back[rightNet], r.originX - camera.camX, r.originY - camera.camY);
  }

  drawGoalsFront(ctx: CanvasRenderingContext2D, camera: Camera, leftNet: number, rightNet: number): void {
    const l = this.leftGoal[camera.mode];
    const r = this.rightGoal[camera.mode];
    ctx.drawImage(l.front[leftNet], l.originX - camera.camX, l.originY - camera.camY);
    ctx.drawImage(r.front[rightNet], r.originX - camera.camX, r.originY - camera.camY);
  }
}

/** Заглядывает ли хоть один угол кадра за щиты: иначе толпу под газоном не рисуем. */
function standsVisible(camera: Camera): boolean {
  for (let i = 0; i < 4; i++) {
    const sx = camera.camX + (i & 1 ? VIEW_W : 0);
    const sy = camera.camY + (i & 2 ? VIEW_H : 0);
    const x = unprojectX(camera.mode, sx, sy);
    const y = unprojectY(camera.mode, sx, sy);
    if (x < -STAND_FROM || x > PITCH_W + STAND_FROM || y < -STAND_FROM || y > PITCH_H + STAND_FROM) {
      return true;
    }
  }
  return false;
}
