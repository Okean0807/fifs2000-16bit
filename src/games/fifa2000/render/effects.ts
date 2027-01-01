import {
  GOAL_DEPTH, GOAL_H, GOAL_HALF_W, PITCH_CY, PITCH_W, VIEW_H, VIEW_W,
} from '../core/constants';
import { BALL_R } from '../sim/ball';
import type { MatchState } from '../sim/matchState';
import { PUDDLE_COUNT } from '../sim/weather';
import { type BufferPool } from '../../../console/buffer';
import { type Camera, projectX, projectY } from './camera';
import { NET_ZONES, netFrame } from './pitchRenderer';

/**
 * Всё, что живёт только на экране: брызги из-под подкатов, дождь и снег, прогиб сетки,
 * реакция трибун. Пулы частиц предвыделены; состояние матча только читается.
 */

const SPRAY = 192;
const RAIN = 200;
const SNOW = 150;
const SPRAY_LIFE = 0.5;
const SPRAY_GRAVITY = 260;
const RIPPLE_TIME = 0.9;
const CHEER_TIME = 3.5;
const FLASHES = 14;

export class Effects {
  /** x, y, z, vx, vy, vz, life на частицу. */
  private readonly spray = new Float32Array(SPRAY * 7);
  private nextSpray = 0;
  private readonly drops = new Float32Array(RAIN * 2);
  private time = 0;
  private cheer = 0;
  private lastScore = 0;
  private readonly rippleTime = new Float32Array(2);
  private readonly rippleZone = new Int8Array(2);
  private readonly inNet = new Uint8Array(2);
  private readonly flashes = new Int16Array(FLASHES * 2);
  private readonly puddle: Record<Camera['mode'], HTMLCanvasElement>;

  constructor(pool: BufferPool) {
    for (let i = 0; i < RAIN; i++) {
      this.drops[i * 2] = Math.random() * VIEW_W;
      this.drops[i * 2 + 1] = Math.random() * VIEW_H;
    }
    this.puddle = { side: buildPuddle(pool, 'side'), iso: buildPuddle(pool, 'iso') };
  }

  reset(): void {
    this.spray.fill(0);
    this.rippleTime.fill(0);
    this.inNet.fill(0);
    this.cheer = 0;
    this.lastScore = 0;
  }

  /** Один раз на шаг симуляции. */
  update(dt: number, m: MatchState): void {
    this.time += dt;
    const score = m.homeScore + m.awayScore;
    if (score > this.lastScore) this.cheer = CHEER_TIME;
    this.lastScore = score;
    if (this.cheer > 0) {
      this.cheer -= dt;
      // Вспышки фотоаппаратов на трибунах.
      const i = (Math.random() * FLASHES) | 0;
      this.flashes[i * 2] = Math.random() * VIEW_W;
      this.flashes[i * 2 + 1] = Math.random() * VIEW_H * 0.35;
    }

    for (let i = 0; i < 22; i++) {
      const p = m.players[i];
      if (p.action === 'slide' && (m.tick & 1) === 0) {
        for (let k = 0; k < 3; k++) this.emit(p.x + p.faceX * 9, p.y + p.faceY * 9, p.faceX, p.faceY);
      }
    }
    // Всплески под катящимся по луже мячом.
    const b = m.ball;
    if (m.weather === 'rain' && b.z < 2 && b.puddles !== null && b.vx * b.vx + b.vy * b.vy > 2500) {
      for (let i = 0; i < b.puddles.length; i += 4) {
        const dx = (b.x - b.puddles[i]) / b.puddles[i + 2];
        const dy = (b.y - b.puddles[i + 1]) / b.puddles[i + 3];
        if (dx * dx + dy * dy < 1) this.emit(b.x, b.y, -b.vx / 400, -b.vy / 400);
      }
    }

    const s = this.spray;
    for (let i = 0; i < s.length; i += 7) {
      if (s[i + 6] <= 0) continue;
      s[i + 6] -= dt;
      s[i + 5] -= SPRAY_GRAVITY * dt;
      s[i] += s[i + 3] * dt;
      s[i + 1] += s[i + 4] * dt;
      s[i + 2] = Math.max(0, s[i + 2] + s[i + 5] * dt);
    }

    this.updateNet(dt, m, 0, -b.x);
    this.updateNet(dt, m, 1, b.x - PITCH_W);

    if (m.weather === 'rain' || m.weather === 'snow') {
      const rain = m.weather === 'rain';
      const d = this.drops;
      for (let i = 0; i < d.length; i += 2) {
        const k = 0.7 + ((i * 37) % 60) / 100;
        d[i] += (rain ? -90 : Math.sin(this.time * 1.7 + i) * 18) * k * dt;
        d[i + 1] += (rain ? 520 : 42) * k * dt;
        if (d[i + 1] > VIEW_H) d[i + 1] -= VIEW_H;
        if (d[i] < 0) d[i] += VIEW_W;
        else if (d[i] >= VIEW_W) d[i] -= VIEW_W;
      }
    }
  }

