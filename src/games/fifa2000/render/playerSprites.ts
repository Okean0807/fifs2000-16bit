import type { KitColors } from '../types/contracts';
import type { BufferPool } from '../../../console/buffer';

/**
 * Процедурные спрайты футболиста 40×40: 8 направлений × 22 кадра.
 * Сначала один раз строится шаблон из «материалов» (кожа, футболка, гетра…) с тенями,
 * затем каждая команда и внешность получают свой лист перекраской палитры.
 *
 * Строки: 0 S, 1 SE, 2 E, 3 NE, 4 N, 5 NW, 6 W, 7 SW (S — лицом к зрителю).
 */

export const SPRITE_W = 40;
export const SPRITE_H = 40;
/** Точка опоры спрайта (между ступнями). */
export const SPRITE_ANCHOR_X = 20;
export const SPRITE_ANCHOR_Y = 37;

export const FRAME_IDLE = 0;
export const FRAME_RUN = 2;
export const RUN_FRAMES = 6;
export const FRAME_WINDUP = 8;
export const FRAME_SHOT = 9;
export const FRAME_PASS = 10;
export const FRAME_TACKLE = 11;
export const FRAME_THROW = 12;
export const FRAME_CHEER = 13;
export const FRAME_CHEST = 15;
export const FRAME_HEADER = 16;
export const FRAME_SLIDE = 17;
export const FRAME_DOWN = 18;
export const FRAME_DIVE = 19;
export const FRAME_HOLD = 20;
export const FRAME_READY = 21;
const FRAMES = 22;
const VIEWS = 5;

const EMPTY = 0;
const OUTLINE = 1;
const SKIN = 2;
const HAIR = 3;
const SHIRT = 4;
const SHORTS = 5;
const SOCKS = 6;
const TRIM = 7;
const BOOT = 8;
const EYE = 9;
/** Предплечье и кисть: у вратаря — рукав и перчатка. */
const FOREARM = 10;
const HAND = 11;
const SLEEVE = 12;
const MATERIALS = 13;

const TAN_22 = 0.41421356;

/** Строка спрайт-листа по направлению на экране. */
export function directionRow(screenX: number, screenY: number): number {
  const ax = Math.abs(screenX);
  const ay = Math.abs(screenY);
  if (ay < ax * TAN_22) return screenX > 0 ? 2 : 6;
  if (ax < ay * TAN_22) return screenY > 0 ? 0 : 4;
  if (screenY > 0) return screenX > 0 ? 1 : 7;
  return screenX > 0 ? 3 : 5;
}

/** Насколько вид повёрнут боком (0 — анфас/спина, 1 — профиль). */
const PROFILE = [0, 0.6, 1, 0.6, 0];
const TORSO_W = [12, 11, 9, 11, 12];

type Arms = 'swing' | 'up' | 'cheer' | 'pump' | 'wide' | 'front' | 'low';

interface Pose {
  /** Смещение корпуса вниз, px. */
  bob: number;
  /** Наклон корпуса вперёд, px. */
  lean: number;
  /** Вынос стоп вперёд (+) или назад, px, и их высота над газоном. */
  stepA: number;
  liftA: number;
  stepB: number;
  liftB: number;
  /** Отрыв всего тела от земли. */
  jump: number;
  arms: Arms;
  swing: number;
}

