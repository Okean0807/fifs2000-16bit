import type { ConsoleAudio } from './audio';
import { AUDIO_HINTS, AudioPanel } from './audioPanel';
import { createBuffer } from './buffer';
import type { GameCartridge, LauncherSlot } from './cartridge';
import { SCREEN_H, SCREEN_W } from './config';
import type { InputManager } from './input';
import { type ButtonHint, ITEM_H, MenuNav, UI_COLORS, UiKit, ballIcon, puckIcon } from './uiKit';
import { UI_BACK, UI_MOVE, UI_SELECT } from './uiSounds';

/** Экран выбора картриджа. */

const CARD_W = 250;
const CARD_H = 196;
const CARD_GAP = 30;
const CARD_Y = 66;
const LABEL_H = 132;
const EMBLEM = 64;
const AUDIO_W = 220;
const AUDIO_Y = 290;
/** Сколько секунд держится сообщение о пустом слоте. */
const NOTICE_TIME = 1.6;
/** Цвет наклейки по номеру слота. */
const LABEL_COLORS = ['#1f8a46', '#2f6fb0', '#a8452e', '#6a4aa0'];

const HINTS: readonly ButtonHint[] = [
  { button: 'D', key: 'WASD', label: 'SELECT' },
  { button: 'C', key: 'L', label: 'START' },
];

export class Launcher {
  private cursor = 0;
  /** Курсор на кнопке звука под картриджами. */
  private onAudio = false;
  private audioOpen = false;
  private notice = 0;
  private time = 0;
  private readonly ui = new UiKit();
  private readonly nav = new MenuNav();
  private readonly panel: AudioPanel;
  private readonly backdrop: HTMLCanvasElement;
  private readonly left: number;

  constructor(
    private readonly slots: readonly LauncherSlot[],
    private readonly touch: boolean,
    private readonly audio: ConsoleAudio,
  ) {
    this.left = (SCREEN_W - slots.length * CARD_W - (slots.length - 1) * CARD_GAP) >> 1;
    this.panel = new AudioPanel(this.ui, audio);
    this.backdrop = this.buildBackdrop();
  }

  /** Возвращает картридж, который выбрали на этом шаге, или `null`. */
  update(dt: number, input: InputManager): GameCartridge | null {
    this.time += dt;
    if (this.notice > 0) this.notice -= dt;
    if (this.audioOpen) {
      if (this.panel.update(input) || input.start.justPressed) this.audioOpen = false;
      // Крестовина, зажатая при закрытии окна, не считается новым нажатием.
      this.nav.update(input);
      return null;
    }
    const { nav } = this;
    nav.update(input);
    if (nav.stepY !== 0 && this.onAudio !== nav.stepY > 0) {
      this.onAudio = nav.stepY > 0;
      this.notice = 0;
      this.audio.ui(UI_MOVE);
    }
    if (!this.onAudio && nav.stepX !== 0) {
      this.cursor = (this.cursor + nav.stepX + this.slots.length) % this.slots.length;
      this.notice = 0;
      this.audio.ui(UI_MOVE);
    }
    if (!(input.A.justPressed || input.C.justPressed || input.start.justPressed)) return null;
    if (this.onAudio) {
      this.audioOpen = true;
      this.panel.open(input);
      this.audio.ui(UI_SELECT);
      return null;
    }
    const slot = this.slots[this.cursor];
    if ('comingSoon' in slot) {
      this.notice = NOTICE_TIME;
      this.audio.ui(UI_BACK);
      return null;
    }
    this.audio.ui(UI_SELECT);
    return slot;
  }

