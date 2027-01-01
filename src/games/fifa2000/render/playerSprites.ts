import type { KitColors } from '../types/contracts';
import { createBuffer } from '../../../console/buffer';

/**
 * Процедурный спрайт-лист футболиста: 8 направлений × 9 кадров.
 * Строки: 0 S, 1 SE, 2 E, 3 NE, 4 N, 5 NW, 6 W, 7 SW (S — лицом к зрителю).
 * Кадры: 0 стойка, 1–4 бег, 5 удар, 6 подкат (ногами вперёд), 7 лёжа/бросок (головой вперёд),
 * 8 руки над головой (вбрасывание).
 */

export const SPRITE_W = 28;
export const SPRITE_H = 27;
/** Точка опоры спрайта (между ступнями). */
export const SPRITE_ANCHOR_X = 14;
export const SPRITE_ANCHOR_Y = 25;
export const FRAME_KICK = 5;
export const FRAME_SLIDE = 6;
export const FRAME_LYING = 7;
export const FRAME_THROW = 8;
const FRAMES = 9;
/** Кадры стоя рисуются в координатах шириной 20 и сдвигаются к центру ячейки. */
const STAND_OFFSET = 4;
const VIEWS = 5;

const OUTLINE = '#14161e';
const BOOT = '#1a1a1e';
const TAN_22 = 0.41421356;

interface Look {
  kit: KitColors;
  skin: string;
  hair: string;
}

/** Строка спрайт-листа по направлению на экране. */
export function directionRow(screenX: number, screenY: number): number {
  const ax = Math.abs(screenX);
  const ay = Math.abs(screenY);
  if (ay < ax * TAN_22) return screenX > 0 ? 2 : 6;
  if (ax < ay * TAN_22) return screenY > 0 ? 0 : 4;
  if (screenY > 0) return screenX > 0 ? 1 : 7;
  return screenX > 0 ? 3 : 5;
}

// Насколько вид повёрнут боком (0 — анфас/спина, 1 — профиль) и видно ли лицо.
const PROFILE = [0, 0.6, 1, 0.6, 0];
const TORSO_W = [8, 7, 6, 7, 8];
const STRIDE = [0, 4, 1, -4, -1, 0];
const LIFT_A = [0, 0, 2, 0, 0, 0];
const LIFT_B = [0, 0, 0, 0, 2, 0];

function drawLeg(
  ctx: CanvasRenderingContext2D, look: Look, hipX: number, footX: number, lift: number,
): void {
  const top = 17;
  const bottom = 24 - lift;
  for (let y = top; y <= bottom; y++) {
    const x = Math.round(hipX + ((footX - hipX) * (y - top)) / (bottom - top));
    const toFoot = bottom - y;
    ctx.fillStyle = toFoot === 0 ? BOOT : toFoot <= 3 ? look.kit.socks : look.skin;
    ctx.fillRect(x, y, toFoot === 0 ? 3 : 2, 1);
  }
}

