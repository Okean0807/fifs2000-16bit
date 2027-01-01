/**
 * События матча для звука и эффектов: предвыделенная очередь, `sim` только пишет.
 * Читатель забирает всё после шага и очищает; если читателя нет, лишнее отбрасывается.
 * На симуляцию не влияет.
 */

export const CUE_PASS = 0;
export const CUE_SHOT = 1;
export const CUE_LOB = 2;
export const CUE_HEADER = 3;
export const CUE_TOUCH = 4;
export const CUE_BOUNCE = 5;
export const CUE_POST = 6;
export const CUE_NET = 7;
export const CUE_SLIDE = 8;
export const CUE_SAVE = 9;
/** Мимо, рядом, в каркас, взято вратарём: трибуны ахают. */
export const CUE_CHANCE = 10;
export const CUE_GOAL = 11;
/** Грубый фол или карточка. */
export const CUE_OUTRAGE = 12;
export const CUE_WHISTLE = 13;
export const CUE_WHISTLE_HALF = 14;
export const CUE_WHISTLE_FULL = 15;

const CAPACITY = 32;

export class CueQueue {
  count = 0;
  readonly kind = new Uint8Array(CAPACITY);
  /** Где на поле, x в u. */
  readonly x = new Float32Array(CAPACITY);
  /** Сила события 0..1. */
  readonly power = new Float32Array(CAPACITY);

  push(kind: number, x: number, power: number): void {
    if (this.count >= CAPACITY) return;
    this.kind[this.count] = kind;
    this.x[this.count] = x;
    this.power[this.count] = power < 0 ? 0 : power > 1 ? 1 : power;
    this.count++;
  }

  clear(): void {
    this.count = 0;
  }
}
