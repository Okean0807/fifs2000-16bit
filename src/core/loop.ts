import { FIXED_DT, MAX_FRAME_TIME } from './constants';

export type UpdateFn = (dt: number) => void;
/** `alpha` 0..1 — доля шага, накопленная после последнего `update` (для интерполяции). */
export type RenderFn = (alpha: number) => void;

const FPS_WINDOW = 0.5;

/** Фиксированный шаг симуляции 60 Гц, независимый от частоты экрана. */
export class GameLoop {
  /** Кадров в секунду, усреднено за полсекунды. */
  fps = 0;

  private running = false;
  private rafId = 0;
  private lastTime = -1;
  private accumulator = 0;
  private fpsTime = 0;
  private fpsFrames = 0;

  constructor(
    private readonly update: UpdateFn,
    private readonly render: RenderFn,
  ) {}

  start(): void {
    if (this.running) return;
    this.running = true;
    this.lastTime = -1;
    this.accumulator = 0;
    this.fpsTime = 0;
    this.fpsFrames = 0;
    this.rafId = requestAnimationFrame(this.frame);
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.rafId);
  }

  // Поле-стрелка создаётся один раз, поэтому rAF не порождает замыканий.
  private readonly frame = (now: number): void => {
    if (!this.running) return;
    this.rafId = requestAnimationFrame(this.frame);

    const elapsed = this.lastTime < 0 ? 0 : (now - this.lastTime) / 1000;
    this.lastTime = now;

    this.fpsTime += elapsed;
    this.fpsFrames++;
    if (this.fpsTime >= FPS_WINDOW) {
      this.fps = Math.round(this.fpsFrames / this.fpsTime);
      this.fpsTime = 0;
      this.fpsFrames = 0;
    }

    this.accumulator += elapsed > MAX_FRAME_TIME ? MAX_FRAME_TIME : elapsed;
    while (this.accumulator >= FIXED_DT) {
      this.update(FIXED_DT);
      this.accumulator -= FIXED_DT;
    }
    this.render(this.accumulator / FIXED_DT);
  };
}