function drawFrame(ctx: CanvasRenderingContext2D, look: Look, view: number, frame: number): void {
  const { kit } = look;
  const profile = PROFILE[view];
  const facesCamera = view <= 2;
  const width = TORSO_W[view];
  const left = 10 - (width >> 1);
  const running = frame >= 1 && frame <= 4;
  const bob = frame === 1 || frame === 3 ? 1 : 0;
  const lean = running && profile > 0 ? 1 : 0;

  // Ноги: в профиль расходятся по x, анфас попеременно поднимаются.
  const swing = frame === FRAME_THROW ? 2 * profile : STRIDE[frame] * profile;
  const gap = profile === 1 ? 1 : 2;
  const frontal = 1 - profile;
  let liftA = (LIFT_A[frame] ?? 0) + (frame === 1 ? Math.round(3 * frontal) : 0);
  const liftB = (LIFT_B[frame] ?? 0) + (frame === 3 ? Math.round(3 * frontal) : 0);
  let footA = 9 - gap + swing;
  const footB = 9 + gap - swing;
  if (frame === FRAME_KICK) {
    footA = 9 + 5 * profile - gap * frontal;
    liftA = profile > 0 ? 2 : view === 4 ? 4 : 1;
  }
  drawLeg(ctx, look, 9 + gap - (profile === 1 ? 1 : 0), footB, liftB);
  drawLeg(ctx, look, 9 - gap + (profile === 1 ? 1 : 0), footA, liftA);

  // Шорты.
  ctx.fillStyle = kit.shorts;
  ctx.fillRect(left + (profile === 1 ? 0 : 1), 15 + bob, width - (profile === 1 ? 0 : 2), 4);

  // Дальняя рука — до торса, ближняя — после.
  const arm = running ? Math.round(STRIDE[frame] / 2) : frame === FRAME_KICK ? 2 : 0;
  const drawArm = (x: number, reach: number): void => {
    if (frame === FRAME_THROW) {
      // Вверх вдоль головы.
      ctx.fillStyle = kit.shirt;
      ctx.fillRect(x, 7, 2, 3);
      ctx.fillStyle = look.skin;
      ctx.fillRect(x, 2, 2, 5);
      return;
    }
    ctx.fillStyle = kit.shirt;
    ctx.fillRect(x, 9 + bob, 2, 2);
    ctx.fillStyle = look.skin;
    const dx = Math.round(reach * profile);
    const dy = Math.round(-Math.abs(reach) * 0.5);
    ctx.fillRect(x + Math.sign(dx), 11 + bob, 2, 2);
    ctx.fillRect(x + dx, 13 + bob + dy, 2, 2);
  };
  if (profile === 1) drawArm(9, arm);
  else drawArm(left - 1 + (view === 1 || view === 3 ? 1 : 0), arm);

  // Футболка.
  for (let i = 0; i < width; i++) {
    for (let j = 0; j < 7; j++) {
      const alt =
        (kit.pattern === 'stripes' && ((i + 1) >> 1) % 2 === 1) ||
        (kit.pattern === 'hoops' && (j >> 1) % 2 === 1) ||
        (kit.pattern === 'halves' && i >= width / 2);
      ctx.fillStyle = alt ? kit.shirtAlt : kit.shirt;
      ctx.fillRect(left + i + (j < 4 ? lean : 0), 9 + j + bob, 1, 1);
    }
  }
  // Тень по краю торса даёт объём.
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.fillRect(left, 10 + bob, 1, 6);
  ctx.fillRect(left + 1, 15 + bob, width - 1, 1);

  if (profile === 1) drawArm(9, -arm);
  else drawArm(left + width - 1, -arm);

  // Голова.
  const headX = 7 + lean + (view === 2 ? 1 : 0);
  const headY = 2 + bob;
  ctx.fillStyle = look.skin;
  ctx.fillRect(headX, headY + 1, 6, 6);
  ctx.fillRect(9 + lean, headY + 7, 2, 1);
  ctx.fillStyle = look.hair;
  ctx.fillRect(headX, headY, 6, 2);
  if (facesCamera) {
    if (view === 0) {
      ctx.fillRect(headX, headY + 2, 1, 1);
      ctx.fillRect(headX + 5, headY + 2, 1, 1);
      ctx.fillStyle = OUTLINE;
      ctx.fillRect(headX + 1, headY + 4, 1, 1);
      ctx.fillRect(headX + 4, headY + 4, 1, 1);
    } else {
      ctx.fillRect(headX, headY + 2, view === 2 ? 3 : 2, 3);
      ctx.fillStyle = OUTLINE;
      ctx.fillRect(headX + 4, headY + 4, 1, 1);
      if (view === 1) ctx.fillRect(headX + 2, headY + 4, 1, 1);
    }
  } else {
    ctx.fillRect(headX, headY + 2, view === 4 ? 6 : 5, 3);
  }
}

