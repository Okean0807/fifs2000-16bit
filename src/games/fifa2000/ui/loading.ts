/** Экран загрузки матча в общем оформлении: пара команд и прыгающий мяч. */
import { type UiKit, ballImage } from '../../../console/uiKit';
import { VIEW_H, VIEW_W } from '../core/constants';
import type { MenuFrame } from './frame';

const CENTER = (VIEW_W >> 1) + 22;

export class LoadingScreen {
  private readonly ball = ballImage(30);
  private time = 0;
  private home = '';
  private away = '';
  failed = false;

  constructor(private readonly ui: UiKit, private readonly frame: MenuFrame) {}

  /** Пустые названия — загрузка самого картриджа. */
  open(home: string, away: string): void {
    this.home = home;
    this.away = away;
    this.time = 0;
    this.failed = false;
  }

  update(dt: number): void {
    this.time += dt;
  }

  render(ctx: CanvasRenderingContext2D): void {
    const { ui } = this;
    ctx.fillStyle = '#0a1416';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    this.frame.draw(ctx, this.failed ? 'LOAD ERROR' : 'LOADING');
    ui.drawInset(ctx, 120, 96, VIEW_W - 196, 188);
    if (this.home !== '') {
      ui.item.drawCentered(ctx, this.home, CENTER, 112);
      ui.smallGold.drawCentered(ctx, 'VS', CENTER, 132);
      ui.item.drawCentered(ctx, this.away, CENTER, 150);
    }
    if (this.failed) {
      ui.gold.drawCentered(ctx, 'B: GO BACK', CENTER, 226);
      return;
    }
    const bounce = Math.abs(Math.sin(this.time * 5)) * 44;
    ctx.drawImage(this.ball, CENTER - 15, (226 - bounce) | 0);
    ui.small.drawCentered(ctx, 'PREPARING THE PITCH', CENTER, 264);
  }
}