function pose(frame: number): Pose {
  const p: Pose = { bob: 0, lean: 0, stepA: 0, liftA: 0, stepB: 0, liftB: 0, jump: 0, arms: 'swing', swing: 0 };
  if (frame === 1) p.bob = 1;
  else if (frame >= FRAME_RUN && frame < FRAME_RUN + RUN_FRAMES) {
    const t = ((frame - FRAME_RUN) / RUN_FRAMES) * Math.PI * 2;
    p.stepA = Math.round(Math.sin(t) * 7);
    p.stepB = -p.stepA;
    p.liftA = Math.round(Math.max(0, Math.cos(t)) * 5);
    p.liftB = Math.round(Math.max(0, -Math.cos(t)) * 5);
    p.bob = Math.abs(Math.cos(t)) > 0.7 ? 1 : 0;
    p.lean = 2;
    p.swing = -Math.sin(t);
  } else if (frame === FRAME_WINDUP) {
    Object.assign(p, { stepA: -8, liftA: 6, stepB: 2, lean: 1, swing: 0.8 });
  } else if (frame === FRAME_SHOT) {
    Object.assign(p, { stepA: 10, liftA: 8, stepB: -2, lean: -2, swing: -1 });
  } else if (frame === FRAME_PASS) {
    Object.assign(p, { stepA: 6, liftA: 2, stepB: -2, swing: -0.5 });
  } else if (frame === FRAME_TACKLE) {
    Object.assign(p, { stepA: 9, stepB: -6, bob: 3, lean: 3, arms: 'wide' });
  } else if (frame === FRAME_THROW) {
    Object.assign(p, { stepA: 3, stepB: -3, arms: 'up' });
  } else if (frame === FRAME_CHEER) {
    Object.assign(p, { jump: 3, liftA: 2, stepB: -2, arms: 'cheer' });
  } else if (frame === FRAME_CHEER + 1) {
    Object.assign(p, { stepA: 4, stepB: -4, bob: 1, arms: 'pump' });
  } else if (frame === FRAME_CHEST) {
    Object.assign(p, { stepA: 3, stepB: -2, lean: -3, arms: 'wide' });
  } else if (frame === FRAME_HEADER) {
    Object.assign(p, { jump: 5, liftA: 3, liftB: 5, stepB: -4, lean: 3, arms: 'wide' });
  } else if (frame === FRAME_SLIDE) {
    Object.assign(p, { stepA: 8, stepB: 3, arms: 'wide' });
  } else if (frame === FRAME_DOWN) {
    Object.assign(p, { stepA: 3, stepB: -4, arms: 'wide' });
  } else if (frame === FRAME_DIVE) {
    Object.assign(p, { stepB: -2, arms: 'up' });
  } else if (frame === FRAME_HOLD) {
    Object.assign(p, { arms: 'front' });
  } else if (frame === FRAME_READY) {
    Object.assign(p, { bob: 3, stepA: 3, stepB: -3, arms: 'low' });
  }
  return p;
}

/** Растр материалов одного кадра. `u/v` — координаты на футболке для узоров. */
class Cell {
  readonly mat = new Uint8Array(SPRITE_W * SPRITE_H);
  readonly shade = new Int8Array(SPRITE_W * SPRITE_H);
  readonly u = new Int8Array(SPRITE_W * SPRITE_H);
  readonly v = new Int8Array(SPRITE_W * SPRITE_H);
  /** Центр спины для номера. */
  backX = SPRITE_ANCHOR_X;
  backY = 0;

  set(x: number, y: number, mat: number, shade = 0, u = 0, v = 0): void {
    if (x < 0 || y < 0 || x >= SPRITE_W || y >= SPRITE_H) return;
    const i = y * SPRITE_W + x;
    this.mat[i] = mat;
    this.shade[i] = shade;
    this.u[i] = u;
    this.v[i] = v;
  }

  rect(x: number, y: number, w: number, h: number, mat: number, shade = 0): void {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, mat, shade);
  }

  /** Конечность толщиной `w`: левый край светлее, правый темнее. */
  limb(x0: number, y0: number, x1: number, y1: number, w: number, mat: number): void {
    const steps = Math.max(1, Math.abs(x1 - x0), Math.abs(y1 - y0));
    for (let s = 0; s <= steps; s++) {
      const x = Math.round(x0 + ((x1 - x0) * s) / steps) - (w >> 1);
      const y = Math.round(y0 + ((y1 - y0) * s) / steps);
      for (let i = 0; i < w; i++) this.set(x + i, y, mat, i === 0 ? 1 : i === w - 1 ? -1 : 0, i, 0);
    }
  }
}

