import type { WeatherType } from '../types/contracts';
import { PITCH_H, PITCH_W } from '../core/constants';
import { Rng } from './rng';

/** Как погода меняет физику. Ясная погода — все множители 1. */
export interface Surface {
  /** Множитель трения качения. */
  readonly roll: number;
  /** Множитель отскока. */
  readonly bounce: number;
  /** Множитель ускорения футболистов: на снегу скользко. */
  readonly accel: number;
  /** Есть ли лужи. */
  readonly puddles: boolean;
}

const DRY: Surface = { roll: 1, bounce: 1, accel: 1, puddles: false };

export const SURFACES: Readonly<Record<WeatherType, Surface>> = {
  clear: DRY,
  overcast: DRY,
  night: DRY,
  // Мокрая трава быстрее, но в лужах мяч вязнет.
  rain: { roll: 0.8, bounce: 0.85, accel: 0.92, puddles: true },
  snow: { roll: 1.35, bounce: 0.7, accel: 0.82, puddles: false },
};

export const PUDDLE_COUNT = 14;
/** Во сколько раз лужа усиливает трение. */
export const PUDDLE_DRAG = 7;
export const PUDDLE_BOUNCE = 0.5;

/** Лужи: четвёрки (x, y, rx, ry). Отдельный генератор — ход матча от них не меняется. */
export function createPuddles(seed: number): Float32Array {
  const rng = new Rng(seed ^ 0x5eed);
  const out = new Float32Array(PUDDLE_COUNT * 4);
  for (let i = 0; i < PUDDLE_COUNT; i++) {
    const rx = 18 + 22 * rng.next();
    out[i * 4] = 60 + (PITCH_W - 120) * rng.next();
    out[i * 4 + 1] = 50 + (PITCH_H - 100) * rng.next();
    out[i * 4 + 2] = rx;
    out[i * 4 + 3] = rx * (0.55 + 0.25 * rng.next());
  }
  return out;
}

export function inPuddle(puddles: Float32Array, x: number, y: number): boolean {
  for (let i = 0; i < puddles.length; i += 4) {
    const dx = (x - puddles[i]) / puddles[i + 2];
    const dy = (y - puddles[i + 1]) / puddles[i + 3];
    if (dx * dx + dy * dy < 1) return true;
  }
  return false;
}
