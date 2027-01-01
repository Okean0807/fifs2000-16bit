/**
 * Жирный спортивный шрифт: глифы один раз рисуются системным гротеском в атлас с обводкой, тенью и
 * градиентом, дальше в кадре только `drawImage`. Для меню; HUD матча пишет `PixelFont`.
 */
import { createBuffer } from './buffer';

const FAMILY = "Arial, 'Helvetica Neue', 'Liberation Sans', sans-serif";
const FIRST = 32;
const COUNT = 95;
const COLUMNS = 16;
/** Поле ячейки под обводку, тень и наклон. */
const PAD = 5;
const ZERO = 48;

interface Atlas {
  readonly canvas: HTMLCanvasElement;
  readonly advance: Uint8Array;
  readonly cellW: number;
  readonly cellH: number;
}

/** Атласы общие на страницу. Ключ-строка создаётся только в конструкторе шрифта. */
const ATLASES = new Map<string, Atlas>();

function build(size: number, top: string, bottom: string, italic: boolean): Atlas {
  const cellW = Math.ceil(size * 1.1) + PAD * 2;
  const cellH = Math.ceil(size * 1.3) + PAD * 2;
  const { canvas, ctx } = createBuffer(cellW * COLUMNS, cellH * Math.ceil(COUNT / COLUMNS));
  const advance = new Uint8Array(COUNT);
  const cap = Math.round(size * 0.72);
  ctx.font = `${italic ? 'italic ' : ''}bold ${size}px ${FAMILY}`;
  ctx.textBaseline = 'alphabetic';
  ctx.lineJoin = 'round';
  const big = size >= 20;
  for (let i = 0; i < COUNT; i++) {
    const char = String.fromCharCode(FIRST + i);
    const x = (i % COLUMNS) * cellW + PAD;
    const y = Math.floor(i / COLUMNS) * cellH + PAD;
    const base = y + cap;
    advance[i] = Math.min(255, Math.round(ctx.measureText(char).width) + 1);
    // Плотная тень, тёмная обводка, затем буква.
    ctx.fillStyle = 'rgba(0,0,0,0.85)';
    ctx.fillText(char, x + (big ? 3 : 1), base + (big ? 3 : 2));
    ctx.strokeStyle = '#08100f';
    ctx.lineWidth = big ? 4 : 2.5;
    ctx.strokeText(char, x, base);
    const gradient = ctx.createLinearGradient(0, y, 0, base);
    gradient.addColorStop(0, top);
    gradient.addColorStop(1, bottom);
    ctx.fillStyle = gradient;
    ctx.fillText(char, x, base);
  }
  return { canvas, advance, cellW, cellH };
}

export class SportFont {
  /** Высота прописных, px. */
  readonly cap: number;
  private readonly atlas: Atlas;

  constructor(size: number, top: string, bottom = top, italic = false) {
    const key = `${size}${top}${bottom}${italic ? 'i' : ''}`;
    let atlas = ATLASES.get(key);
    if (!atlas) {
      atlas = build(size, top, bottom, italic);
      ATLASES.set(key, atlas);
    }
    this.atlas = atlas;
    this.cap = Math.round(size * 0.72);
  }

  width(text: string): number {
    let w = 0;
    for (let i = 0; i < text.length; i++) w += this.atlas.advance[this.index(text.charCodeAt(i))];
    return w;
  }

  /** `x`, `y` — левый верх прописной буквы. Возвращает x за текстом. */
  draw(ctx: CanvasRenderingContext2D, text: string, x: number, y: number): number {
    for (let i = 0; i < text.length; i++) x = this.glyph(ctx, text.charCodeAt(i), x, y);
    return x;
  }

  drawCentered(ctx: CanvasRenderingContext2D, text: string, cx: number, y: number): void {
    this.draw(ctx, text, (cx - this.width(text) / 2) | 0, y);
  }

  drawRight(ctx: CanvasRenderingContext2D, text: string, right: number, y: number): void {
    this.draw(ctx, text, right - this.width(text), y);
  }

  /** Неотрицательное целое без создания строк. Возвращает x за числом. */
  drawInt(ctx: CanvasRenderingContext2D, value: number, x: number, y: number, minDigits = 1): number {
    let divisor = 1;
    let digits = 1;
    while (value >= divisor * 10 || digits < minDigits) {
      divisor *= 10;
      digits++;
    }
    for (; digits > 0; digits--) {
      x = this.glyph(ctx, ZERO + (((value / divisor) | 0) % 10), x, y);
      divisor /= 10;
    }
    return x;
  }

  intWidth(value: number): number {
    let w = this.atlas.advance[ZERO - FIRST];
    for (let v = value; v >= 10; v = (v / 10) | 0) w += this.atlas.advance[ZERO - FIRST];
    return w;
  }

  private index(code: number): number {
    const i = code - FIRST;
    return i >= 0 && i < COUNT ? i : 0;
  }

  private glyph(ctx: CanvasRenderingContext2D, code: number, x: number, y: number): number {
    const i = this.index(code);
    const { canvas, advance, cellW, cellH } = this.atlas;
    if (i > 0) {
      ctx.drawImage(
        canvas, (i % COLUMNS) * cellW, ((i / COLUMNS) | 0) * cellH, cellW, cellH, x - PAD, y - PAD, cellW, cellH,
      );
    }
    return x + advance[i];
  }
}