/** Тёмный контур в 1 пиксель вокруг силуэта. */
function addOutline(ctx: CanvasRenderingContext2D): void {
  const image = ctx.getImageData(0, 0, SPRITE_W, SPRITE_H);
  const src = new Uint8ClampedArray(image.data);
  const solid = (x: number, y: number): boolean =>
    x >= 0 && y >= 0 && x < SPRITE_W && y < SPRITE_H && src[(y * SPRITE_W + x) * 4 + 3] > 128;
  for (let y = 0; y < SPRITE_H; y++) {
    for (let x = 0; x < SPRITE_W; x++) {
      if (solid(x, y)) continue;
      if (solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1)) {
        const i = (y * SPRITE_W + x) * 4;
        image.data[i] = 0x14;
        image.data[i + 1] = 0x16;
        image.data[i + 2] = 0x1e;
        image.data[i + 3] = 255;
      }
    }
  }
  ctx.putImageData(image, 0, 0);
}

/**
 * Лежачие кадры — точный поворот готовых стоячих на 90°/180°: пиксели не искажаются.
 * `headX/headY` — куда на экране направлена голова.
 */
function drawLying(
  ctx: CanvasRenderingContext2D, look: Look, view: number, pose: number, headX: number, headY: number,
): void {
  const src = createBuffer(SPRITE_W, SPRITE_H);
  src.ctx.translate(STAND_OFFSET, 0);
  drawFrame(src.ctx, look, view, pose);
  const from = src.ctx.getImageData(0, 0, SPRITE_W, SPRITE_H).data;
  const centerX = 14;
  const centerY = 14;
  for (let y = 0; y < SPRITE_H; y++) {
    for (let x = 0; x < SPRITE_W; x++) {
      const i = (y * SPRITE_W + x) * 4;
      if (from[i + 3] < 128) continue;
      const side = x - centerX;
      const up = centerY - y;
      let px: number;
      let py: number;
      if (headX !== 0) {
        px = centerX + up * headX;
        py = SPRITE_ANCHOR_Y - 5 + side;
      } else {
        // Вдоль взгляда тело короче — лёгкий ракурс.
        px = centerX + side;
        py = SPRITE_ANCHOR_Y - 9 + Math.round(up * headY * 0.72);
      }
      ctx.fillStyle = `rgb(${from[i]},${from[i + 1]},${from[i + 2]})`;
      ctx.fillRect(px, py, 1, 1);
    }
  }
}

function drawCell(ctx: CanvasRenderingContext2D, look: Look, view: number, frame: number): void {
  if (frame < FRAME_SLIDE || frame === FRAME_THROW) {
    ctx.save();
    ctx.translate(STAND_OFFSET, 0);
    drawFrame(ctx, look, view, frame);
    ctx.restore();
    return;
  }
  const sliding = frame === FRAME_SLIDE;
  const pose = sliding ? 1 : 0;
  // Подкат — голова сзади, бросок и падение — впереди.
  const lead = sliding ? -1 : 1;
  if (view >= 1 && view <= 3) drawLying(ctx, look, sliding ? 2 : 1, pose, lead, 0);
  else drawLying(ctx, look, view, pose, 0, view === 0 ? lead : -lead);
}

/** Строит лист один раз на комбинацию формы и внешности. */
export function buildPlayerSheet(look: Look): HTMLCanvasElement {
  const sheet = createBuffer(SPRITE_W * FRAMES, SPRITE_H * 8);
  for (let view = 0; view < VIEWS; view++) {
    for (let frame = 0; frame < FRAMES; frame++) {
      const cell = createBuffer(SPRITE_W, SPRITE_H);
      drawCell(cell.ctx, look, view, frame);
      addOutline(cell.ctx);
      sheet.ctx.drawImage(cell.canvas, frame * SPRITE_W, view * SPRITE_H);
      if (view >= 1 && view <= 3) {
        // SE→SW, E→W, NE→NW зеркально.
        sheet.ctx.save();
        sheet.ctx.translate((frame + 1) * SPRITE_W, (8 - view) * SPRITE_H);
        sheet.ctx.scale(-1, 1);
        sheet.ctx.drawImage(cell.canvas, 0, 0);
        sheet.ctx.restore();
      }
    }
  }
  return sheet.canvas;
}
