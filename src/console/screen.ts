import { SCREEN_H, SCREEN_W } from './config';

/** Ниже этой доли от полного размера целочисленный масштаб оставляет слишком большие поля. */
const MIN_INTEGER_FILL = 0.85;

/** Готовит холст и держит его масштаб по размеру окна. */
export function setupScreen(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  canvas.width = SCREEN_W;
  canvas.height = SCREEN_H;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('Canvas 2D недоступен');
  ctx.imageSmoothingEnabled = false;

  const resize = (): void => {
    const dpr = window.devicePixelRatio || 1;
    const fit = Math.min((innerWidth * dpr) / SCREEN_W, (innerHeight * dpr) / SCREEN_H);
    const whole = Math.floor(fit);
    const scale = whole / fit >= MIN_INTEGER_FILL ? whole : fit;
    canvas.style.width = `${(SCREEN_W * scale) / dpr}px`;
    canvas.style.height = `${(SCREEN_H * scale) / dpr}px`;
  };
  addEventListener('resize', resize);
  resize();
  return ctx;
}
