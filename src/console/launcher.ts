import { createBuffer } from './buffer';
import type { GameCartridge, LauncherSlot } from './cartridge';
import { SCREEN_H, SCREEN_W } from './config';
import type { InputManager } from './input';
import { PixelFont } from './pixelFont';

/** Экран выбора картриджа. */

const CARD_W = 260;
const CARD_H = 176;
const CARD_GAP = 32;
const CARD_Y = 92;
const LABEL_H = 100;
/** Сколько секунд держится сообщение о пустом слоте. */
const NOTICE_TIME = 1.6;
/** Цвет наклейки по номеру слота. */
const LABEL_COLORS = ['#1f8a46', '#2f6fb0', '#a8452e', '#6a4aa0'];

export class Launcher {
  private cursor = 0;
  private lastDir = 0;
  private notice = 0;
  private time = 0;
  private readonly white = new PixelFont('#ffffff');
  private readonly yellow = new PixelFont('#ffe14a');
  private readonly grey = new PixelFont('#8890a8');
  private readonly backdrop: HTMLCanvasElement;
  private readonly left: number;

  constructor(private readonly slots: readonly LauncherSlot[], private readonly touch: boolean) {
    this.left = (SCREEN_W - slots.length * CARD_W - (slots.length - 1) * CARD_GAP) >> 1;
    this.backdrop = this.buildBackdrop();
  }

  /** Возвращает картридж, который выбрали на этом шаге, или `null`. */
  update(dt: number, input: InputManager): GameCartridge | null {
    this.time += dt;
    if (this.notice > 0) this.notice -= dt;
    // Слоты стоят в ряд, но вверх/вниз тоже листает.
    const axis = Math.abs(input.screenDirX) > 0.5 ? input.screenDirX : input.screenDirY;
    const dir = axis > 0.5 ? 1 : axis < -0.5 ? -1 : 0;
    if (dir !== 0 && dir !== this.lastDir) {
      this.cursor = (this.cursor + dir + this.slots.length) % this.slots.length;
      this.notice = 0;
    }
    this.lastDir = dir;
    if (input.B.justPressed) this.notice = 0;
    if (!input.C.justPressed && !input.start.justPressed) return null;
    const slot = this.slots[this.cursor];
    if ('comingSoon' in slot) {
      this.notice = NOTICE_TIME;
      return null;
    }
    return slot;
  }

  render(ctx: CanvasRenderingContext2D): void {
    ctx.drawImage(this.backdrop, 0, 0);
    const x = this.left + this.cursor * (CARD_W + CARD_GAP);
    // Мигающая рамка выбранного слота.
    ctx.fillStyle = this.time % 0.8 < 0.55 ? '#ffe14a' : '#b08c18';
    ctx.fillRect(x - 4, CARD_Y - 4, CARD_W + 8, 2);
    ctx.fillRect(x - 4, CARD_Y + CARD_H + 2, CARD_W + 8, 2);
    ctx.fillRect(x - 4, CARD_Y - 2, 2, CARD_H + 4);
    ctx.fillRect(x + CARD_W + 2, CARD_Y - 2, 2, CARD_H + 4);

    if (this.notice > 0) {
      this.yellow.drawCentered(ctx, 'NO CARTRIDGE IN THIS SLOT YET', SCREEN_W / 2, 292);
    }
    this.white.drawCentered(
      ctx, this.touch ? 'D-PAD: SELECT   C: START' : 'A / D: SELECT   L OR ENTER: START',
      SCREEN_W / 2, 322,
    );
  }

  /** Всё неподвижное рисуется один раз. */
  private buildBackdrop(): HTMLCanvasElement {
    const { canvas, ctx } = createBuffer(SCREEN_W, SCREEN_H);
    ctx.fillStyle = '#12152c';
    ctx.fillRect(0, 0, SCREEN_W, SCREEN_H);
    ctx.fillStyle = '#181c3a';
    for (let y = 0; y < SCREEN_H; y += 6) ctx.fillRect(0, y, SCREEN_W, 2);
    this.white.drawCentered(ctx, 'SELECT GAME', SCREEN_W / 2, 34, 4);

    for (let i = 0; i < this.slots.length; i++) {
      const slot = this.slots[i];
      const soon = 'comingSoon' in slot;
      const x = this.left + i * (CARD_W + CARD_GAP);
      // Корпус картриджа с рёбрами по краям и контактами внизу.
      ctx.fillStyle = soon ? '#23263a' : '#3a3f5c';
      ctx.fillRect(x, CARD_Y, CARD_W, CARD_H);
      ctx.fillStyle = soon ? '#1b1d2e' : '#2a2e46';
      for (let y = CARD_Y + 8; y < CARD_Y + CARD_H - 22; y += 6) {
        ctx.fillRect(x + 4, y, 8, 3);
        ctx.fillRect(x + CARD_W - 12, y, 8, 3);
      }
      ctx.fillStyle = soon ? '#33364c' : '#c8a848';
      for (let k = 0; k < 20; k++) ctx.fillRect(x + 50 + k * 8, CARD_Y + CARD_H - 8, 5, 8);
      // Наклейка.
      ctx.fillStyle = soon ? '#30344a' : LABEL_COLORS[i % LABEL_COLORS.length];
      ctx.fillRect(x + 16, CARD_Y + 10, CARD_W - 32, LABEL_H);
      ctx.fillStyle = 'rgba(255,255,255,0.14)';
      for (let k = 0; k < LABEL_H; k += 2) ctx.fillRect(x + 16 + k, CARD_Y + 10 + k, 26, 2);
      const center = x + CARD_W / 2;
      (soon ? this.grey : this.white).drawCentered(ctx, slot.title, center, CARD_Y + 52, 3);
      (soon ? this.grey : this.yellow).drawCentered(ctx, slot.subtitle, center, CARD_Y + 128);
    }
    return canvas;
  }
}
