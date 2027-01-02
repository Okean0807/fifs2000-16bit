/**
 * Фирменное оформление экранов футбольного картриджа: волнистая шапка, белая лента с надписью слева и
 * центральное окно с разметкой поля. Всё пререндерено в холсты картриджа.
 */
import type { BufferPool } from '../../../console/buffer';
import { SportFont } from '../../../console/sportFont';
import { fillRounded, metalFrame, paintBall, paintCup, vertical } from '../../../console/uiArt';
import type { UiKit } from '../../../console/uiKit';
import { VIEW_H, VIEW_W } from '../core/constants';
import { FORMATIONS } from '../sim/formations';
import type { Formation, KitColors } from '../types/contracts';

/** Центральное окно. */
export const WIN_X = 54;
export const WIN_Y = 56;
export const WIN_W = 576;
export const WIN_H = 276;

const NUMBER_DOT = 15;

export class MenuFrame {
  readonly numbers = new SportFont(9, '#ffffff');
  private readonly chrome: HTMLCanvasElement;
  private readonly cup: HTMLCanvasElement;
  private readonly pitches = new Map<number, HTMLCanvasElement>();
  private readonly dots = new Map<KitColors, HTMLCanvasElement>();
  private readonly chips = new Map<KitColors, HTMLCanvasElement[]>();

  constructor(private readonly ui: UiKit, private readonly pool: BufferPool) {
    this.chrome = this.buildChrome();
    const cup = pool.create(48, 48);
    paintCup(cup.ctx, 0, 0, 48);
    this.cup = cup.canvas;
  }

  /** Затемнение матча, оформление и заголовок экрана в шапке. */
  draw(ctx: CanvasRenderingContext2D, title: string): void {
    ctx.fillStyle = 'rgba(4,10,14,0.9)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    ctx.drawImage(this.chrome, 0, 0);
    this.ui.title.drawRight(ctx, title, 622, 14);
  }

  /** Скруглённый значок цветов клуба: малый 14×24 или крупный 20×42. */
  drawChip(ctx: CanvasRenderingContext2D, kit: KitColors, x: number, y: number, large = false): void {
    let pair = this.chips.get(kit);
    if (!pair) {
      pair = [this.chip(kit, 14, 24), this.chip(kit, 20, 42)];
      this.chips.set(kit, pair);
    }
    ctx.drawImage(pair[large ? 1 : 0], x, y);
  }

  drawCup(ctx: CanvasRenderingContext2D, x: number, y: number): void {
    ctx.drawImage(this.cup, x, y);
  }

  /**
   * Мини-поле с текущей расстановкой, атака вправо. С `numbers` — крупные точки с номерами.
   */
  drawPitch(
    ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number,
    formation: Formation, kit: KitColors, keeperKit: KitColors, squadNumbers: readonly number[] | null,
    highlight = -1, empty = 0,
  ): void {
    ctx.drawImage(this.pitch(w, h), x, y);
    const slots = FORMATIONS[formation];
    for (let i = 0; i < slots.length; i++) {
      // Бит `empty` — место удалённого.
      if ((empty & (1 << i)) !== 0) continue;
      const dx = (x + 14 + slots[i].u * (w - 36)) | 0;
      const dy = (y + 11 + slots[i].v * (h - 22)) | 0;
      if (i === highlight) {
        ctx.fillStyle = '#ffe14a';
        ctx.fillRect(dx - 10, dy - 10, 20, 20);
      }
      const dot = this.dot(i === 0 ? keeperKit : kit);
      ctx.drawImage(dot, dx - (NUMBER_DOT >> 1), dy - (NUMBER_DOT >> 1));
      if (squadNumbers) {
        const n = squadNumbers[i];
        this.numbers.drawInt(ctx, n, dx - (this.numbers.intWidth(n) >> 1) + 1, dy - 3);
      }
    }
  }

  private chip(kit: KitColors, w: number, h: number): HTMLCanvasElement {
    const { canvas, ctx } = this.pool.create(w, h);
    fillRounded(ctx, 0, 0, w, h, 6, '#05090c');
    fillRounded(ctx, 2, 2, w - 4, h - 4, 4, kit.shirt);
    ctx.save();
    ctx.clip();
    ctx.fillStyle = kit.pattern === 'plain' ? kit.shorts : kit.shirtAlt;
    ctx.fillRect(w >> 1, 0, w >> 1, h);
    ctx.fillStyle = vertical(ctx, 0, h, 'rgba(255,255,255,0.25)', 'rgba(0,0,0,0.2)');
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
    return canvas;
  }

  private dot(kit: KitColors): HTMLCanvasElement {
    let image = this.dots.get(kit);
    if (image) return image;
    const buffer = this.pool.create(NUMBER_DOT, NUMBER_DOT);
    const { ctx } = buffer;
    const r = NUMBER_DOT / 2;
    fillRounded(ctx, 0, 0, NUMBER_DOT, NUMBER_DOT, r, '#05090c');
    fillRounded(ctx, 1, 1, NUMBER_DOT - 2, NUMBER_DOT - 2, r, kit.shirt);
    ctx.save();
    ctx.clip();
    ctx.fillStyle = kit.pattern === 'plain' ? kit.shorts : kit.shirtAlt;
    ctx.fillRect(0, NUMBER_DOT - 5, NUMBER_DOT, 5);
    ctx.restore();
    image = buffer.canvas;
    this.dots.set(kit, image);
    return image;
  }