  /** Сетка колышется, когда мяч долетает до неё изнутри ворот. */
  private updateNet(dt: number, m: MatchState, side: number, depth: number): void {
    if (this.rippleTime[side] > 0) this.rippleTime[side] -= dt;
    const b = m.ball;
    const inside = depth > BALL_R && depth < GOAL_DEPTH + BALL_R &&
      Math.abs(b.y - PITCH_CY) < GOAL_HALF_W && b.z < GOAL_H;
    const touching = inside && depth > GOAL_DEPTH - BALL_R - 5;
    if (touching && this.inNet[side] === 0) {
      this.rippleTime[side] = RIPPLE_TIME;
      const zone = (((b.y - PITCH_CY) / GOAL_HALF_W + 1) / 2) * NET_ZONES;
      this.rippleZone[side] = Math.max(0, Math.min(NET_ZONES - 1, zone | 0));
    }
    // Флаг держится, пока мяч в воротах: иначе лежащий у сетки дёргал бы её без конца.
    this.inNet[side] = touching || (inside && this.inNet[side] === 1) ? 1 : 0;
  }

  private emit(x: number, y: number, dirX: number, dirY: number): void {
    const i = this.nextSpray * 7;
    this.nextSpray = (this.nextSpray + 1) % SPRAY;
    const s = this.spray;
    s[i] = x + (Math.random() - 0.5) * 8;
    s[i + 1] = y + (Math.random() - 0.5) * 8;
    s[i + 2] = 1;
    s[i + 3] = dirX * 40 + (Math.random() - 0.5) * 70;
    s[i + 4] = dirY * 40 + (Math.random() - 0.5) * 70;
    s[i + 5] = 35 + Math.random() * 60;
    s[i + 6] = SPRAY_LIFE * (0.5 + Math.random() * 0.5);
  }

  netFrameOf(side: number): number {
    const t = this.rippleTime[side];
    if (t <= 0) return 0;
    // Затухающие качания: прогиб → откат → покой.
    const step = ((RIPPLE_TIME - t) * 9) | 0;
    return step === 0 || step === 2 || step === 5 ? netFrame(this.rippleZone[side], 0)
      : step === 1 || step === 3 ? netFrame(this.rippleZone[side], 1) : 0;
  }

  get crowdFrame(): number {
    return this.cheer > 0
      ? 2 + (((this.time * 7) | 0) & 1)
      : ((this.time * 1.6) | 0) & 1;
  }

  drawPuddles(ctx: CanvasRenderingContext2D, camera: Camera, m: MatchState): void {
    const puddles = m.ball.puddles;
    if (m.weather !== 'rain' || puddles === null) return;
    const image = this.puddle[camera.mode];
    for (let i = 0; i < PUDDLE_COUNT * 4; i += 4) {
      const w = (puddles[i + 2] * image.width) / PUDDLE_ART_R;
      const h = (puddles[i + 3] * image.height) / PUDDLE_ART_R;
      const sx = camera.toScreenX(puddles[i], puddles[i + 1]) - ((w / 2) | 0);
      const sy = camera.toScreenY(puddles[i], puddles[i + 1], 0) - ((h / 2) | 0);
      if (sx < VIEW_W && sy < VIEW_H && sx + w > 0 && sy + h > 0) ctx.drawImage(image, sx, sy, w | 0, h | 0);
    }
  }

