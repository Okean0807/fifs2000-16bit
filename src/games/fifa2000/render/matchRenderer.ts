import type { KitColors, TeamData } from '../types/contracts';
import { VIEW_H, VIEW_W } from '../core/constants';
import { BALL_R } from '../sim/ball';
import type { Footballer } from '../sim/footballer';
import type { MatchState } from '../sim/matchState';
import { type Camera, depthOf, projectX, projectY } from './camera';
import { createBuffer, releaseBuffer } from '../../../console/buffer';
import {
  LAYER_BEHIND_GOAL, LAYER_FRONT, LAYER_IN_GOAL, PitchRenderer, goalLayer,
} from './pitchRenderer';
import {
  FRAME_KICK, FRAME_LYING, FRAME_SLIDE, FRAME_THROW, SPRITE_ANCHOR_X, SPRITE_ANCHOR_Y, SPRITE_H, SPRITE_W,
  buildPlayerSheet, directionRow,
} from './playerSprites';
import { SpriteQueue } from './spriteQueue';

const BALL_CELL = 8;
const BALL_FRAMES = 4;
/** Путь игрока на один кадр бега, u. */
const STRIDE_LENGTH = 11;
const SHADOW = 'rgba(0,0,0,0.32)';
/** Формы ближе этого расстояния в RGB считаются похожими. */
const KIT_CLASH = 130;

const MARKER_W = 11;
const MARKER_H = 7;
const EDGE = 6;
/** Верхняя граница маркера: ниже плашек HUD. */
const EDGE_TOP = 48;

function buildBallSheet(): HTMLCanvasElement {
  const { canvas, ctx } = createBuffer(BALL_CELL * BALL_FRAMES, BALL_CELL);
  const rows = ['..####..', '.######.', '########', '########', '########', '########', '.######.', '..####..'];
  const spots = [[3, 3], [4, 2], [2, 4], [4, 4]];
  for (let f = 0; f < BALL_FRAMES; f++) {
    for (let y = 0; y < BALL_CELL; y++) {
      for (let x = 0; x < BALL_CELL; x++) {
        if (rows[y][x] !== '#') continue;
        const edge =
          x === 0 || y === 0 || x === 7 || y === 7 || rows[y][x - 1] !== '#' || rows[y][x + 1] !== '#';
        ctx.fillStyle = edge ? '#20222c' : y >= 5 ? '#b8c0cc' : '#ffffff';
        ctx.fillRect(f * BALL_CELL + x, y, 1, 1);
      }
    }
    ctx.fillStyle = '#30343f';
    ctx.fillRect(f * BALL_CELL + spots[f][0], spots[f][1], 2, 2);
  }
  return canvas;
}

/** Закрашенный эллипс из горизонтальных полос, без сглаживания. */
function fillEllipse(ctx: CanvasRenderingContext2D, width: number, height: number, inset: number): void {
  const w = width - inset * 2;
  const h = height - inset * 2;
  for (let y = 0; y < h; y++) {
    const t = ((y + 0.5) / h) * 2 - 1;
    const half = Math.round((w / 2) * Math.sqrt(1 - t * t));
    ctx.fillRect((width >> 1) - half, y + inset, half * 2, 1);
  }
}

function buildShadow(width: number, height: number): HTMLCanvasElement {
  const { canvas, ctx } = createBuffer(width, height);
  ctx.fillStyle = SHADOW;
  fillEllipse(ctx, width, height, 0);
  return canvas;
}

function buildRing(color: string): HTMLCanvasElement {
  const { canvas, ctx } = createBuffer(22, 10);
  ctx.fillStyle = color;
  fillEllipse(ctx, 22, 10, 0);
  ctx.globalCompositeOperation = 'destination-out';
  fillEllipse(ctx, 22, 10, 1);
  return canvas;
}

function buildMarker(color: string): HTMLCanvasElement {
  const { canvas, ctx } = createBuffer(MARKER_W, MARKER_H);
  ctx.fillStyle = '#14161e';
  for (let y = 0; y < 6; y++) ctx.fillRect(y, y, MARKER_W - y * 2, 2);
  ctx.fillStyle = color;
  for (let y = 0; y < 4; y++) ctx.fillRect(y + 2, y + 1, MARKER_W - 4 - y * 2, 1);
  return canvas;
}

/** Средний цвет футболки с учётом узора. */
function shirtDistance(a: KitColors, b: KitColors): number {
  let sum = 0;
  for (let shift = 0; shift <= 16; shift += 8) {
    const mean = (k: KitColors): number => {
      const main = (parseInt(k.shirt.slice(1), 16) >> shift) & 255;
      const alt = (parseInt(k.shirtAlt.slice(1), 16) >> shift) & 255;
      return k.pattern === 'plain' ? main : (main + alt) / 2;
    };
    sum += (mean(a) - mean(b)) ** 2;
  }
  return Math.sqrt(sum);
}

