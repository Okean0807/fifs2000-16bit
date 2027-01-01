/**
 * Предвыделенная очередь спрайтов с сортировкой по слою и глубине (painter's algorithm).
 * Zero-GC: все данные лежат в типизированных массивах фиксированной ёмкости.
 */

const CAPACITY = 64;

export class SpriteQueue {
  private count = 0;
  private readonly images: HTMLCanvasElement[];
  private readonly srcX = new Int16Array(CAPACITY);
  private readonly srcY = new Int16Array(CAPACITY);
  private readonly width = new Int16Array(CAPACITY);
  private readonly height = new Int16Array(CAPACITY);
  private readonly dstX = new Int16Array(CAPACITY);
  private readonly dstY = new Int16Array(CAPACITY);
  private readonly depth = new Float32Array(CAPACITY);
  private readonly layer = new Uint8Array(CAPACITY);
  private readonly order = new Uint8Array(CAPACITY);

  constructor(placeholder: HTMLCanvasElement) {
    this.images = new Array<HTMLCanvasElement>(CAPACITY).fill(placeholder);
  }

  clear(): void {
    this.count = 0;
  }

  add(
    image: HTMLCanvasElement, srcX: number, srcY: number, w: number, h: number,
    dstX: number, dstY: number, depth: number, layer: number,
  ): void {
    if (this.count >= CAPACITY) return;
    const i = this.count++;
    this.images[i] = image;
    this.srcX[i] = srcX;
    this.srcY[i] = srcY;
    this.width[i] = w;
    this.height[i] = h;
    this.dstX[i] = dstX;
    this.dstY[i] = dstY;
    this.depth[i] = depth;
    this.layer[i] = layer;
    // Сортировка вставкой: спрайтов мало, а Array.sort аллоцирует.
    let j = i;
    while (j > 0 && depth < this.depth[this.order[j - 1]]) {
      this.order[j] = this.order[j - 1];
      j--;
    }
    this.order[j] = i;
  }

  drawLayer(ctx: CanvasRenderingContext2D, layer: number): void {
    for (let n = 0; n < this.count; n++) {
      const i = this.order[n];
      if (this.layer[i] !== layer) continue;
      const w = this.width[i];
      const h = this.height[i];
      ctx.drawImage(this.images[i], this.srcX[i], this.srcY[i], w, h, this.dstX[i], this.dstY[i], w, h);
    }
  }
}