  private pitch(w: number, h: number): HTMLCanvasElement {
    const key = (w << 10) | h;
    let image = this.pitches.get(key);
    if (image) return image;
    const buffer = this.pool.create(w, h);
    const { ctx } = buffer;
    fillRounded(ctx, 0, 0, w, h, 10, '#6a8899');
    fillRounded(ctx, 2, 2, w - 4, h - 4, 8, '#1f7a3a');
    ctx.save();
    ctx.clip();
    ctx.fillStyle = '#278f47';
    for (let i = 0; i < 10; i += 2) ctx.fillRect(2 + (i * (w - 4)) / 10, 2, (w - 4) / 10, h - 4);
    ctx.fillStyle = vertical(ctx, 0, h, 'rgba(255,255,255,0.12)', 'rgba(0,0,0,0.22)');
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.lineWidth = 1;
    lines(ctx, 6.5, 6.5, w - 13, h - 13);
    image = buffer.canvas;
    this.pitches.set(key, image);
    return image;
  }

  private buildChrome(): HTMLCanvasElement {
    const { canvas, ctx } = this.pool.create(VIEW_W, VIEW_H);
    // Центральное окно с водяным знаком разметки.
    metalFrame(ctx, WIN_X, WIN_Y, WIN_W, WIN_H, 14, vertical(ctx, WIN_Y, WIN_H, '#1c3330', '#122322'));
    ctx.strokeStyle = 'rgba(190,230,210,0.07)';
    ctx.lineWidth = 3;
    lines(ctx, WIN_X + 22, WIN_Y + 22, WIN_W - 44, WIN_H - 44);

    // Белая лента слева с плавным переходом в шапку.
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.5)';
    ctx.shadowBlur = 6;
    ctx.shadowOffsetX = 2;
    ctx.fillStyle = vertical(ctx, 0, VIEW_H, '#ffffff', '#e4e9ec', '#b9c4cb');
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(96, 0);
    ctx.bezierCurveTo(54, 6, 42, 30, 42, 74);
    ctx.lineTo(42, VIEW_H);
    ctx.lineTo(0, VIEW_H);
    ctx.fill();
    ctx.restore();

    // Шапка: зелёный переходит в бордовый, нижний край волной.
    const ribbon = ctx.createLinearGradient(40, 0, VIEW_W, 0);
    ribbon.addColorStop(0, '#1d4d2b');
    ribbon.addColorStop(0.45, '#274228');
    ribbon.addColorStop(0.75, '#7a1118');
    ribbon.addColorStop(1, '#560a10');
    const wave = (): void => {
      ctx.beginPath();
      ctx.moveTo(52, 0);
      ctx.lineTo(VIEW_W, 0);
      ctx.lineTo(VIEW_W, 46);
      ctx.bezierCurveTo(520, 60, 420, 36, 300, 44);
      ctx.bezierCurveTo(180, 52, 110, 50, 46, 44);
      ctx.bezierCurveTo(42, 22, 44, 8, 52, 0);
      ctx.closePath();
    };
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = 7;
    ctx.shadowOffsetY = 3;
    wave();
    ctx.fillStyle = ribbon;
    ctx.fill();
    ctx.restore();
    ctx.save();
    wave();
    ctx.clip();
    ctx.strokeStyle = 'rgba(0,0,0,0.22)';
    for (let i = 0; i < 16; i++) {
      ctx.lineWidth = 3 + (i % 3) * 4;
      ctx.beginPath();
      ctx.arc(90 + i * 38, 90 - (i % 2) * 130, 66 + (i % 4) * 8, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = vertical(ctx, 0, 26, 'rgba(255,255,255,0.2)', 'rgba(255,255,255,0)');
    ctx.fillRect(0, 0, VIEW_W, 26);
    ctx.restore();

    // Надпись по ленте снизу вверх.
    const logo = this.pool.create(260, 34);
    const text = new SportFont(25, '#3a62d8', '#d02430', true);
    text.drawCentered(logo.ctx, 'WORLD FOOTBALL', 130, 8);
    ctx.save();
    ctx.translate(4, 323);
    ctx.rotate(-Math.PI / 2);
    ctx.drawImage(logo.canvas, 0, 0);
    ctx.restore();
    paintBall(ctx, 8, 8, 40);
    return canvas;
  }
}

/** Разметка поля целиком в прямоугольнике. */
function lines(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  ctx.strokeRect(x, y, w, h);
  ctx.beginPath();
  ctx.moveTo(x + Math.round(w / 2), y);
  ctx.lineTo(x + Math.round(w / 2), y + h);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x + Math.round(w / 2), y + h / 2, h * 0.17, 0, Math.PI * 2);
  ctx.stroke();
  const bw = Math.round(w * 0.15);
  const by = Math.round(h * 0.22);
  ctx.strokeRect(x, y + by, bw, h - by * 2);
  ctx.strokeRect(x + w - bw, y + by, bw, h - by * 2);
}
