import type { KitColors, TeamData } from '../types/contracts';
import { VIEW_H, VIEW_W } from '../core/constants';
import { BALL_R } from '../sim/ball';
import type { Footballer } from '../sim/footballer';
import type { MatchState } from '../sim/matchState';
import { type Camera, PX_PER_UNIT, depthOf, projectX, projectY } from './camera';
import { BufferPool } from '../../../console/buffer';
import { Effects } from './effects';
import {
  LAYER_BEHIND_GOAL, LAYER_FRONT, LAYER_IN_GOAL, PitchRenderer, goalLayer,
} from './pitchRenderer';
import {
  FRAME_CHEER, FRAME_CHEST, FRAME_DIVE, FRAME_DOWN, FRAME_HEADER, FRAME_HOLD, FRAME_IDLE, FRAME_PASS,
  FRAME_READY, FRAME_RUN, FRAME_SHOT, FRAME_SLIDE, FRAME_TACKLE, FRAME_THROW, FRAME_WINDUP, NUMBER_H,
  NUMBER_W, RUN_FRAMES, SPRITE_ANCHOR_X, SPRITE_ANCHOR_Y, SPRITE_H, SPRITE_W, anchorIndex,
  buildNumber, buildTemplate, directionRow, numberAnchors, paintSheet,
} from './playerSprites';
import { SpriteQueue } from './spriteQueue';

const BALL_CELL = 11;
const BALL_FRAMES = 4;
/** Путь игрока на один кадр бега, u. */
const STRIDE_LENGTH = 8;
/** Формы ближе этого расстояния в RGB считаются похожими. */
const KIT_CLASH = 130;

const MARKER_W = 15;
const MARKER_H = 9;
const EDGE = 8;
/** Верхняя граница маркера: ниже плашек HUD. */
const EDGE_TOP = 58;

