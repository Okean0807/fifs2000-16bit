import type { SoundSpec } from './audio';
import { chain, filter, level, noise, seeded, strikeEnvelope, tone } from './synth';

/** Щелчки интерфейса консоли. Общие для лаунчера и меню картриджей. */

export const UI_MOVE = 0;
export const UI_SELECT = 1;
export const UI_BACK = 2;

/** Пластиковый щелчок: короткий шум через резонанс и тихий «корпус». */
function click(id: string, bright: number, body: number, seed: number): SoundSpec {
  return {
    id,
    seconds: 0.09,
    channels: 1,
    peak: 0.5,
    render(ctx) {
      const random = seeded(seed);
      chain(noise(ctx, 'white', 0.03, random), filter(ctx, 'bandpass', bright, 3), strikeEnvelope(ctx, 0, 1, 0.005), ctx.destination);
      chain(tone(ctx, 'sine', body, 0, 0.08), strikeEnvelope(ctx, 0, 0.35, 0.014), level(ctx, 1), ctx.destination);
    },
  };
}

export const UI_SOUNDS: readonly SoundSpec[] = [
  click('ui_move', 3200, 520, 11),
  click('ui_select', 2400, 780, 12),
  click('ui_back', 1700, 330, 13),
];