function drawLeg(cell: Cell, view: number, hipX: number, hipY: number, step: number, lift: number): void {
  const profile = PROFILE[view];
  // Анфас шаг читается подъёмом стопы, в профиль — выносом по горизонтали.
  const footX = hipX + Math.round(step * profile);
  const footY = 35 - lift - Math.round(Math.max(0, step) * (1 - profile) * 0.35);
  const kneeX = Math.round((hipX + footX) / 2 + lift * profile * 0.5);
  const kneeY = Math.round((hipY + footY) / 2);
  cell.limb(hipX, hipY, kneeX, kneeY, 4, SKIN);
  cell.limb(kneeX, kneeY + 1, footX, footY, 3, SOCKS);
  cell.rect(kneeX - 1, kneeY + 1, 3, 1, TRIM);
  // Бутса носком туда, куда смотрит игрок.
  const toe = profile > 0 ? 1 : 0;
  cell.rect(footX - 2 + toe, footY, 4, 2, BOOT);
  if (toe) cell.set(footX + 3, footY + 1, BOOT, 1);
}

function drawArm(
  cell: Cell, view: number, side: -1 | 1, shoulderX: number, shoulderY: number, arms: Arms, swing: number,
): void {
  const profile = PROFILE[view];
  let elbowX = shoulderX + side * (profile === 1 ? 0 : 2);
  let elbowY = shoulderY + 5;
  let handX = elbowX + side * (profile === 1 ? 0 : 1);
  let handY = shoulderY + 9;
  const out = profile === 1 ? 0 : side;
  switch (arms) {
    case 'swing': {
      const reach = swing * side;
      elbowX += Math.round(reach * 3 * profile);
      handX = elbowX + Math.round(reach * 4 * profile);
      elbowY -= Math.round(Math.max(0, reach) * 1);
      handY -= Math.round(Math.abs(reach) * 4);
      break;
    }
    case 'up':
      elbowX = shoulderX + out;
      elbowY = shoulderY - 5;
      handX = shoulderX;
      handY = shoulderY - 11;
      break;
    case 'cheer':
      elbowX = shoulderX + side * 4;
      elbowY = shoulderY - 3;
      handX = shoulderX + side * 6;
      handY = shoulderY - 9;
      break;
    case 'pump':
      if (side === 1) {
        elbowX = shoulderX + 3;
        elbowY = shoulderY - 2;
        handX = shoulderX + 2;
        handY = shoulderY - 8;
      }
      break;
    case 'wide':
      elbowX = shoulderX + side * 4;
      elbowY = shoulderY + 2;
      handX = shoulderX + side * 7;
      handY = shoulderY + 3;
      break;
    case 'front':
      elbowX = shoulderX + Math.round(3 * profile);
      elbowY = shoulderY + 4;
      handX = shoulderX + Math.round(6 * profile) - out * 2;
      handY = shoulderY + 5;
      break;
    case 'low':
      elbowX = shoulderX + side * 3;
      elbowY = shoulderY + 4;
      handX = shoulderX + side * 5 + Math.round(3 * profile);
      handY = shoulderY + 6;
      break;
  }
  cell.limb(shoulderX, shoulderY, elbowX, elbowY, 3, SLEEVE);
  cell.limb(elbowX, elbowY, handX, handY, 2, FOREARM);
  cell.rect(handX - 1, handY, 3, 2, HAND);
}

function drawHead(cell: Cell, view: number, x: number, y: number): void {
  // Шея и овал головы 8×9.
  cell.rect(x + 2, y + 8, 4, 2, SKIN, -1);
  for (let j = 0; j < 9; j++) {
    const cut = j === 0 || j === 8 ? 2 : j === 1 || j === 7 ? 1 : 0;
    for (let i = cut; i < 8 - cut; i++) cell.set(x + i, y + j, SKIN, i >= 6 ? -1 : i <= 1 && j < 6 ? 1 : 0);
  }
  for (let j = 0; j < 9; j++) {
    for (let i = 0; i < 8; i++) {
      if (cell.mat[(y + j) * SPRITE_W + x + i] !== SKIN) continue;
      const hair =
        view === 0 ? j < 3 || (j < 5 && (i === 0 || i === 7)) :
        view === 1 ? j < 3 || (j < 6 && i < 2) :
        view === 2 ? j < 3 || (j < 7 && i < 4) :
        view === 3 ? j < 6 || i < 5 :
        j < 7;
      if (hair) cell.set(x + i, y + j, HAIR, j === 1 && i > 1 && i < 5 ? 1 : i >= 6 ? -1 : 0);
    }
  }
  if (view === 0) {
    cell.set(x + 2, y + 5, EYE);
    cell.set(x + 5, y + 5, EYE);
    cell.rect(x + 3, y + 7, 2, 1, SKIN, -1);
  } else if (view === 1) {
    cell.set(x + 4, y + 5, EYE);
    cell.set(x + 6, y + 5, EYE);
  } else if (view === 2) {
    cell.set(x + 6, y + 5, EYE);
    cell.set(x + 8, y + 5, SKIN);
    cell.set(x + 4, y + 5, SKIN, -1); // ухо
  }
}

