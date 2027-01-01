/**
 * UI-кит консоли в духе 16-битных спортивных игр: bevel-панели, строки меню, шкалы, бейджи и
 * подсказки кнопок. Общий для лаунчера и картриджей. Все координаты целые, в `render()` ничего
 * не создаётся: иконки пререндерены один раз на страницу.
 */
import { createBuffer } from './buffer';
import { SCREEN_H, SCREEN_W } from './config';
import type { InputManager } from './input';
import { PixelFont } from './pixelFont';

export const UI_COLORS = {
  navyDark: '#0d2352',
  navy: '#16367a',
  navyLight: '#2450a8',
  gold: '#f2c94c',
  goldDark: '#a67c16',
  steelLight: '#dbe2f0',
  steel: '#8c9ab8',
  steelDark: '#47536e',
  black: '#05070f',
  white: '#ffffff',
  on: '#1f9d4d',
  off: '#a8343a',
} as const;

/** Высота строки меню. */
export const ITEM_H = 20;
/** Высота плашки заголовка панели вместе с рамкой. */
export const TITLE_H = 24;
const HINTS_H = 20;
const METER_SEGMENT = 9;
const BUTTON_D = 13;

/** Кнопка Sega; `D` — крестовина, `S` — Start. */
export type HintButton = 'A' | 'B' | 'C' | 'D' | 'S';
export interface ButtonHint {
  readonly button: HintButton;
  /** Клавиша, показывается вне тач-режима. */
  readonly key: string;
  readonly label: string;
}

const BUTTON_COLORS: Readonly<Record<HintButton, string>> = {
  A: '#c23b44', B: '#d99a1e', C: '#2e8b57', D: UI_COLORS.steelDark, S: UI_COLORS.steelDark,
};

/**
 * Иконки общие на страницу, как атласы шрифта. Иконки берутся из `render()`, поэтому ключи кэшей —
 * числа и буквы кнопок: составной строковый ключ создавался бы каждый кадр.
 */
const BALLS = new Map<number, HTMLCanvasElement>();
const PUCKS = new Map<number, HTMLCanvasElement>();
const BUTTONS = new Map<HintButton, HTMLCanvasElement>();

function cached<K>(
  cache: Map<K, HTMLCanvasElement>, key: K, size: number, paint: (ctx: CanvasRenderingContext2D, size: number) => void,
): HTMLCanvasElement {
  let canvas = cache.get(key);
  if (!canvas) {
    const buffer = createBuffer(size, size);
    paint(buffer.ctx, size);
    canvas = buffer.canvas;
    cache.set(key, canvas);
  }
  return canvas;
}

/** Круг по пикселям, без сглаживания. */
function disc(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string): void {
  ctx.fillStyle = color;
  for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
    const dy = y + 0.5 - cy;
    if (dy * dy > r * r) continue;
    const half = Math.sqrt(r * r - dy * dy);
    const from = Math.round(cx - half);
    ctx.fillRect(from, y, Math.round(cx + half) - from, 1);
  }
}

/** Пиксельный мяч диаметром `size`: объём, центральный пятиугольник и пять по краю. */
export function ballIcon(size: number): HTMLCanvasElement {
  return BALLS.get(size) ?? cached(BALLS, size, size, paintBall);
}

function paintBall(ctx: CanvasRenderingContext2D, size: number): void {
  const r = size / 2;
  disc(ctx, r, r, r, UI_COLORS.black);
  disc(ctx, r, r, r - 1, UI_COLORS.steel);
  disc(ctx, r - size * 0.05, r - size * 0.05, r - 1 - size * 0.08, UI_COLORS.white);
  disc(ctx, r, r, size * 0.15, UI_COLORS.black);
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI / 2 + (i * Math.PI * 2) / 5;
    disc(ctx, r + Math.cos(a) * r * 0.7, r + Math.sin(a) * r * 0.7, size * 0.09, UI_COLORS.black);
  }
}

/** Эмблема хоккея: две скрещённые клюшки и шайба. */
export function puckIcon(size: number): HTMLCanvasElement {
  return PUCKS.get(size) ?? cached(PUCKS, size, size, paintPuck);
}