/** Гости надевают запасную форму, если основная сливается с формой хозяев. */
function pickAwayKit(home: TeamData, away: TeamData): KitColors {
  return shirtDistance(home.kitHome, away.kitHome) < KIT_CLASH ? away.kitAway : away.kitHome;
}

export class MatchRenderer {
  private readonly pitch = new PitchRenderer();
  /** Листы по индексу заявки: в полевой и во вратарской форме. */
  private readonly fieldSheets: HTMLCanvasElement[];
  private readonly keeperSheets: HTMLCanvasElement[];
  private readonly ballSheet = buildBallSheet();
  private readonly playerShadow = buildShadow(14, 6);
  private readonly ballShadow = buildShadow(8, 4);
  private readonly activeRing = buildRing('#ffe14a');
  private readonly activeMarker = buildMarker('#ffe14a');
  private readonly pressRing = buildRing('#58c8ff');
  private readonly pressMarker = buildMarker('#58c8ff');
  private readonly queue = new SpriteQueue(this.ballSheet);

  constructor(m: MatchState) {
    const { home, away } = m.request;
    const awayKit = pickAwayKit(home, away);
    const cache = new Map<string, HTMLCanvasElement>();
    const sheetOf = (index: number, keeper: boolean): HTMLCanvasElement => {
      const side = m.sideOfSquad(index);
      const kit = keeper ? (side === 0 ? home : away).kitKeeper : side === 0 ? home.kitHome : awayKit;
      const { skinColor: skin, hairColor: hair } = m.squad[index];
      const key = `${side}|${keeper}|${skin}|${hair}`;
      let sheet = cache.get(key);
      if (!sheet) cache.set(key, (sheet = buildPlayerSheet({ kit, skin, hair })));
      return sheet;
    };
    this.fieldSheets = m.squad.map((_, i) => sheetOf(i, false));
    this.keeperSheets = m.squad.map((_, i) => sheetOf(i, true));
  }

  destroy(): void {
    this.pitch.destroy();
    this.fieldSheets.forEach(releaseBuffer);
    this.keeperSheets.forEach(releaseBuffer);
    releaseBuffer(this.ballSheet);
    releaseBuffer(this.playerShadow);
    releaseBuffer(this.ballShadow);
    releaseBuffer(this.activeRing);
    releaseBuffer(this.activeMarker);
    releaseBuffer(this.pressRing);
    releaseBuffer(this.pressMarker);
  }

  render(ctx: CanvasRenderingContext2D, camera: Camera, m: MatchState, alpha: number): void {
    // Раньше любых toScreen*: фиксирует смещение кадра.
    camera.beginFrame(alpha);
    this.pitch.drawGround(ctx, camera);

    const mode = camera.mode;
    const b = m.ball;
    const bx = b.prevX + (b.x - b.prevX) * alpha;
    const by = b.prevY + (b.y - b.prevY) * alpha;
    const bz = b.prevZ + (b.z - b.prevZ) * alpha;
    const ballX = camera.toScreenX(bx, by);
    const ballY = camera.toScreenY(bx, by, 0);

    this.queue.clear();
    const second = this.secondPresser(m);
    const thrower = m.phase === 'setPiece' && m.setKind === 'throwIn' && m.setReady ? m.taker : -1;
    if (m.phase === 'setPiece' && m.setReady && m.setKind !== 'penalty' && m.humanTeam === m.setSide) {
      drawAim(ctx, camera, m, bx, by);
    }
    for (let i = 0; i < 22; i++) {
      const p = m.players[i];
      if (p.hidden) continue;
      const x = p.prevX + (p.x - p.prevX) * alpha;
      const y = p.prevY + (p.y - p.prevY) * alpha;
      const sx = camera.toScreenX(x, y);
      const sy = camera.toScreenY(x, y, 0);
      if (sx < -20 || sx > VIEW_W + 20 || sy < -5 || sy > VIEW_H + 30) continue;

      if (i === m.controlled) ctx.drawImage(this.activeRing, sx - 11, sy - 5);
      else if (i === second) ctx.drawImage(this.pressRing, sx - 11, sy - 5);
      ctx.drawImage(this.playerShadow, sx - 7, sy - 3);
      const row = directionRow(projectX(mode, p.faceX, p.faceY), projectY(mode, p.faceX, p.faceY, 0));
      this.queue.add(
        (i % 11 === 0 ? this.keeperSheets : this.fieldSheets)[p.squadIndex],
        (i === thrower ? FRAME_THROW : frameOf(p)) * SPRITE_W, row * SPRITE_H, SPRITE_W, SPRITE_H,
        sx - SPRITE_ANCHOR_X, sy - SPRITE_ANCHOR_Y - (p.z | 0),
        depthOf(mode, x, y), goalLayer(mode, x, y, 0),
      );
    }

    ctx.drawImage(this.ballShadow, ballX - 4, ballY - 2);
    this.queue.add(
      this.ballSheet, (((b.rolled / 9) | 0) & (BALL_FRAMES - 1)) * BALL_CELL, 0, BALL_CELL, BALL_CELL,
      ballX - 4, camera.toScreenY(bx, by, bz + BALL_R) - 4,
      depthOf(mode, bx, by), goalLayer(mode, bx, by, bz),
    );

    this.queue.drawLayer(ctx, LAYER_BEHIND_GOAL);
    this.pitch.drawGoalsBack(ctx, camera);
    this.queue.drawLayer(ctx, LAYER_IN_GOAL);
    this.pitch.drawGoalsFront(ctx, camera);
    this.queue.drawLayer(ctx, LAYER_FRONT);

    if (m.cardIndex >= 0) {
      const p = m.players[m.cardIndex];
      const cx = camera.toScreenX(p.x, p.y) + 6;
      const cy = camera.toScreenY(p.x, p.y, 0) - 40;
      drawCard(ctx, cx, cy, m.noticeCard);
    }
    if (second >= 0) this.drawMarker(ctx, camera, m.players[second], alpha, this.pressMarker);
    if (m.controlled >= 0) {
      const p = m.players[m.controlled];
      this.drawMarker(ctx, camera, p, alpha, this.activeMarker);
      if (m.charge !== 'none') {
        this.drawPowerBar(ctx, camera.toScreenX(p.x, p.y), camera.toScreenY(p.x, p.y, 0) + 7, m.power);
      }
    }
  }

