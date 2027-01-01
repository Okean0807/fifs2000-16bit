export interface PixelBuffer {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
}

/** Внеэкранный холст. Только для инициализации — не вызывать в игровом цикле. */
export function createBuffer(width: number, height: number): PixelBuffer {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D недоступен');
  ctx.imageSmoothingEnabled = false;
  return { canvas, ctx };
}

/** Сразу вернуть память холста: на iOS её лимит мал, а GC не спешит. */
export function releaseBuffer(canvas: HTMLCanvasElement): void {
  canvas.width = canvas.height = 0;
}

/** Все холсты одного владельца: `release()` не даст забыть ни одного. */
export class BufferPool {
  private readonly canvases: HTMLCanvasElement[] = [];

  create(width: number, height: number): PixelBuffer {
    const buffer = createBuffer(width, height);
    this.canvases.push(buffer.canvas);
    return buffer;
  }

  release(): void {
    for (const canvas of this.canvases) releaseBuffer(canvas);
    this.canvases.length = 0;
  }
}

/** Линия Брезенхэма без сглаживания — `ctx.stroke()` размыл бы пиксель-арт. */
export function pixelLine(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  size = 1,
): void {
  let x = Math.round(x0);
  let y = Math.round(y0);
  const endX = Math.round(x1);
  const endY = Math.round(y1);
  const dx = Math.abs(endX - x);
  const dy = -Math.abs(endY - y);
  const stepX = x < endX ? 1 : -1;
  const stepY = y < endY ? 1 : -1;
  let err = dx + dy;
  for (;;) {
    ctx.fillRect(x, y, size, size);
    if (x === endX && y === endY) return;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      x += stepX;
    }
    if (e2 <= dx) {
      err += dx;
      y += stepY;
    }
  }
}
