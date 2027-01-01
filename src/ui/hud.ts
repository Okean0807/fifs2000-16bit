import type { Camera } from '../render/camera';
import type { PracticeSim } from '../sim/practice';
import { VIEW_H, VIEW_W } from '../core/constants';
import { PixelFont } from '../render/pixelFont';

const PANEL = 'rgba(16,20,44,0.85)';
const ACCENT = '#e8b820';
const STAMINA_W = 70;
/** Сколько секунд после старта показывать подсказку по кнопкам. */
const HINT_TIME = 15;

export class Hud {
  private readonly white = new PixelFont('#ffffff');
  private readonly yellow = new PixelFont('#ffe14a');

  /** @param showKeyHint показывать клавиатурную подсказку (на тач-экране не нужна). */
  constructor(private readonly showKeyHint: boolean) {}

  render(
    ctx: CanvasRenderingContext2D, sim: PracticeSim, camera: Camera, fps: number, paused: boolean,
  ): void {
    this.scoreboard(ctx, sim);
    this.status(ctx, camera, fps);
    this.stamina(ctx, sim);

    if (paused) {
      ctx.fillStyle = 'rgba(8,10,24,0.6)';
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
      this.white.drawCentered(ctx, 'PAUSE', VIEW_W / 2, 120, 3);
    } else if (sim.phase === 'goal') {
      this.yellow.drawCentered(ctx, 'GOAL!', VIEW_W / 2, 84, 4);
    } else if (sim.phase === 'out') {
      this.white.drawCentered(ctx, 'OUT', VIEW_W / 2, 92, 2);
    }

    if (this.showKeyHint && (paused || sim.clock < HINT_TIME)) {
      this.white.drawCentered(ctx, 'J LOB  K PASS  L SHOOT  U SKILL  I THROUGH  O SPRINT  V CAM', VIEW_W / 2, 258);
    }
  }

  private scoreboard(ctx: CanvasRenderingContext2D, sim: PracticeSim): void {
    ctx.fillStyle = PANEL;
    ctx.fillRect(8, 8, 124, 13);
    ctx.fillStyle = ACCENT;
    ctx.fillRect(8, 21, 124, 1);
    this.white.draw(ctx, 'HOM', 12, 11);
    let x = this.yellow.drawInt(ctx, sim.homeScore, 36, 11);
    this.yellow.draw(ctx, '-', x, 11);
    x = this.yellow.drawInt(ctx, sim.awayScore, x + 6, 11);
    this.white.draw(ctx, 'AWY', x + 6, 11);

    const seconds = sim.clock | 0;
    x = this.white.drawInt(ctx, (seconds / 60) | 0, 98, 11, 2);
    this.white.draw(ctx, ':', x, 11);
    this.white.drawInt(ctx, seconds % 60, x + 6, 11, 2);
  }

  private status(ctx: CanvasRenderingContext2D, camera: Camera, fps: number): void {
    ctx.fillStyle = PANEL;
    ctx.fillRect(VIEW_W - 92, 8, 84, 24);
    this.yellow.draw(ctx, camera.mode === 'iso' ? 'ISO FIFA 98' : 'SIDE TV', VIEW_W - 88, 11);
    this.white.draw(ctx, 'FPS', VIEW_W - 88, 21);
    this.white.drawInt(ctx, fps, VIEW_W - 64, 21);
  }

  private stamina(ctx: CanvasRenderingContext2D, sim: PracticeSim): void {
    const p = sim.player;
    const y = 26; // сверху: низ экрана занят тач-крестовиной
    ctx.fillStyle = PANEL;
    ctx.fillRect(8, y, 112, 20);
    this.yellow.drawInt(ctx, p.data.shirtNumber, 12, y + 2);
    this.white.draw(ctx, p.data.shortName, 30, y + 2);
    ctx.fillStyle = '#0a0c18';
    ctx.fillRect(12, y + 12, STAMINA_W + 2, 5);
    ctx.fillStyle = p.stamina > 0.5 ? '#58d858' : p.stamina > 0.2 ? '#ffd23c' : '#f04030';
    ctx.fillRect(13, y + 13, (p.stamina * STAMINA_W) | 0, 3);
  }
}