  render(ctx: CanvasRenderingContext2D): void {
    const { ui } = this;
    ctx.drawImage(this.backdrop, 0, 0);
    if (!this.onAudio) this.frame(ctx, this.left + this.cursor * (CARD_W + CARD_GAP));

    const ax = (SCREEN_W - AUDIO_W) >> 1;
    ui.drawPanel(ctx, ax - 6, AUDIO_Y - 6, AUDIO_W + 12, ITEM_H + 10);
    ui.drawMenuItem(ctx, ax, AUDIO_Y, AUDIO_W, 'AUDIO SETTINGS', this.onAudio);
    ui.drawBadge(ctx, ax + AUDIO_W - 36, AUDIO_Y, !this.audio.muted);
    if (this.onAudio) ui.drawCursor(ctx, ax - 16, AUDIO_Y);

    if (this.notice > 0) ui.gold.drawCentered(ctx, 'NO CARTRIDGE IN THIS SLOT YET', SCREEN_W / 2, 269);
    if (this.audioOpen) {
      ctx.fillStyle = 'rgba(5,7,15,0.7)';
      ctx.fillRect(0, 0, SCREEN_W, SCREEN_H);
      this.panel.render(ctx, 90);
    }
    ui.drawButtonHints(ctx, this.audioOpen ? AUDIO_HINTS : HINTS, !this.touch);
  }

  /** Мигающая золотая рамка выбранного картриджа. */
  private frame(ctx: CanvasRenderingContext2D, x: number): void {
    ctx.fillStyle = this.time % 0.8 < 0.55 ? UI_COLORS.gold : UI_COLORS.goldDark;
    ctx.fillRect(x - 5, CARD_Y - 5, CARD_W + 10, 3);
    ctx.fillRect(x - 5, CARD_Y + CARD_H + 2, CARD_W + 10, 3);
    ctx.fillRect(x - 5, CARD_Y - 2, 3, CARD_H + 4);
    ctx.fillRect(x + CARD_W + 2, CARD_Y - 2, 3, CARD_H + 4);
  }

  /** Всё неподвижное рисуется один раз. */
  private buildBackdrop(): HTMLCanvasElement {
    const { canvas, ctx } = createBuffer(SCREEN_W, SCREEN_H);
    const { ui } = this;
    ctx.fillStyle = UI_COLORS.navyDark;
    ctx.fillRect(0, 0, SCREEN_W, SCREEN_H);
    // Косые полосы заставки.
    ctx.fillStyle = '#102a60';
    for (let y = 0; y < SCREEN_H; y += 2) {
      for (let x = (y % 48) - 48; x < SCREEN_W; x += 48) ctx.fillRect(x, y, 20, 2);
    }
    ui.drawPanel(ctx, 55, 8, 530, 46);
    // На тач-экране верх шапки закрыт кнопками CAM и START: заголовок уходит под них.
    ui.gold.drawCentered(ctx, '16-BIT SPORTS CONSOLE', SCREEN_W / 2, this.touch ? 37 : 17, 2);
    if (!this.touch) ui.text.drawCentered(ctx, 'SELECT YOUR CARTRIDGE', SCREEN_W / 2, 39);

    for (let i = 0; i < this.slots.length; i++) {
      const slot = this.slots[i];
      const soon = 'comingSoon' in slot;
      const x = this.left + i * (CARD_W + CARD_GAP);
      ui.drawPanel(ctx, x, CARD_Y, CARD_W, CARD_H);
      // Наклейка с эмблемой.
      ctx.fillStyle = UI_COLORS.black;
      ctx.fillRect(x + 13, CARD_Y + 11, CARD_W - 26, LABEL_H + 2);
      ctx.fillStyle = soon ? '#33405e' : LABEL_COLORS[i % LABEL_COLORS.length];
      ctx.fillRect(x + 14, CARD_Y + 12, CARD_W - 28, LABEL_H);
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      for (let k = 0; k < LABEL_H; k += 2) ctx.fillRect(x + 20 + k, CARD_Y + 12 + k, 30, 2);
      const center = x + CARD_W / 2;
      if (slot.emblem) {
        const image = slot.emblem === 'ball' ? ballIcon(EMBLEM) : puckIcon(EMBLEM);
        ctx.drawImage(image, center - EMBLEM / 2, CARD_Y + 22);
      }
      (soon ? ui.dim : ui.text).drawCentered(ctx, slot.title, center, CARD_Y + 102, 3);
      (soon ? ui.dim : ui.gold).drawCentered(ctx, slot.subtitle, center, CARD_Y + 154);
      // Контакты картриджа.
      ctx.fillStyle = soon ? UI_COLORS.steelDark : UI_COLORS.gold;
      for (let k = 0; k < 20; k++) ctx.fillRect(x + 46 + k * 8, CARD_Y + CARD_H - 20, 5, 12);
    }
    return canvas;
  }
}
