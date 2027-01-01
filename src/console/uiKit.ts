/**
 * UI-кит консоли: скруглённые 32-битные окна, капсулы, шкалы, бейджи и подсказки кнопок. Общий для
 * лаунчера и картриджей. Всё объёмное рисуется один раз в буферы; в `render()` только `drawImage`
 * по целым координатам и вывод атласных шрифтов.
 */
import { createBuffer } from './buffer';
import { SCREEN_H, SCREEN_W } from './config';
import type { InputManager } from './input';
import { SportFont } from './sportFont';
import { fillRounded, glossCapsule, metalFrame, paintBall, vertical } from './uiArt';

/** Высота строки меню с капсулой. */
export const ITEM_H = 22;
const HINTS_H = 24;
const SHADOW = 10;
const METER_SEGMENT = 10;

/** Кнопка Sega; `D` — крестовина, `S` — Start. */
export type HintButton = 'A' | 'B' | 'C' | 'D' | 'S' | 'X' | 'Y' | 'Z';
export interface ButtonHint {
  readonly button: HintButton;
  /** Клавиша, показывается вне тач-режима. */
  readonly key: string;
  readonly label: string;
}

const BUTTON_STYLE: Readonly<Record<HintButton, readonly [number, string, string, string]>> = {
  // ширина, верх, низ, буква
  A: [18, '#ffe873', '#c98f00', 'A'],
  B: [18, '#ff7a6e', '#a3121b', 'B'],
  C: [18, '#6fb2ff', '#12459e', 'C'],
  D: [26, '#4a64a8', '#101d48', ''],
  S: [26, '#aab6c4', '#46545f', 'S'],
  X: [18, '#c9d6e0', '#5a6b78', 'X'],
  Y: [18, '#c9d6e0', '#5a6b78', 'Y'],
  Z: [18, '#c9d6e0', '#5a6b78', 'Z'],
};

// Кэши общие на страницу; ключи — числа и буквы, чтобы кадр не создавал строк.
const PANELS = new Map<number, HTMLCanvasElement>();
const CAPSULES = new Map<number, HTMLCanvasElement>();
const BUTTONS = new Map<HintButton, HTMLCanvasElement>();
let hintBar: HTMLCanvasElement | null = null;

const PANEL_METAL = 0;
const PANEL_INSET = 1;
const CAP_SELECT = 0;
const CAP_IDLE = 1;
const CAP_ON = 2;
const CAP_OFF = 3;

function panelImage(style: number, w: number, h: number): HTMLCanvasElement {
  const key = (style << 20) | (w << 9) | h;
  let image = PANELS.get(key);
  if (image) return image;
  const buffer = createBuffer(w + SHADOW * 2, h + SHADOW * 2);
  const { ctx } = buffer;
  if (style === PANEL_METAL) {
    metalFrame(ctx, SHADOW, SHADOW, w, h, 14, vertical(ctx, SHADOW, h, '#223c39', '#172c2b', '#0f1f20'));
  } else {
    fillRounded(ctx, SHADOW, SHADOW, w, h, 8, '#52707c');
    fillRounded(ctx, SHADOW + 1, SHADOW + 2, w - 2, h - 2, 7, '#060d0f');
    fillRounded(ctx, SHADOW + 2, SHADOW + 3, w - 4, h - 4, 6, vertical(ctx, SHADOW, h, '#102325', '#1a3230'));
  }
  image = buffer.canvas;
  PANELS.set(key, image);
  return image;
}

function capsuleImage(style: number, w: number, h: number): HTMLCanvasElement {
  const key = (style << 20) | (w << 9) | h;
  let image = CAPSULES.get(key);
  if (image) return image;
  const buffer = createBuffer(w, h);
  const { ctx } = buffer;
  if (style === CAP_SELECT) glossCapsule(ctx, 0, 0, w, h, '#e4cd6a', 'rgba(170,150,40,0.92)', 'rgba(74,78,18,0.92)');
  else if (style === CAP_IDLE) glossCapsule(ctx, 0, 0, w, h, '#6a8899', '#2c4650', '#122229');
  else if (style === CAP_ON) glossCapsule(ctx, 0, 0, w, h, '#0a1a10', '#3fd06a', '#11652f');
  else glossCapsule(ctx, 0, 0, w, h, '#1c0a0b', '#e4565a', '#7c161c');
  image = buffer.canvas;
  CAPSULES.set(key, image);
  return image;
}

