import { createBuffer } from './buffer';

/**
 * Растровый шрифт 5×7 для ASCII 32..90. `ctx.fillText` не подходит: сглаживает глифы.
 * Каждый символ — 5 столбцов, младший бит — верхняя строка.
 */
const GLYPHS =
  '0000000000' + '00005F0000' + '0007000700' + '147F147F14' + '242A7F2A12' + '2313086462' +
  '3649562050' + '0008070300' + '001C224100' + '0041221C00' + '2A1C7F1C2A' + '08083E0808' +
  '0080703000' + '0808080808' + '0000606000' + '2010080402' + '3E5149453E' + '00427F4000' +
  '7249494946' + '2141494D33' + '1814127F10' + '2745454539' + '3C4A494931' + '4121110907' +
  '3649494936' + '464949291E' + '0000140000' + '0040340000' + '0008142241' + '1414141414' +
  '0041221408' + '0201590906' + '3E415D594E' + '7C1211127C' + '7F49494936' + '3E41414122' +
  '7F4141413E' + '7F49494941' + '7F09090901' + '3E41415173' + '7F0808087F' + '00417F4100' +
  '2040413F01' + '7F08142241' + '7F40404040' + '7F021C027F' + '7F0408107F' + '3E4141413E' +
  '7F09090906' + '3E4151215E' + '7F09192946' + '2649494932' + '03017F0103' + '3F4040403F' +
  '1F2040201F' + '3F4038403F' + '6314081463' + '0304780403' + '6159494D43';

const FIRST = 32;
const COUNT = GLYPHS.length / 10;
/** Ячейка с запасом на тень в 1 пиксель. */
const CELL_W = 6;
const CELL_H = 9;
export const CHAR_ADVANCE = 6;
const ZERO = 48;

/** Атлас на пару цветов строится один раз за жизнь страницы и общий для всех владельцев. */
const ATLASES = new Map<string, HTMLCanvasElement>();

export class PixelFont {
  private readonly atlas: HTMLCanvasElement;

  constructor(color: string, shadow = '#10121a') {
    const key = color + shadow;
    const cached = ATLASES.get(key);
    if (cached) {
      this.atlas = cached;
      return;
    }
    const { canvas, ctx } = createBuffer(COUNT * CELL_W, CELL_H);
    for (let g = 0; g < COUNT; g++) {
      for (let pass = 0; pass < 2; pass++) {
        ctx.fillStyle = pass === 0 ? shadow : color;
        const offset = pass === 0 ? 1 : 0;
        for (let col = 0; col < 5; col++) {
          const bits = parseInt(GLYPHS.slice(g * 10 + col * 2, g * 10 + col * 2 + 2), 16);
          for (let row = 0; row < 8; row++) {
            if (bits & (1 << row)) ctx.fillRect(g * CELL_W + col + offset, row + offset, 1, 1);
          }
        }
      }
    }
    ATLASES.set(key, canvas);
    this.atlas = canvas;
  }

  draw(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, scale = 1): void {
    for (let i = 0; i < text.length; i++) {
      this.glyph(ctx, text.charCodeAt(i), x + i * CHAR_ADVANCE * scale, y, scale);
    }
  }

  drawCentered(ctx: CanvasRenderingContext2D, text: string, cx: number, y: number, scale = 1): void {
    this.draw(ctx, text, (cx - (text.length * CHAR_ADVANCE * scale) / 2) | 0, y, scale);
  }

  /** Неотрицательное целое без создания строк. Возвращает x после последней цифры. */
  drawInt(
    ctx: CanvasRenderingContext2D, value: number, x: number, y: number, minDigits = 1, scale = 1,
  ): number {
    let digits = 1;
    let divisor = 1;
    while (value >= divisor * 10 || digits < minDigits) {
      divisor *= 10;
      digits++;
    }
    for (let i = 0; i < digits; i++) {
      this.glyph(ctx, ZERO + (((value / divisor) | 0) % 10), x, y, scale);
      x += CHAR_ADVANCE * scale;
      divisor /= 10;
    }
    return x;
  }

  private glyph(ctx: CanvasRenderingContext2D, code: number, x: number, y: number, scale: number): void {
    const g = code - FIRST;
    if (g <= 0 || g >= COUNT) return;
    ctx.drawImage(
      this.atlas, g * CELL_W, 0, CELL_W, CELL_H, x, y, CELL_W * scale, CELL_H * scale,
    );
  }
}
