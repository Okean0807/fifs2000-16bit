import type { KitColors } from '../types/contracts';
import type { PracticeSim } from '../sim/practice';
import { BALL_R } from '../sim/ball';
import { type Camera, depthOf, projectX, projectY } from './camera';
import { createBuffer } from './buffer';
import {
  LAYER_BEHIND_GOAL, LAYER_FRONT, LAYER_IN_GOAL, PitchRenderer, goalLayer,
} from './pitchRenderer';
import {
  FRAME_KICK, SPRITE_ANCHOR_X, SPRITE_ANCHOR_Y, SPRITE_H, SPRITE_W, buildPlayerSheet, directionRow,
} from './playerSprites';
import { SpriteQueue } from './spriteQueue';

const BALL_CELL = 8;
const BALL_FRAMES = 4;
/** Путь игрока на один кадр бега, u. */
const STRIDE_LENGTH = 11;

const SHADOW = 'rgba(0,0,0,0.32)';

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

/** Овальная тень из горизонтальных полос, без сглаживания. */
function buildShadow(width: number, height: number): HTMLCanvasElement {
  const { canvas, ctx } = createBuffer(width, height);
  ctx.fillStyle = SHADOW;
  for (let y = 0; y < height; y++) {
    const t = ((y + 0.5) / height) * 2 - 1;
    const half = Math.round((width / 2) * Math.sqrt(1 - t * t));
    ctx.fillRect((width >> 1) - half, y, half * 2, 1);
  }
  return canvas;
}

function buildMarker(): HTMLCanvasElement {
  const { canvas, ctx } = createBuffer(9, 6);
  ctx.fillStyle = '#14161e';
  for (let y = 0; y < 5; y++) ctx.fillRect(y, y, 9 - y * 2, 2);
  ctx.fillStyle = '#ffe14a';
  for (let y = 0; y < 3; y++) ctx.fillRect(y + 2, y + 1, 5 - y * 2, 1);
  return canvas;
}

export class PracticeRenderer {
  private readonly pitch = new PitchRenderer();
  private readonly sheet: HTMLCanvasElement;
  private readonly ballSheet = buildBallSheet();
  private readonly playerShadow = buildShadow(14, 6);
  private readonly ballShadow = buildShadow(8, 4);
  private readonly marker = buildMarker();
  private readonly queue: SpriteQueue;

  constructor(sim: PracticeSim, kit: KitColors) {
    const { skinColor, hairColor } = sim.player.data;
    this.sheet = buildPlayerSheet({ kit, skin: skinColor, hair: hairColor });
    this.queue = new SpriteQueue(this.ballSheet);
  }

  render(ctx: CanvasRenderingContext2D, camera: Camera, sim: PracticeSim, alpha: number): void {
    const mode = camera.mode;
    const p = sim.player;
    const b = sim.ball;
    const px = p.prevX + (p.x - p.prevX) * alpha;
    const py = p.prevY + (p.y - p.prevY) * alpha;
    const bx = b.prevX + (b.x - b.prevX) * alpha;
    const by = b.prevY + (b.y - b.prevY) * alpha;
    const bz = b.prevZ + (b.z - b.prevZ) * alpha;

    // Раньше любых toScreen*: фиксирует смещение кадра.
    camera.beginFrame(alpha);
    const playerX = camera.toScreenX(px, py);
    const playerY = camera.toScreenY(px, py, 0);
    const ballX = camera.toScreenX(bx, by);
    const ballY = camera.toScreenY(bx, by, 0);

    this.pitch.drawGround(ctx, camera);
    ctx.drawImage(this.playerShadow, playerX - 7, playerY - 3);
    ctx.drawImage(this.ballShadow, ballX - 4, ballY - 2);

    let frame = 0;
    if (p.kickTimer > 0) frame = FRAME_KICK;
    else if (p.speed > 12) frame = 1 + (((p.runDistance / STRIDE_LENGTH) | 0) & 3);
    const row = directionRow(projectX(mode, p.faceX, p.faceY), projectY(mode, p.faceX, p.faceY, 0));
    const ballFrame = ((b.rolled / 9) | 0) & (BALL_FRAMES - 1);

    this.queue.clear();
    this.queue.add(
      this.sheet, frame * SPRITE_W, row * SPRITE_H, SPRITE_W, SPRITE_H,
      playerX - SPRITE_ANCHOR_X, playerY - SPRITE_ANCHOR_Y,
      depthOf(mode, px, py), goalLayer(mode, px, py, 0),
    );
    this.queue.add(
      this.ballSheet, ballFrame * BALL_CELL, 0, BALL_CELL, BALL_CELL,
      ballX - 4, camera.toScreenY(bx, by, bz + BALL_R) - 4,
      depthOf(mode, bx, by), goalLayer(mode, bx, by, bz),
    );

    this.queue.drawLayer(ctx, LAYER_BEHIND_GOAL);
    this.pitch.drawGoalsBack(ctx, camera);
    this.queue.drawLayer(ctx, LAYER_IN_GOAL);
    this.pitch.drawGoalsFront(ctx, camera);
    this.queue.drawLayer(ctx, LAYER_FRONT);

    ctx.drawImage(this.marker, playerX - 4, playerY - 33);
    if (sim.charge !== 'none') this.drawPowerBar(ctx, playerX, playerY + 5, sim.power);
  }

  private drawPowerBar(ctx: CanvasRenderingContext2D, x: number, y: number, power: number): void {
    ctx.fillStyle = '#14161e';
    ctx.fillRect(x - 13, y, 26, 5);
    ctx.fillStyle = power < 0.5 ? '#58d858' : power < 0.85 ? '#ffd23c' : '#f04030';
    ctx.fillRect(x - 12, y + 1, (power * 24) | 0, 3);
  }
}