function buttonImage(button: HintButton): HTMLCanvasElement {
  let image = BUTTONS.get(button);
  if (image) return image;
  const [w, top, bottom, letter] = BUTTON_STYLE[button];
  const buffer = createBuffer(w, 18);
  const { ctx } = buffer;
  glossCapsule(ctx, 0, 0, w, 18, '#05090c', top, bottom);
  if (letter) {
    const font = new SportFont(11, '#ffffff');
    font.drawCentered(ctx, letter, w / 2, 5);
  } else {
    ctx.fillStyle = '#ffffff';
    fillRounded(ctx, w / 2 - 2, 3, 4, 12, 1.5, '#ffffff');
    fillRounded(ctx, w / 2 - 6, 7, 12, 4, 1.5, '#ffffff');
  }
  image = buffer.canvas;
  BUTTONS.set(button, image);
  return image;
}

function hintBarImage(): HTMLCanvasElement {
  if (hintBar) return hintBar;
  const buffer = createBuffer(SCREEN_W, HINTS_H);
  const { ctx } = buffer;
  fillRounded(ctx, -2, 0, SCREEN_W + 4, HINTS_H + 12, 12, '#6a8899');
  fillRounded(ctx, -1, 2, SCREEN_W + 2, HINTS_H + 12, 11, vertical(ctx, 0, HINTS_H, '#22343c', '#05090c'));
  hintBar = buffer.canvas;
  return hintBar;
}

/** Пререндеренная картинка мяча; вызывать при инициализации. */
export function ballImage(size: number): HTMLCanvasElement {
  const { canvas, ctx } = createBuffer(size, size);
  paintBall(ctx, 0, 0, size);
  return canvas;
}