function drawFigure(cell: Cell, view: number, frame: number): void {
  const p = pose(frame);
  const profile = PROFILE[view];
  const width = TORSO_W[view];
  const lift = p.jump;
  const cx = SPRITE_ANCHOR_X;
  const lean = Math.round(p.lean * profile);
  const top = 13 + p.bob - lift;
  const hipY = 25 + p.bob - lift;
  const left = cx - (width >> 1) + lean;

  const gap = profile === 1 ? 1 : 3;
  // Дальняя нога рисуется первой.
  drawLeg(cell, view, cx + gap - (profile === 1 ? 1 : 0), hipY, p.stepB, p.liftB + lift);
  drawLeg(cell, view, cx - gap + (profile === 1 ? 1 : 0), hipY, p.stepA, p.liftA + lift);

  // Шорты.
  for (let j = 0; j < 5; j++) {
    const inset = profile === 1 ? 1 : 0;
    for (let i = inset; i < width - inset; i++) {
      // Разрез между штанинами.
      if (j > 2 && profile < 1 && Math.abs(i - (width >> 1)) < 1) continue;
      cell.set(left + i - (lean >> 1), hipY - 3 + j, SHORTS, i <= 1 ? 1 : i >= width - 2 ? -1 : 0);
    }
  }

  const leftShoulder = profile === 1 ? cx + lean : left;
  const rightShoulder = profile === 1 ? cx + lean : left + width - 1;
  // Дальняя рука — до торса, ближняя — после.
  drawArm(cell, view, -1, leftShoulder, top + 2, p.arms, p.swing);

  const height = hipY - 2 - top;
  for (let j = 0; j < height; j++) {
    const inset = j === 0 ? 2 : j === 1 ? 1 : j > height - 3 ? 1 : 0;
    const shift = Math.round(-lean * (j / height) * 0.5);
    for (let i = inset; i < width - inset; i++) {
      const shade = i >= width - 3 ? -1 : i <= 2 && j < 6 ? 1 : j === height - 1 ? -1 : 0;
      cell.set(left + i + shift, top + j, SHIRT, shade, i, j);
    }
  }
  // Воротник.
  cell.rect(cx - 2 + lean, top, 4, 1, TRIM);

  drawArm(cell, view, 1, rightShoulder, top + 2, p.arms, p.swing);
  drawHead(cell, view, cx - 4 + lean + (view === 1 ? 1 : view === 2 ? 1 : 0), top - 10);

  cell.backX = cx + lean - (view === 3 ? 1 : 0);
  cell.backY = top + 2;
}

/** Лежачие кадры — поворот стоячих на 90°/180°: пиксели не искажаются. */
function layDown(src: Cell, dst: Cell, headX: number, headY: number): void {
  const cx = SPRITE_ANCHOR_X;
  const cy = 19;
  for (let y = 0; y < SPRITE_H; y++) {
    for (let x = 0; x < SPRITE_W; x++) {
      const i = y * SPRITE_W + x;
      if (src.mat[i] === EMPTY) continue;
      const side = x - cx;
      const up = cy - y;
      // Вдоль взгляда тело короче — лёгкий ракурс.
      const px = headX !== 0 ? cx + up * headX : cx + side;
      const py = headX !== 0 ? SPRITE_ANCHOR_Y - 8 + side : SPRITE_ANCHOR_Y - 13 + Math.round(up * headY * 0.72);
      dst.set(px, py, src.mat[i], src.shade[i], src.u[i], src.v[i]);
    }
  }
}