function buildBallSheet(pool: BufferPool): HTMLCanvasElement {
  const { canvas, ctx } = pool.create(BALL_CELL * BALL_FRAMES, BALL_CELL);
  const c = (BALL_CELL - 1) / 2;
  const spots = [[4, 4], [6, 3], [3, 6], [6, 6]];
  for (let f = 0; f < BALL_FRAMES; f++) {
    for (let y = 0; y < BALL_CELL; y++) {
      for (let x = 0; x < BALL_CELL; x++) {
        const d = Math.hypot(x - c, y - c);
        if (d > c + 0.3) continue;
        const light = x - c + (y - c);
        ctx.fillStyle = d > c - 0.8 ? '#20222c' : light > 2 ? '#aab4c4' : light < -3 ? '#ffffff' : '#e6eaf2';
        ctx.fillRect(f * BALL_CELL + x, y, 1, 1);
      }
    }
    ctx.fillStyle = '#30343f';
    ctx.fillRect(f * BALL_CELL + spots[f][0] - 1, spots[f][1] - 1, 3, 3);
    ctx.fillRect(f * BALL_CELL + ((spots[f][0] + 4) % 7) + 2, ((spots[f][1] + 3) % 6) + 2, 2, 2);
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

/** Мягкая тень: плотное ядро и прозрачный ореол. */
function buildShadow(pool: BufferPool, width: number, height: number): HTMLCanvasElement {
  const { canvas, ctx } = pool.create(width, height);
  ctx.fillStyle = 'rgba(0,0,0,0.16)';
  fillEllipse(ctx, width, height, 0);
  fillEllipse(ctx, width, height, 1);
  fillEllipse(ctx, width, height, 2);
  return canvas;
}

function buildRing(pool: BufferPool, color: string): HTMLCanvasElement {
  const { canvas, ctx } = pool.create(30, 14);
  ctx.fillStyle = color;
  fillEllipse(ctx, 30, 14, 0);
  ctx.globalCompositeOperation = 'destination-out';
  fillEllipse(ctx, 30, 14, 2);
  return canvas;
}

function buildMarker(pool: BufferPool, color: string): HTMLCanvasElement {
  const { canvas, ctx } = pool.create(MARKER_W, MARKER_H);
  ctx.fillStyle = '#14161e';
  for (let y = 0; y < 8; y++) ctx.fillRect(y, y, MARKER_W - y * 2, 2);
  ctx.fillStyle = color;
  for (let y = 0; y < 6; y++) ctx.fillRect(y + 2, y + 1, MARKER_W - 4 - y * 2, 1);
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
  private readonly pool = new BufferPool();
  private readonly pitch = new PitchRenderer(this.pool);
  private readonly effects = new Effects(this.pool);
  private readonly template = buildTemplate();
  private readonly anchors = numberAnchors(this.template);
  private readonly looks = new Map<string, HTMLCanvasElement>();
  /** Листы по индексу заявки: в полевой и во вратарской форме. */
  private readonly fieldSheets: HTMLCanvasElement[] = [];
  private readonly keeperSheets: (HTMLCanvasElement | null)[] = [];
  private readonly numbers: HTMLCanvasElement[] = [];
  private readonly ballSheet = buildBallSheet(this.pool);
  private readonly playerShadow = buildShadow(this.pool, 22, 10);
  private readonly ballShadow = buildShadow(this.pool, 12, 6);
  private readonly activeRing = buildRing(this.pool, '#ffe14a');
  private readonly activeMarker = buildMarker(this.pool, '#ffe14a');
  private readonly pressRing = buildRing(this.pool, '#58c8ff');
  private readonly pressMarker = buildMarker(this.pool, '#58c8ff');
  private readonly queue = new SpriteQueue(this.ballSheet);
  private readonly awayKit: KitColors;

  constructor(m: MatchState) {
    const { home, away } = m.request;
    this.awayKit = pickAwayKit(home, away);
    for (let i = 0; i < m.squad.length; i++) {
      const data = m.squad[i];
      const keeper = data.position === 'GK';
      this.fieldSheets.push(this.sheetOf(m, i, false));
      this.keeperSheets.push(keeper ? this.sheetOf(m, i, true) : null);
      const kit = this.kitOf(m, i, keeper);
      this.numbers.push(buildNumber(this.pool, data.shirtNumber, kit.shirt));
    }
  }

  private kitOf(m: MatchState, index: number, keeper: boolean): KitColors {
    const side = m.sideOfSquad(index);
    const team = side === 0 ? m.request.home : m.request.away;
    return keeper ? team.kitKeeper : side === 0 ? team.kitHome : this.awayKit;
  }

  private sheetOf(m: MatchState, index: number, keeper: boolean): HTMLCanvasElement {
    const { skinColor: skin, hairColor: hair } = m.squad[index];
    const key = `${m.sideOfSquad(index)}|${keeper}|${skin}|${hair}`;
    let sheet = this.looks.get(key);
    if (!sheet) {
      sheet = paintSheet(this.pool, this.template, { kit: this.kitOf(m, index, keeper), skin, hair, keeper });
      this.looks.set(key, sheet);
    }
    return sheet;
  }

  /** Новый матч теми же командами. */
  reset(): void {
    this.effects.reset();
  }

  /** Один раз на шаг симуляции. */
  update(dt: number, m: MatchState): void {
    this.effects.update(dt, m);
    // Вратаря удалили, запасного нет: в ворота встал полевой — лист красится один раз.
    for (let side = 0; side < 2; side++) {
      const index = m.players[side * 11].squadIndex;
      if (this.keeperSheets[index] === null) this.keeperSheets[index] = this.sheetOf(m, index, true);
    }
  }

  destroy(): void {
    this.pool.release();
    this.looks.clear();
  }

  render(ctx: CanvasRenderingContext2D, camera: Camera, m: MatchState, alpha: number): void {
    // Раньше любых toScreen*: фиксирует смещение кадра.
    camera.beginFrame(alpha);
    this.pitch.drawGround(ctx, camera, this.effects.crowdFrame);
    this.effects.drawPuddles(ctx, camera, m);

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
    const cheering = cheeringSide(m);
    for (let i = 0; i < 22; i++) {
      const p = m.players[i];
      if (p.hidden) continue;
      const x = p.prevX + (p.x - p.prevX) * alpha;
      const y = p.prevY + (p.y - p.prevY) * alpha;
      const sx = camera.toScreenX(x, y);
      const sy = camera.toScreenY(x, y, 0);
      if (sx < -SPRITE_W || sx > VIEW_W + SPRITE_W || sy < -8 || sy > VIEW_H + SPRITE_H) continue;

      if (i === m.controlled) ctx.drawImage(this.activeRing, sx - 15, sy - 7);
      else if (i === second) ctx.drawImage(this.pressRing, sx - 15, sy - 7);
      ctx.drawImage(this.playerShadow, sx - 11, sy - 5);
      const row = directionRow(projectX(mode, p.faceX, p.faceY), projectY(mode, p.faceX, p.faceY, 0));
      const keeper = i % 11 === 0;
      let frame = i === thrower ? FRAME_THROW : frameOf(p, keeper, m);
      if (p.team === cheering && frame <= FRAME_RUN && p.speed < 30) {
        frame = FRAME_CHEER + (((m.tick / 12 + i) | 0) & 1);
      }
      const left = sx - SPRITE_ANCHOR_X;
      const top = sy - SPRITE_ANCHOR_Y - ((p.z * PX_PER_UNIT) | 0);
      const depth = depthOf(mode, x, y);
      const layer = goalLayer(mode, x, y, 0);
      const sheet = (keeper ? this.keeperSheets[p.squadIndex] : null) ?? this.fieldSheets[p.squadIndex];
      this.queue.add(sheet, frame * SPRITE_W, row * SPRITE_H, SPRITE_W, SPRITE_H, left, top, depth, layer);
      const anchor = anchorIndex(row, frame);
      const nx = this.anchors.x[anchor];
      if (nx >= 0) {
        this.queue.add(
          this.numbers[p.squadIndex], 0, 0, NUMBER_W, NUMBER_H,
          left + nx - (NUMBER_W >> 1), top + this.anchors.y[anchor], depth, layer,
        );
      }
    }

    const half = BALL_CELL >> 1;
    ctx.drawImage(this.ballShadow, ballX - 6, ballY - 3);
    this.queue.add(
      this.ballSheet, (((b.rolled / 9) | 0) & (BALL_FRAMES - 1)) * BALL_CELL, 0, BALL_CELL, BALL_CELL,
      ballX - half, camera.toScreenY(bx, by, bz + BALL_R) - half,
      depthOf(mode, bx, by), goalLayer(mode, bx, by, bz),
    );

    const leftNet = this.effects.netFrameOf(0);
    const rightNet = this.effects.netFrameOf(1);
    this.queue.drawLayer(ctx, LAYER_BEHIND_GOAL);
    this.pitch.drawGoalsBack(ctx, camera, leftNet, rightNet);
    this.queue.drawLayer(ctx, LAYER_IN_GOAL);
    this.pitch.drawGoalsFront(ctx, camera, leftNet, rightNet);
    this.queue.drawLayer(ctx, LAYER_FRONT);
    this.effects.drawSpray(ctx, camera, m);
    this.effects.drawSky(ctx, m);

    if (m.cardIndex >= 0) {
      const p = m.players[m.cardIndex];
      const cx = camera.toScreenX(p.x, p.y) + 9;
      const cy = camera.toScreenY(p.x, p.y, 0) - 54;
      drawCard(ctx, cx, cy, m.noticeCard);
    }
    if (second >= 0) this.drawMarker(ctx, camera, m.players[second], alpha, this.pressMarker);
    if (m.controlled >= 0) {
      const p = m.players[m.controlled];
      this.drawMarker(ctx, camera, p, alpha, this.activeMarker);
      if (m.charge !== 'none') {
        this.drawPowerBar(ctx, camera.toScreenX(p.x, p.y), camera.toScreenY(p.x, p.y, 0) + 9, m.power);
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
    let sy = camera.toScreenY(x, y, 0) - 47;
    if (sx < EDGE) sx = EDGE;
    else if (sx > VIEW_W - EDGE - MARKER_W) sx = VIEW_W - EDGE - MARKER_W;
    if (sy < EDGE) sy = sx < 210 || sx > VIEW_W - 110 ? EDGE_TOP : EDGE;
    else if (sy > VIEW_H - EDGE - MARKER_H) sy = VIEW_H - EDGE - MARKER_H;
    ctx.drawImage(image, sx, sy);
  }

  private drawPowerBar(ctx: CanvasRenderingContext2D, x: number, y: number, power: number): void {
    ctx.fillStyle = '#14161e';
    ctx.fillRect(x - 18, y, 36, 7);
    ctx.fillStyle = power < 0.5 ? '#58d858' : power < 0.85 ? '#ffd23c' : '#f04030';
    ctx.fillRect(x - 17, y + 1, (power * 34) | 0, 5);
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

/** Кто празднует гол: забившая команда или −1. */
function cheeringSide(m: MatchState): number {
  if (m.phase !== 'goal' || m.shootout || m.lastScorer < 0) return -1;
  const team = m.players[m.lastScorer].team;
  return m.ownGoal ? 1 - team : team;
}

function frameOf(p: Footballer, keeper: boolean, m: MatchState): number {
  switch (p.action) {
    case 'kick':
      if (p.gesture === 'header') return FRAME_HEADER;
      if (p.gesture === 'shot') return p.progress < 0.3 ? FRAME_WINDUP : FRAME_SHOT;
      return FRAME_PASS;
    case 'tackle':
      return FRAME_TACKLE;
    case 'slide':
      return FRAME_SLIDE;
    case 'throw':
      return FRAME_THROW;
    case 'dive':
      return FRAME_DIVE;
    case 'down':
    case 'recover':
      return FRAME_DOWN;
    case 'stumble':
      return FRAME_CHEST;
    case 'hold':
      return FRAME_HOLD;
    default:
      if (p.gestureTimer > 0) return p.gesture === 'header' ? FRAME_HEADER : FRAME_CHEST;
      if (p.speed > 12) return FRAME_RUN + (((p.runDistance / STRIDE_LENGTH) | 0) % RUN_FRAMES);
      // Вратарь собирается, когда мяч близко.
      if (keeper && Math.abs(m.ball.x - p.x) + Math.abs(m.ball.y - p.y) < 320) return FRAME_READY;
      return FRAME_IDLE + (((m.tick / 32 + p.index) | 0) & 1);
  }
}
