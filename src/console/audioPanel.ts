/** Окно настроек звука: одно и то же в лаунчере и на паузе картриджа. */
import { type ConsoleAudio, VOLUME_STEPS, type VolumeChannel } from './audio';
import { SCREEN_W } from './config';
import type { InputManager } from './input';
import { type ButtonHint, ITEM_H, MenuNav, TITLE_H, type UiKit } from './uiKit';
import { UI_BACK, UI_MOVE, UI_SELECT } from './uiSounds';

const LABELS = ['MASTER', 'CROWD', 'SFX', 'MUTE', 'BACK'] as const;
const MUTE = 3;
const BACK = 4;
const W = 280;
const H = TITLE_H + LABELS.length * ITEM_H + 12;

export const AUDIO_HINTS: readonly ButtonHint[] = [
  { button: 'D', key: 'WASD', label: 'SELECT / ADJUST' },
  { button: 'C', key: 'L', label: 'OK' },
  { button: 'B', key: 'K', label: 'BACK' },
];

export class AudioPanel {
  private cursor = 0;
  private readonly nav = new MenuNav();

  constructor(private readonly ui: UiKit, private readonly audio: ConsoleAudio) {}

  open(input: InputManager): void {
    this.cursor = 0;
    // Уже зажатая крестовина не должна сразу сдвинуть курсор.
    this.nav.update(input);
  }

  /** Возвращает `true`, когда окно пора закрыть. */
  update(input: InputManager): boolean {
    const { nav, audio } = this;
    nav.update(input);
    if (nav.stepY !== 0) {
      this.cursor = (this.cursor + nav.stepY + LABELS.length) % LABELS.length;
      audio.ui(UI_MOVE);
    }
    const press = input.A.justPressed || input.C.justPressed;
    if (input.B.justPressed || (press && this.cursor === BACK)) {
      audio.ui(UI_BACK);
      return true;
    }
    if (this.cursor === MUTE) {
      if (nav.stepX !== 0 || press) {
        audio.toggleMute();
        audio.ui(UI_SELECT);
      }
    } else if (this.cursor < MUTE && nav.stepX !== 0) {
      audio.changeVolume(this.cursor as VolumeChannel, nav.stepX);
      audio.ui(UI_MOVE);
    }
    return false;
  }

  render(ctx: CanvasRenderingContext2D, y: number): void {
    const { ui, audio } = this;
    const x = (SCREEN_W - W) >> 1;
    ui.drawPanel(ctx, x, y, W, H, 'AUDIO');
    for (let i = 0; i < LABELS.length; i++) {
      const row = y + TITLE_H + 3 + i * ITEM_H;
      const selected = i === this.cursor;
      ui.drawMenuItem(ctx, x + 16, row, W - 32, LABELS[i], selected);
      if (selected) ui.drawCursor(ctx, x + 8, row);
      if (i < MUTE) {
        ui.drawMeterBar(ctx, x + 132, row, audio.volume(i as VolumeChannel), VOLUME_STEPS);
      } else if (i === MUTE) {
        ui.drawBadge(ctx, x + 132, row, audio.muted);
      }
    }
  }
}