function buildCell(view: number, frame: number): Cell {
  const cell = new Cell();
  if (frame === FRAME_SLIDE || frame === FRAME_DOWN || frame === FRAME_DIVE) {
    // Подкат — голова сзади, бросок и падение — впереди.
    const lead = frame === FRAME_SLIDE ? -1 : 1;
    const upright = new Cell();
    if (view >= 1 && view <= 3) {
      drawFigure(upright, frame === FRAME_SLIDE ? 2 : 1, frame);
      layDown(upright, cell, lead, 0);
    } else {
      drawFigure(upright, view, frame);
      layDown(upright, cell, 0, view === 0 ? lead : -lead);
    }
    cell.backY = -1;
  } else {
    drawFigure(cell, view, frame);
  }
  // Контур в 1 px вокруг силуэта.
  const { mat } = cell;
  const solid = (x: number, y: number): boolean =>
    x >= 0 && y >= 0 && x < SPRITE_W && y < SPRITE_H && mat[y * SPRITE_W + x] > OUTLINE;
  for (let y = 0; y < SPRITE_H; y++) {
    for (let x = 0; x < SPRITE_W; x++) {
      if (!solid(x, y) && (solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1))) {
        cell.set(x, y, OUTLINE);
      }
    }
  }
  return cell;
}

export interface PlayerTemplate {
  /** `[view * FRAMES + frame]` */
  readonly cells: readonly Cell[];
}

export function buildTemplate(): PlayerTemplate {
  const cells: Cell[] = [];
  for (let view = 0; view < VIEWS; view++) {
    for (let frame = 0; frame < FRAMES; frame++) cells.push(buildCell(view, frame));
  }
  return { cells };
}

/** Где на спине рисовать номер: строки 3–5, x = −1 — номер не виден. */
export function numberAnchors(template: PlayerTemplate): { x: Int8Array; y: Int8Array } {
  const x = new Int8Array(8 * FRAMES).fill(-1);
  const y = new Int8Array(8 * FRAMES);
  for (let row = 3; row <= 5; row++) {
    const view = row === 5 ? 3 : row;
    for (let frame = 0; frame < FRAMES; frame++) {
      const cell = template.cells[view * FRAMES + frame];
      if (cell.backY < 0) continue;
      x[row * FRAMES + frame] = row === 5 ? SPRITE_W - cell.backX : cell.backX;
      y[row * FRAMES + frame] = cell.backY;
    }
  }
  return { x, y };
}

export function anchorIndex(row: number, frame: number): number {
  return row * FRAMES + frame;
}

export interface Look {
  kit: KitColors;
  skin: string;
  hair: string;
  keeper: boolean;
}

/** 0xAABBGGRR с осветлением (`k > 0`) или затемнением. */
function tone(hex: string, k: number): number {
  const n = parseInt(hex.slice(1), 16);
  let out = 255 << 24;
  for (let i = 0; i < 3; i++) {
    const c = (n >> (16 - i * 8)) & 255;
    const v = Math.round(k > 0 ? c + (255 - c) * k : c * (1 + k));
    out |= v << (i * 8);
  }
  return out >>> 0;
}

function tones(hex: string): number[] {
  return [tone(hex, -0.28), tone(hex, 0), tone(hex, 0.22)];
}

function usesAlt(kit: KitColors, u: number, v: number): boolean {
  switch (kit.pattern) {
    case 'stripes':
      return (((u + 1) >> 1) & 1) === 1;
    case 'hoops':
      return ((v >> 1) & 1) === 1;
    case 'halves':
      return u >= 6;
    case 'sash':
      return Math.abs(u - (10 - v)) < 2;
    default:
      return false;
  }
}