function paintPuck(ctx: CanvasRenderingContext2D, size: number): void {
  const t = Math.max(3, size >> 4);
  const foot = (size * 0.74) | 0;
  for (let i = 0; i < foot; i++) {
    const x = (size * 0.16 + (i * size * 0.6) / foot) | 0;
    ctx.fillStyle = UI_COLORS.steelLight;
    ctx.fillRect(x, i, t, 1);
    ctx.fillRect(size - x - t, i, t, 1);
  }
  ctx.fillStyle = UI_COLORS.steelLight;
  const blade = (size * 0.26) | 0;
  ctx.fillRect((size * 0.76) | 0, foot - t, blade - 2, t + 1);
  ctx.fillRect(size - ((size * 0.76) | 0) - blade + 2, foot - t, blade - 2, t + 1);
  const w = (size * 0.42) | 0;
  const x = (size - w) >> 1;
  const y = size - ((size * 0.2) | 0);
  ctx.fillStyle = UI_COLORS.black;
  ctx.fillRect(x, y, w, (size * 0.18) | 0);
  ctx.fillStyle = UI_COLORS.steel;
  ctx.fillRect(x + 2, y + 1, w - 4, 2);
}

function buttonIcon(button: HintButton): HTMLCanvasElement {
  return BUTTONS.get(button) ?? cached(BUTTONS, button, BUTTON_D, (ctx) => {
    const r = BUTTON_D / 2;
    disc(ctx, r, r, r, UI_COLORS.black);
    disc(ctx, r, r, r - 1, BUTTON_COLORS[button]);
    ctx.fillStyle = UI_COLORS.white;
    if (button === 'D') {
      ctx.fillRect(5, 2, 3, 9);
      ctx.fillRect(2, 5, 9, 3);
    } else {
      new PixelFont(UI_COLORS.white, UI_COLORS.black).draw(ctx, button, 4, 3);
    }
  });
}

/** Фронты крестовины: одно нажатие — один шаг меню. */
export class MenuNav {
  stepX = 0;
  stepY = 0;
  private lastX = 0;
  private lastY = 0;

  update(input: InputManager): void {
    const x = input.screenDirX > 0.5 ? 1 : input.screenDirX < -0.5 ? -1 : 0;
    const y = input.screenDirY > 0.5 ? 1 : input.screenDirY < -0.5 ? -1 : 0;
    this.stepX = x !== this.lastX ? x : 0;
    this.stepY = y !== this.lastY ? y : 0;
    this.lastX = x;
    this.lastY = y;
  }
}

export class UiKit {
  readonly text = new PixelFont(UI_COLORS.white, UI_COLORS.black);
  readonly gold = new PixelFont(UI_COLORS.gold, UI_COLORS.black);
  readonly dim = new PixelFont(UI_COLORS.steel, UI_COLORS.black);
  /** Тёмный текст на золотой подсветке. */
  readonly ink = new PixelFont(UI_COLORS.navyDark, UI_COLORS.gold);

  /** Рамка: чёрный контур, стальной bevel 2px, заливка; с `title` — плашка заголовка сверху. */
  drawPanel(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, title = ''): void {
    ctx.fillStyle = UI_COLORS.black;
    ctx.fillRect(x, y, w, h);
    this.bevel(ctx, x + 1, y + 1, w - 2, h - 2, UI_COLORS.steelLight, UI_COLORS.steelDark);
    this.bevel(ctx, x + 3, y + 3, w - 6, h - 6, UI_COLORS.black, UI_COLORS.steel);
    ctx.fillStyle = UI_COLORS.navy;
    ctx.fillRect(x + 5, y + 5, w - 10, h - 10);
    if (title === '') return;
    ctx.fillStyle = UI_COLORS.navyDark;
    ctx.fillRect(x + 5, y + 5, w - 10, TITLE_H - 8);
    ctx.fillStyle = UI_COLORS.gold;
    ctx.fillRect(x + 5, y + TITLE_H - 3, w - 10, 1);
    ctx.fillStyle = UI_COLORS.goldDark;
    ctx.fillRect(x + 5, y + TITLE_H - 2, w - 10, 1);
    this.gold.drawCentered(ctx, title, x + (w >> 1), y + 9);
  }

  /** Фон строки меню. Возвращает шрифт, которым писать в этой строке. */
  drawMenuItem(
    ctx: CanvasRenderingContext2D, x: number, y: number, w: number, label: string, selected: boolean,
  ): PixelFont {
    if (selected) {
      ctx.fillStyle = UI_COLORS.gold;
      ctx.fillRect(x, y, w, ITEM_H - 3);
      ctx.fillStyle = UI_COLORS.white;
      ctx.fillRect(x, y, w, 1);
      ctx.fillStyle = UI_COLORS.goldDark;
      ctx.fillRect(x, y + ITEM_H - 4, w, 1);
    }
    const font = selected ? this.ink : this.text;
    font.draw(ctx, label, x + 10, y + 5);
    return font;
  }

