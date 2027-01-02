/** Титульный экран: пререндеренный стадион с логотипом и мигающая капсула. */
import type { BufferPool } from '../../../console/buffer';
import type { InputManager } from '../../../console/input';
import { SportFont } from '../../../console/sportFont';
import { fillRounded, paintBall, vertical } from '../../../console/uiArt';
import type { ButtonHint, UiKit } from '../../../console/uiKit';
import { VIEW_H, VIEW_W } from '../core/constants';

const HINTS: readonly ButtonHint[] = [
  { button: 'S', key: 'ENTER', label: 'START' },
  { button: 'C', key: 'L', label: 'START' },
  { button: 'B', key: 'K', label: 'CONSOLE' },
];

export type TitleAction = 'none' | 'start' | 'exit';

export class TitleScreen {
  private time = 0;
  private readonly background: HTMLCanvasElement;

  constructor(private readonly ui: UiKit, pool: BufferPool, private readonly showKeys: boolean) {
    this.background = paint(pool);
  }

  update(dt: number, input: InputManager): TitleAction {
    this.time += dt;
    if (input.start.justPressed || input.C.justPressed || input.A.justPressed) return 'start';
    return input.B.justPressed ? 'exit' : 'none';
  }

  render(ctx: CanvasRenderingContext2D): void {
    const { ui } = this;
    ctx.drawImage(this.background, 0, 0);
    if ((this.time * 1.8) % 1 < 0.65) {
      ui.drawCapsule(ctx, 220, 264, 200, 30, true);
      ui.lime.drawCentered(ctx, 'PRESS START / C', VIEW_W / 2, 274);
    }
    ui.drawButtonHints(ctx, HINTS, this.showKeys);
  }
}

function paint(pool: BufferPool): HTMLCanvasElement {
  const { canvas, ctx } = pool.create(VIEW_W, VIEW_H);
  ctx.fillStyle = vertical(ctx, 0, 220, '#050a18', '#142646', '#24406a');
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  // Прожекторы по краям и трибуны из «зерна».
  for (const x of [70, VIEW_W - 70]) {
    const glow = ctx.createRadialGradient(x, 34, 2, x, 34, 130);
    glow.addColorStop(0, 'rgba(255,250,220,0.85)');
    glow.addColorStop(0.18, 'rgba(255,240,190,0.25)');
    glow.addColorStop(1, 'rgba(255,240,190,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(x - 130, 0, 260, 170);
  }
  ctx.fillStyle = '#0b1224';
  ctx.fillRect(0, 150, VIEW_W, 74);
  const crowd = ['#c8403a', '#e8e4d8', '#3a66c8', '#d8b040', '#4a9058', '#2a3250'];
  // Зрители: постоянное зерно, чтобы картинка не менялась между запусками.
  let seed = 2000;
  const random = (limit: number): number => {
    seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
    return (seed >> 16) % limit;
  };
  for (let i = 0; i < 2600; i++) {
    ctx.fillStyle = crowd[random(crowd.length)];
    ctx.fillRect(random(VIEW_W), 154 + random(64), 2, 2);
  }
  ctx.fillStyle = vertical(ctx, 150, 74, 'rgba(5,8,20,0.75)', 'rgba(5,8,20,0.15)');
  ctx.fillRect(0, 150, VIEW_W, 74);
  // Поле в перспективе.
  ctx.fillStyle = vertical(ctx, 220, VIEW_H - 220, '#1f6e34', '#39a24c');
  ctx.fillRect(0, 220, VIEW_W, VIEW_H - 220);
  ctx.fillStyle = 'rgba(0,0,0,0.12)';
  for (let i = -8; i < 8; i += 2) {
    ctx.beginPath();
    ctx.moveTo(320 + i * 50, 220);
    ctx.lineTo(320 + (i + 1) * 50, 220);
    ctx.lineTo(320 + (i + 1) * 130, VIEW_H);
    ctx.lineTo(320 + i * 130, VIEW_H);
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.65)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(320, 306, 150, 40, 0, 0, Math.PI * 2);
  ctx.moveTo(0, 306);
  ctx.lineTo(VIEW_W, 306);
  ctx.stroke();

  // Фирменная зелёно-бордовая лента под логотипом.
  const ribbon = ctx.createLinearGradient(0, 0, VIEW_W, 0);
  ribbon.addColorStop(0, '#14532c');
  ribbon.addColorStop(0.5, '#1f4a2a');
  ribbon.addColorStop(1, '#7a1118');
  ctx.beginPath();
  ctx.moveTo(0, 70);
  ctx.bezierCurveTo(180, 40, 420, 96, VIEW_W, 56);
  ctx.lineTo(VIEW_W, 178);
  ctx.bezierCurveTo(430, 214, 200, 150, 0, 188);
  ctx.closePath();
  ctx.fillStyle = ribbon;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.stroke();

  const name = new SportFont(48, '#ffffff', '#9fb6cc', true);
  name.drawCentered(ctx, 'WORLD', VIEW_W / 2 + 30, 70);
  name.drawCentered(ctx, 'FOOTBALL 2000', VIEW_W / 2 + 30, 110);
  paintBall(ctx, 62, 82, 74);
  fillRounded(ctx, 228, 150, 216, 28, 14, 'rgba(3,8,14,0.8)');
  new SportFont(17, '#ffe58a', '#eaae24', true).drawCentered(ctx, 'SEASON 1999/2000', 336, 158);
  return canvas;
}