/** Перекраска шаблона в цвета конкретной формы и внешности. */
export function paintSheet(pool: BufferPool, template: PlayerTemplate, look: Look): HTMLCanvasElement {
  const { kit, keeper } = look;
  const shirt = tones(kit.shirt);
  const alt = tones(kit.shirtAlt);
  const palette: number[][] = new Array<number[]>(MATERIALS);
  palette[OUTLINE] = tones('#14161e').map(() => tone('#14161e', 0));
  palette[SKIN] = tones(look.skin);
  palette[HAIR] = tones(look.hair);
  palette[SHORTS] = tones(kit.shorts);
  palette[SOCKS] = tones(kit.socks);
  palette[TRIM] = tones(kit.pattern === 'plain' ? (kit.socks === '#f6f6fa' ? '#c9a227' : '#f0f0f4') : kit.shirtAlt);
  palette[BOOT] = tones('#1c1c22');
  palette[EYE] = [tone('#241a16', 0), tone('#241a16', 0), tone('#241a16', 0)];
  palette[FOREARM] = keeper ? shirt : palette[SKIN];
  palette[HAND] = keeper ? tones('#e8ece0') : palette[SKIN];

  const { canvas, ctx } = pool.create(SPRITE_W * FRAMES, SPRITE_H * 8);
  const image = ctx.createImageData(canvas.width, canvas.height);
  const pixels = new Uint32Array(image.data.buffer);
  const paint = (view: number, frame: number, row: number, mirror: boolean): void => {
    const cell = template.cells[view * FRAMES + frame];
    const originX = frame * SPRITE_W;
    for (let y = 0; y < SPRITE_H; y++) {
      for (let x = 0; x < SPRITE_W; x++) {
        const i = y * SPRITE_W + x;
        const mat = cell.mat[i];
        if (mat === EMPTY) continue;
        // Рукава халвсов берут цвет своей половины.
        const ramp =
          mat === SHIRT ? (usesAlt(kit, cell.u[i], cell.v[i]) ? alt : shirt) :
          mat === SLEEVE ? (kit.pattern === 'halves' && x > SPRITE_ANCHOR_X ? alt : shirt) :
          palette[mat];
        const dx = mirror ? SPRITE_W - x : x;
        if (dx >= SPRITE_W) continue;
        pixels[(row * SPRITE_H + y) * canvas.width + originX + dx] = ramp[cell.shade[i] + 1];
      }
    }
  };
  for (let view = 0; view < VIEWS; view++) {
    for (let frame = 0; frame < FRAMES; frame++) {
      paint(view, frame, view, false);
      // SE→SW, E→W, NE→NW зеркально.
      if (view >= 1 && view <= 3) paint(view, frame, 8 - view, true);
    }
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

/** Цифры 3×5, по 15 бит построчно сверху. */
const DIGITS = [0x7b6f, 0x2c97, 0x73e7, 0x73cf, 0x5bc9, 0x79cf, 0x79ef, 0x7249, 0x7bef, 0x7bcf];
export const NUMBER_W = 9;
export const NUMBER_H = 7;

/** Номер на спину: контрастные цифры с окантовкой. */
export function buildNumber(pool: BufferPool, value: number, shirt: string): HTMLCanvasElement {
  const { canvas, ctx } = pool.create(NUMBER_W, NUMBER_H);
  const n = parseInt(shirt.slice(1), 16);
  const bright = ((n >> 16) * 3 + ((n >> 8) & 255) * 6 + (n & 255)) / 10 > 140;
  const text = String(value);
  const from = (NUMBER_W - text.length * 4 + 1) >> 1;
  const pass = (color: string, dx: number, dy: number): void => {
    ctx.fillStyle = color;
    for (let c = 0; c < text.length; c++) {
      const bits = DIGITS[Number(text[c])];
      for (let i = 0; i < 15; i++) {
        if ((bits >> (14 - i)) & 1) ctx.fillRect(from + c * 4 + (i % 3) + dx, 1 + ((i / 3) | 0) + dy, 1, 1);
      }
    }
  };
  const edge = bright ? 'rgba(255,255,255,0.7)' : 'rgba(0,0,0,0.55)';
  pass(edge, 1, 0);
  pass(edge, -1, 0);
  pass(edge, 0, 1);
  pass(bright ? '#101428' : '#ffffff', 0, 0);
  return canvas;
}
