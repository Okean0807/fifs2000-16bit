import { type ConsoleAudio, VOLUME_STEPS, type VolumeChannel } from './audio';
import { createBuffer } from './buffer';
import type { GameCartridge, LauncherSlot } from './cartridge';
import { SCREEN_H, SCREEN_W } from './config';
import type { InputManager } from './input';
import { PixelFont } from './pixelFont';
import { UI_BACK, UI_MOVE, UI_SELECT } from './uiSounds';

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
/** Панель звука под картриджами. */
const SOUND_LABELS = ['MASTER', 'CROWD', 'SFX', 'SOUND'];
const MUTE_ROW = 3;
const SOUND_TOP = 280;
const SOUND_STEP = 13;
const SOUND_X = 236;
const BAR_X = 320;

export class Launcher {
  private cursor = 0;
  private lastX = 0;
  private lastY = 0;
  private row = -1;
  private notice = 0;
  private time = 0;
  private readonly white = new PixelFont('#ffffff');
  private readonly yellow = new PixelFont('#ffe14a');
  private readonly grey = new PixelFont('#8890a8');
  private readonly backdrop: HTMLCanvasElement;
  private readonly left: number;

  constructor(
    private readonly slots: readonly LauncherSlot[],
    private readonly touch: boolean,
    private readonly audio: ConsoleAudio,
  ) {
    this.left = (SCREEN_W - slots.length * CARD_W - (slots.length - 1) * CARD_GAP) >> 1;
    this.backdrop = this.buildBackdrop();
  }

  /** Возвращает картридж, который выбрали на этом шаге, или `null`. */
  update(dt: number, input: InputManager): GameCartridge | null {
    this.time += dt;
    if (this.notice > 0) this.notice -= dt;
    const x = input.screenDirX > 0.5 ? 1 : input.screenDirX < -0.5 ? -1 : 0;
    const y = input.screenDirY > 0.5 ? 1 : input.screenDirY < -0.5 ? -1 : 0;
    const stepX = x !== this.lastX ? x : 0;
    const stepY = y !== this.lastY ? y : 0;
    this.lastX = x;
    this.lastY = y;

    // `row` −1 — картриджи, ниже — строки панели звука.
    if (stepY !== 0) {
      const next = Math.min(SOUND_LABELS.length - 1, Math.max(-1, this.row + stepY));
      if (next !== this.row) {
        this.row = next;
        this.notice = 0;
        this.audio.ui(UI_MOVE);
      }
    }
    const press = input.C.justPressed || input.start.justPressed;
    if (input.B.justPressed) {
      this.notice = 0;
      if (this.row >= 0) this.audio.ui(UI_BACK);
      this.row = -1;
    }
    if (this.row >= 0) {
      if (this.row === MUTE_ROW) {
        if (stepX !== 0 || press) {
          this.audio.toggleMute();
          this.audio.ui(UI_SELECT);
        }
      } else if (stepX !== 0) {
        this.audio.changeVolume(this.row as VolumeChannel, stepX);
        this.audio.ui(UI_MOVE);
      }
      return null;
    }
    if (stepX !== 0) {
      this.cursor = (this.cursor + stepX + this.slots.length) % this.slots.length;
      this.notice = 0;
      this.audio.ui(UI_MOVE);
    }
    if (!press) return null;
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
    ctx.drawImage(this.backdrop, 0, 0);
    const x = this.left + this.cursor * (CARD_W + CARD_GAP);
    // Мигающая рамка выбранного слота; пока выбрана панель звука, она приглушена.
    ctx.fillStyle = this.row >= 0 ? '#6a6020' : this.time % 0.8 < 0.55 ? '#ffe14a' : '#b08c18';
    ctx.fillRect(x - 4, CARD_Y - 4, CARD_W + 8, 2);
    ctx.fillRect(x - 4, CARD_Y + CARD_H + 2, CARD_W + 8, 2);
    ctx.fillRect(x - 4, CARD_Y - 2, 2, CARD_H + 4);
    ctx.fillRect(x + CARD_W + 2, CARD_Y - 2, 2, CARD_H + 4);

    if (this.notice > 0) {
      this.yellow.drawCentered(ctx, 'NO CARTRIDGE IN THIS SLOT YET', SCREEN_W / 2, 271);
    }
    this.renderSound(ctx);
    this.white.drawCentered(
      ctx, this.touch ? 'D-PAD: SELECT / VOLUME   C: START' : 'WASD: SELECT / VOLUME   L OR ENTER: START',
      SCREEN_W / 2, 340,
    );
  }

  private renderSound(ctx: CanvasRenderingContext2D): void {
    for (let i = 0; i < SOUND_LABELS.length; i++) {
      const y = SOUND_TOP + i * SOUND_STEP;
      const font = i === this.row ? this.yellow : this.grey;
      font.draw(ctx, SOUND_LABELS[i], SOUND_X, y);
      if (i === MUTE_ROW) {
        font.draw(ctx, this.audio.muted ? 'OFF' : 'ON', BAR_X, y);
        continue;
      }
      const value = this.audio.volume(i as VolumeChannel);
      for (let k = 0; k < VOLUME_STEPS; k++) {
        ctx.fillStyle = k < value ? (i === this.row ? '#ffe14a' : '#c0c6dc') : '#30344a';
        ctx.fillRect(BAR_X + k * 9, y, 7, 8);
      }
    }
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