  /** Курсор-стрелка слева от активной строки. */
  drawCursor(ctx: CanvasRenderingContext2D, x: number, y: number): void {
    this.triangle(ctx, x, y + 4, 1, UI_COLORS.gold);
  }

  /** `◄ VALUE ►` по центру `cx`; `half` — расстояние от центра до стрелок. */
  drawSelector(
    ctx: CanvasRenderingContext2D, cx: number, y: number, half: number, value: string, selected: boolean,
  ): void {
    const color = selected ? UI_COLORS.navyDark : UI_COLORS.steel;
    this.triangle(ctx, cx - half, y + 4, -1, color);
    this.triangle(ctx, cx + half - 5, y + 4, 1, color);
    (selected ? this.ink : this.gold).drawCentered(ctx, value, cx, y + 5);
  }

  /** Цветной бейдж `ON` / `OFF`. */
  drawBadge(ctx: CanvasRenderingContext2D, x: number, y: number, on: boolean): void {
    ctx.fillStyle = UI_COLORS.black;
    ctx.fillRect(x, y + 2, 30, 13);
    ctx.fillStyle = on ? UI_COLORS.on : UI_COLORS.off;
    ctx.fillRect(x + 1, y + 3, 28, 11);
    this.text.drawCentered(ctx, on ? 'ON' : 'OFF', x + 15, y + 5);
  }

  /** Сегментированная консольная шкала. */
  drawMeterBar(ctx: CanvasRenderingContext2D, x: number, y: number, value: number, max: number): void {
    ctx.fillStyle = UI_COLORS.black;
    ctx.fillRect(x - 2, y + 2, max * METER_SEGMENT + 3, 13);
    for (let i = 0; i < max; i++) {
      const lit = i < value;
      ctx.fillStyle = !lit ? UI_COLORS.navyDark : i >= max - 2 ? '#f08a3c' : UI_COLORS.gold;
      ctx.fillRect(x + i * METER_SEGMENT, y + 4, METER_SEGMENT - 2, 9);
      if (lit) {
        ctx.fillStyle = UI_COLORS.white;
        ctx.fillRect(x + i * METER_SEGMENT, y + 4, METER_SEGMENT - 2, 1);
      }
    }
  }

  /** Нижняя полоса: круглые кнопки Sega с подписями. */
  drawButtonHints(ctx: CanvasRenderingContext2D, hints: readonly ButtonHint[], showKeys: boolean): void {
    const y = SCREEN_H - HINTS_H;
    ctx.fillStyle = UI_COLORS.black;
    ctx.fillRect(0, y, SCREEN_W, HINTS_H);
    ctx.fillStyle = UI_COLORS.steel;
    ctx.fillRect(0, y, SCREEN_W, 1);
    ctx.fillStyle = UI_COLORS.navyDark;
    ctx.fillRect(0, y + 1, SCREEN_W, HINTS_H - 1);
    let width = -18;
    for (let i = 0; i < hints.length; i++) width += this.hintWidth(hints[i], showKeys) + 18;
    let x = (SCREEN_W - width) >> 1;
    for (let i = 0; i < hints.length; i++) {
      const hint = hints[i];
      ctx.drawImage(buttonIcon(hint.button), x, y + 4);
      let tx = x + BUTTON_D + 4;
      if (showKeys) {
        this.dim.draw(ctx, hint.key, tx, y + 7);
        tx += hint.key.length * 6 + 4;
      }
      this.text.draw(ctx, hint.label, tx, y + 7);
      x += this.hintWidth(hint, showKeys) + 18;
    }
  }

  private hintWidth(hint: ButtonHint, showKeys: boolean): number {
    return BUTTON_D + 4 + hint.label.length * 6 + (showKeys ? hint.key.length * 6 + 4 : 0);
  }

  private bevel(
    ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, light: string, dark: string,
  ): void {
    ctx.fillStyle = light;
    ctx.fillRect(x, y, w, 2);
    ctx.fillRect(x, y, 2, h);
    ctx.fillStyle = dark;
    ctx.fillRect(x + 1, y + h - 2, w - 1, 2);
    ctx.fillRect(x + w - 2, y + 1, 2, h - 1);
  }

  /** Треугольник 5×9 остриём по `dir`. */
  private triangle(ctx: CanvasRenderingContext2D, x: number, y: number, dir: 1 | -1, color: string): void {
    ctx.fillStyle = color;
    for (let i = 0; i < 5; i++) ctx.fillRect(dir > 0 ? x + i : x + 4 - i, y + i, 1, 9 - i * 2);
  }
}
