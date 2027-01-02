import type { ConsoleAudio } from './audio';
import { AUDIO_HINTS, AUDIO_ROWS, AudioPanel } from './audioPanel';
import { createBuffer } from './buffer';
import type { GameCartridge, LauncherSlot } from './cartridge';
import { SCREEN_H, SCREEN_W } from './config';
import { paintBackdrop, paintCover } from './covers';
import type { InputManager } from './input';
import { SportFont } from './sportFont';
import { fillRounded, glossCapsule, roundedPath } from './uiArt';
import { type ButtonHint, MenuNav, UiKit } from './uiKit';
import { UI_BACK, UI_MOVE, UI_SELECT } from './uiSounds';

/** Экран выбора картриджа. */

const CARD_W = 250;
const CARD_H = 208;
const CARD_GAP = 30;
const CARD_Y = 66;
const COVER_H = 150;
const AUDIO_W = 240;
const AUDIO_H = 26;
const AUDIO_Y = 286;
const GLOW = 10;
/** Сколько секунд держится сообщение о пустом слоте. */
const NOTICE_TIME = 1.6;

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
  /** Яркая и приглушённая рамки выбранного картриджа: мигание без пересчёта свечения. */
  private readonly glow: readonly HTMLCanvasElement[];
  private readonly left: number;

  constructor(
    private readonly slots: readonly LauncherSlot[],
    private readonly touch: boolean,
    private readonly audio: ConsoleAudio,
  ) {
    this.left = (SCREEN_W - slots.length * CARD_W - (slots.length - 1) * CARD_GAP) >> 1;
    this.panel = new AudioPanel(this.ui, audio);
    this.backdrop = this.buildBackdrop();
    this.glow = [this.buildGlow('#ffe27a', 10), this.buildGlow('#c79a2c', 4)];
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
    if (!this.onAudio) {
      const x = this.left + this.cursor * (CARD_W + CARD_GAP);
      ctx.drawImage(this.glow[this.time % 0.8 < 0.5 ? 0 : 1], x - GLOW, CARD_Y - GLOW);
    }

    const ax = (SCREEN_W - AUDIO_W) >> 1;
    ui.drawCapsule(ctx, ax, AUDIO_Y, AUDIO_W, AUDIO_H, this.onAudio);
    (this.onAudio ? ui.lime : ui.item).draw(ctx, 'AUDIO SETTINGS', ax + 22, AUDIO_Y + 8);
    ui.drawBadge(ctx, ax + AUDIO_W - 54, AUDIO_Y + 3, !this.audio.muted);

    if (this.notice > 0) ui.gold.drawCentered(ctx, 'NO CARTRIDGE IN THIS SLOT YET', SCREEN_W / 2, 319);
    if (this.audioOpen) {
      ctx.fillStyle = 'rgba(3,6,14,0.72)';
      ctx.fillRect(0, 0, SCREEN_W, SCREEN_H);
      ui.drawPanel(ctx, 160, 66, 320, 216);
      ui.title.drawCentered(ctx, 'AUDIO', SCREEN_W / 2, 82);
      this.panel.render(ctx, 180, 116, 280, ITEM_STEP);
    }
    ui.drawButtonHints(ctx, this.audioOpen ? AUDIO_HINTS : HINTS, !this.touch);
  }

  /** Свечение вокруг карточки: рамка со скруглением и тенью-ореолом. */
  private buildGlow(color: string, blur: number): HTMLCanvasElement {
    const { canvas, ctx } = createBuffer(CARD_W + GLOW * 2, CARD_H + GLOW * 2);
    ctx.shadowColor = color;
    ctx.shadowBlur = blur;
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    roundedPath(ctx, GLOW - 2, GLOW - 2, CARD_W + 4, CARD_H + 4, 16);
    ctx.stroke();
    ctx.stroke();
    return canvas;
  }

  /** Всё неподвижное рисуется один раз. */
  private buildBackdrop(): HTMLCanvasElement {
    const { canvas, ctx } = createBuffer(SCREEN_W, SCREEN_H);
    const { ui } = this;
    paintBackdrop(ctx);
    // На тач-экране верх шапки закрыт кнопками CAM и START: заголовок уходит под них.
    ui.drawPanel(ctx, 70, 8, 500, 48);
    ui.title.drawCentered(ctx, '32-BIT SPORTS CONSOLE', SCREEN_W / 2, this.touch ? 30 : 23);

    const logo = new SportFont(28, '#fff3b0', '#e29a10', true);
    const ice = new SportFont(28, '#ffffff', '#8fc4e8', true);
    for (let i = 0; i < this.slots.length; i++) {
      const slot = this.slots[i];
      const soon = 'comingSoon' in slot;
      const x = this.left + i * (CARD_W + CARD_GAP);
      ui.drawPanel(ctx, x, CARD_Y, CARD_W, CARD_H);
      paintCover(ctx, slot.emblem ?? 'ball', x + 11, CARD_Y + 11, CARD_W - 22, COVER_H);
      const center = x + CARD_W / 2;
      // Длинное название не помещается в картридж: переносим после первого слова.
      const font = soon ? ice : logo;
      const space = slot.title.indexOf(' ');
      if (space > 0 && font.width(slot.title) > CARD_W - 16) {
        font.drawCentered(ctx, slot.title.slice(0, space), center, CARD_Y + 18);
        font.drawCentered(ctx, slot.title.slice(space + 1), center, CARD_Y + 45);
      } else {
        font.drawCentered(ctx, slot.title, center, CARD_Y + 20);
      }
      (soon ? ui.dim : ui.gold).drawCentered(ctx, slot.subtitle, center, CARD_Y + 170);
      if (soon) {
        glossCapsule(ctx, center - 60, CARD_Y + 46, 120, 20, '#ffd0c0', '#e4565a', '#7c161c');
        ui.small.drawCentered(ctx, 'COMING SOON', center, CARD_Y + 52);
      }
      // Контакты картриджа.
      for (let k = 0; k < 16; k++) {
        fillRounded(ctx, x + 50 + k * 9.5, CARD_Y + CARD_H - 20, 6, 11, 2, soon ? '#47565e' : '#e0b43c');
      }
    }
    return canvas;
  }
}

/** Шаг строк в окне звука. */
const ITEM_STEP = (150 / AUDIO_ROWS) | 0;