  drawSpray(ctx: CanvasRenderingContext2D, camera: Camera, m: MatchState): void {
    ctx.fillStyle = m.weather === 'snow' ? '#f4f8ff' : m.weather === 'rain' ? '#a8c8e8' : '#8fd060';
    const s = this.spray;
    for (let i = 0; i < s.length; i += 7) {
      if (s[i + 6] <= 0) continue;
      const size = s[i + 6] > 0.2 ? 3 : 2;
      ctx.fillRect(camera.toScreenX(s[i], s[i + 1]), camera.toScreenY(s[i], s[i + 1], s[i + 2]), size, size);
    }
  }

  /** Поверх поля и игроков, под HUD. */
  drawSky(ctx: CanvasRenderingContext2D, m: MatchState): void {
    if (this.cheer > 0) {
      ctx.fillStyle = '#ffffff';
      const i = (((this.time * 20) | 0) % FLASHES) * 2;
      ctx.fillRect(this.flashes[i], this.flashes[i + 1], 3, 3);
    }
    if (m.weather === 'rain') {
      ctx.fillStyle = 'rgba(20,30,60,0.18)';
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
      ctx.fillStyle = 'rgba(190,215,255,0.55)';
      const d = this.drops;
      for (let i = 0; i < d.length; i += 2) {
        ctx.fillRect(d[i] | 0, d[i + 1] | 0, 1, 5);
        ctx.fillRect((d[i] | 0) - 1, (d[i + 1] | 0) + 5, 1, 4);
      }
    } else if (m.weather === 'snow') {
      ctx.fillStyle = 'rgba(232,240,255,0.22)';
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
      ctx.fillStyle = '#ffffff';
      for (let i = 0; i < SNOW * 2; i += 2) {
        const size = i % 6 === 0 ? 3 : 2;
        ctx.fillRect(this.drops[i] | 0, this.drops[i + 1] | 0, size, size);
      }
    }
  }
}

/** Радиус в единицах поля, для которого нарисована картинка лужи. */
const PUDDLE_ART_R = 32;

/** Круг на плоскости поля радиусом `PUDDLE_ART_R`, спроецированный камерой. */
function buildPuddle(pool: BufferPool, mode: Camera['mode']): HTMLCanvasElement {
  const r = PUDDLE_ART_R;
  let w = 0;
  let h = 0;
  for (let a = 0; a < 64; a++) {
    const x = Math.cos((a / 64) * Math.PI * 2) * r;
    const y = Math.sin((a / 64) * Math.PI * 2) * r;
    w = Math.max(w, Math.abs(projectX(mode, x, y)));
    h = Math.max(h, Math.abs(projectY(mode, x, y, 0)));
  }
  const { canvas, ctx } = pool.create(Math.ceil(w) * 2, Math.ceil(h) * 2);
  const half = canvas.height / 2;
  for (let py = 0; py < canvas.height; py++) {
    const t = (py + 0.5 - half) / half;
    const span = Math.round((canvas.width / 2) * Math.sqrt(1 - t * t));
    ctx.fillStyle = 'rgba(70,110,170,0.4)';
    ctx.fillRect(canvas.width / 2 - span, py, span * 2, 1);
    // Блик: короткие штрихи в верхней половине и светлая кромка снизу.
    ctx.fillStyle = 'rgba(210,230,255,0.45)';
    if (t > -0.6 && t < -0.5) ctx.fillRect(canvas.width / 2 - (span >> 1), py, span >> 1, 1);
    if (t > 0.8) ctx.fillRect(canvas.width / 2 - span, py, span * 2, 1);
  }
  return canvas;
}