  /** Партнёр, которого человек послал в прессинг кнопкой `X`. */
  private secondPresser(m: MatchState): number {
    return m.callSecondPress && m.humanTeam !== -1 ? m.teams[m.humanTeam].chaser : -1;
  }

  /** Стрелка над головой; за пределами экрана прижимается к его краю. */
  private drawMarker(
    ctx: CanvasRenderingContext2D, camera: Camera, p: Footballer, alpha: number, image: HTMLCanvasElement,
  ): void {
    const x = p.prevX + (p.x - p.prevX) * alpha;
    const y = p.prevY + (p.y - p.prevY) * alpha;
    let sx = camera.toScreenX(x, y) - (MARKER_W >> 1);
    let sy = camera.toScreenY(x, y, 0) - 34;
    if (sx < EDGE) sx = EDGE;
    else if (sx > VIEW_W - EDGE - MARKER_W) sx = VIEW_W - EDGE - MARKER_W;
    if (sy < EDGE) sy = sx < 140 || sx > VIEW_W - 100 ? EDGE_TOP : EDGE;
    else if (sy > VIEW_H - EDGE - MARKER_H) sy = VIEW_H - EDGE - MARKER_H;
    ctx.drawImage(image, sx, sy);
  }

  private drawPowerBar(ctx: CanvasRenderingContext2D, x: number, y: number, power: number): void {
    ctx.fillStyle = '#14161e';
    ctx.fillRect(x - 13, y, 26, 5);
    ctx.fillStyle = power < 0.5 ? '#58d858' : power < 0.85 ? '#ffd23c' : '#f04030';
    ctx.fillRect(x - 12, y + 1, (power * 24) | 0, 3);
  }
}

const AIM_DOTS = 7;

/** Пунктир прицела на газоне; длина растёт вместе со шкалой силы. */
function drawAim(
  ctx: CanvasRenderingContext2D, camera: Camera, m: MatchState, x: number, y: number,
): void {
  const step = 11 + 9 * m.power;
  for (let i = 1; i <= AIM_DOTS; i++) {
    const wx = x + m.aimX * step * i;
    const wy = y + m.aimY * step * i;
    const size = i === AIM_DOTS ? 5 : 3;
    const sx = camera.toScreenX(wx, wy) - (size >> 1);
    const sy = camera.toScreenY(wx, wy, 0) - (size >> 1);
    ctx.fillStyle = '#14161e';
    ctx.fillRect(sx - 1, sy - 1, size + 2, size + 2);
    ctx.fillStyle = '#ffe14a';
    ctx.fillRect(sx, sy, size, size);
  }
}

/** `card`: 1 — жёлтая, 2 — красная. */
export function drawCard(ctx: CanvasRenderingContext2D, x: number, y: number, card: number): void {
  ctx.fillStyle = '#14161e';
  ctx.fillRect(x, y, 8, 11);
  ctx.fillStyle = card === 2 ? '#e83030' : '#ffd820';
  ctx.fillRect(x + 1, y + 1, 6, 9);
}

function frameOf(p: Footballer): number {
  switch (p.action) {
    case 'kick':
    case 'tackle':
      return FRAME_KICK;
    case 'slide':
      return FRAME_SLIDE;
    case 'throw':
      return FRAME_THROW;
    case 'dive':
    case 'down':
    case 'recover':
      return FRAME_LYING;
    default:
      return p.speed > 12 ? 1 + (((p.runDistance / STRIDE_LENGTH) | 0) & 3) : 0;
  }
}
