import type { Camera } from '../render/camera';
import type { MatchState } from '../sim/matchState';
import { VIEW_H, VIEW_W } from '../core/constants';
import { PixelFont } from '../render/pixelFont';

const PANEL = 'rgba(16,20,44,0.85)';
const ACCENT = '#e8b820';
const STAMINA_W = 70;
/** Сколько секунд после старта показывать подсказку по кнопкам. */
const HINT_TIME = 15;
const HINT_BALL = 'BALL: J LOB  K PASS  L SHOOT  U SKILL  I THROUGH  O SPRINT';
const HINT_DEFENCE = 'DEFENCE: J SLIDE  K SWITCH  L TACKLE  U PRESS  I KEEPER';

export class Hud {
  private readonly white = new PixelFont('#ffffff');
  private readonly yellow = new PixelFont('#ffe14a');

  /** @param showKeyHint показывать клавиатурную подсказку (на тач-экране не нужна). */
  constructor(private readonly showKeyHint: boolean) {}

  render(
    ctx: CanvasRenderingContext2D, m: MatchState, camera: Camera, fps: number, paused: boolean,
  ): void {
    this.scoreboard(ctx, m);
    this.status(ctx, camera, fps);
    this.stamina(ctx, m);

    if (paused) {
      ctx.fillStyle = 'rgba(8,10,24,0.6)';
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
      const team = m.teams[m.humanTeam === 1 ? 1 : 0];
      this.white.drawCentered(ctx, 'PAUSE', VIEW_W / 2, 100, 3);
      this.white.drawCentered(ctx, team.data.shortName, VIEW_W / 2, 140);
      this.yellow.drawCentered(ctx, '<         >', VIEW_W / 2, 154);
      this.yellow.drawCentered(ctx, team.formation, VIEW_W / 2, 154);
    } else if (m.phase === 'goal') {
      this.yellow.drawCentered(ctx, 'GOAL!', VIEW_W / 2, 74, 4);
      if (m.lastScorer >= 0) {
        this.white.drawCentered(ctx, m.players[m.lastScorer].data.shortName, VIEW_W / 2, 112);
        if (m.ownGoal) this.white.drawCentered(ctx, 'OWN GOAL', VIEW_W / 2, 124);
      }
    } else if (m.phase === 'out') {
      this.white.drawCentered(ctx, 'OUT', VIEW_W / 2, 92, 2);
    }

    if (this.showKeyHint && (paused || m.clock < HINT_TIME)) {
      this.white.drawCentered(ctx, HINT_BALL, VIEW_W / 2, 247);
      this.white.drawCentered(ctx, HINT_DEFENCE, VIEW_W / 2, 258);
    }
  }

  private scoreboard(ctx: CanvasRenderingContext2D, m: MatchState): void {
    ctx.fillStyle = PANEL;
    ctx.fillRect(8, 8, 124, 13);
    ctx.fillStyle = ACCENT;
    ctx.fillRect(8, 21, 124, 1);
    this.white.draw(ctx, m.teams[0].data.shortName, 12, 11);
    let x = this.yellow.drawInt(ctx, m.homeScore, 36, 11);
    this.yellow.draw(ctx, '-', x, 11);
    x = this.yellow.drawInt(ctx, m.awayScore, x + 6, 11);
    this.white.draw(ctx, m.teams[1].data.shortName, x + 6, 11);

    const seconds = m.clock | 0;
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

  private stamina(ctx: CanvasRenderingContext2D, m: MatchState): void {
    if (m.controlled < 0) return;
    const p = m.players[m.controlled];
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