function starImage(top: string, bottom: string): HTMLCanvasElement {
  const { canvas, ctx } = createBuffer(13, 13);
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 === 0 ? 6 : 2.8;
    ctx.lineTo(6.5 + Math.cos(a) * r, 7 + Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.lineJoin = 'round';
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#08100f';
  ctx.stroke();
  ctx.fillStyle = vertical(ctx, 0, 13, top, bottom);
  ctx.fill();
  return canvas;
}

function arrowImage(dir: 1 | -1): HTMLCanvasElement {
  const { canvas, ctx } = createBuffer(11, 13);
  ctx.translate(5.5, 6.5);
  ctx.scale(dir, 1);
  ctx.beginPath();
  ctx.moveTo(-3.5, -5);
  ctx.lineTo(4.5, 0);
  ctx.lineTo(-3.5, 5);
  ctx.closePath();
  ctx.lineJoin = 'round';
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = '#08100f';
  ctx.stroke();
  ctx.fillStyle = vertical(ctx, -5, 10, '#fff2a8', '#e0a418');
  ctx.fill();
  return canvas;
}

function segmentImage(top: string, bottom: string): HTMLCanvasElement {
  const { canvas, ctx } = createBuffer(METER_SEGMENT - 2, 12);
  fillRounded(ctx, 0, 0, METER_SEGMENT - 2, 12, 3, vertical(ctx, 0, 12, top, bottom));
  return canvas;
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
  readonly item = new SportFont(13, '#ffffff', '#cfdbe0');
  /** Активный пункт. */
  readonly lime = new SportFont(13, '#a4ff70', '#5cee1e');
  readonly gold = new SportFont(13, '#ffe58a', '#eaae24');
  readonly small = new SportFont(11, '#ffffff', '#d3dde2');
  readonly dim = new SportFont(11, '#b0c4cc', '#8aa2ac');
  /** Мелкие активные и акцентные подписи. */
  readonly smallLime = new SportFont(11, '#a4ff70', '#5cee1e');
  readonly smallGold = new SportFont(11, '#ffe58a', '#eaae24');
  /** Заголовки экранов: крупный наклонный с серебристым градиентом. */
  readonly title = new SportFont(26, '#ffffff', '#9fb2c2', true);
  readonly score = new SportFont(34, '#fff0a8', '#e8a81c', true);

  private readonly cursorBall = ballImage(15);
  private readonly starOn = starImage('#fff09a', '#d99a14');
  private readonly starOff = starImage('#0a1416', '#2a4044');
  private readonly left = arrowImage(-1);
  private readonly right = arrowImage(1);
  private readonly segmentOff = segmentImage('#0a1416', '#1b2d30');
  private readonly segmentOn = segmentImage('#fff09a', '#d99a14');
  private readonly segmentHot = segmentImage('#ffb070', '#d2501a');

  /** Окно с объёмной металлической рамкой и тенью. */
  drawPanel(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
    ctx.drawImage(panelImage(PANEL_METAL, w, h), x - SHADOW, y - SHADOW);
  }

  /** Вложенный утопленный блок. */
  drawInset(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
    ctx.drawImage(panelImage(PANEL_INSET, w, h), x - SHADOW, y - SHADOW);
  }

  /** Кнопка-капсула: выбранная — золотая. */
  drawCapsule(
    ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, selected: boolean,
  ): void {
    ctx.drawImage(capsuleImage(selected ? CAP_SELECT : CAP_IDLE, w, h), x, y);
  }

  /** Строка меню: у активной — золотистая капсула, мяч-курсор и лаймовый текст. */
  drawMenuItem(
    ctx: CanvasRenderingContext2D, x: number, y: number, w: number, label: string, selected: boolean,
  ): void {
    if (selected) {
      this.drawCapsule(ctx, x, y, w, ITEM_H, true);
      ctx.drawImage(this.cursorBall, x + 4, y + 3);
    }
    (selected ? this.lime : this.item).draw(ctx, label, x + 25, y + 6);
  }

  /** `◄ VALUE ►` по центру `cx`; `half` — расстояние от центра до стрелок. */
  drawSelector(
    ctx: CanvasRenderingContext2D, cx: number, y: number, half: number, value: string, selected: boolean,
    font: SportFont = selected ? this.lime : this.gold,
  ): void {
    ctx.drawImage(this.left, cx - half, y + 4);
    ctx.drawImage(this.right, cx + half - 11, y + 4);
    font.drawCentered(ctx, value, cx, y + 6);
  }

  /** Цветная капсула `ON` / `OFF`. */
  drawBadge(ctx: CanvasRenderingContext2D, x: number, y: number, on: boolean): void {
    ctx.drawImage(capsuleImage(on ? CAP_ON : CAP_OFF, 40, 17), x, y + 2);
    this.small.drawCentered(ctx, on ? 'ON' : 'OFF', x + 20, y + 6);
  }

  /** Сегментированная консольная шкала. */
  drawMeterBar(ctx: CanvasRenderingContext2D, x: number, y: number, value: number, max: number): void {
    for (let i = 0; i < max; i++) {
      const segment = i >= value ? this.segmentOff : i >= max - 2 ? this.segmentHot : this.segmentOn;
      ctx.drawImage(segment, x + i * METER_SEGMENT, y + 5);
    }
  }

  /** Пять звёзд престижа, из них `count` золотых. */
  drawStars(ctx: CanvasRenderingContext2D, x: number, y: number, count: number): void {
    for (let i = 0; i < 5; i++) ctx.drawImage(i < count ? this.starOn : this.starOff, x + i * 14, y);
  }

  /** Нижняя полоса: объёмные круглые кнопки Sega с подписями. */
  drawButtonHints(ctx: CanvasRenderingContext2D, hints: readonly ButtonHint[], showKeys: boolean): void {
    const y = SCREEN_H - HINTS_H;
    ctx.drawImage(hintBarImage(), 0, y);
    let width = -20;
    for (let i = 0; i < hints.length; i++) width += this.hintWidth(hints[i], showKeys) + 20;
    let x = (SCREEN_W - width) >> 1;
    for (let i = 0; i < hints.length; i++) {
      const hint = hints[i];
      ctx.drawImage(buttonImage(hint.button), x, y + 4);
      let tx = x + BUTTON_STYLE[hint.button][0] + 5;
      if (showKeys) tx = this.dim.draw(ctx, hint.key, tx, y + 9) + 5;
      this.small.draw(ctx, hint.label, tx, y + 9);
      x += this.hintWidth(hint, showKeys) + 20;
    }
  }

  private hintWidth(hint: ButtonHint, showKeys: boolean): number {
    return BUTTON_STYLE[hint.button][0] + 5 + this.small.width(hint.label) + (showKeys ? this.dim.width(hint.key) + 5 : 0);
  }
}


