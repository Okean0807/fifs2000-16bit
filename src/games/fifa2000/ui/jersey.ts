/** Превью формы: футболка с узором, трусы и гетры. Рисуется один раз на расцветку. */
import type { BufferPool } from '../../../console/buffer';
import { vertical } from '../../../console/uiArt';
import type { KitColors } from '../types/contracts';

export const JERSEY_W = 60;
export const JERSEY_H = 78;

export class JerseyCache {
  private readonly images = new Map<string, HTMLCanvasElement>();

  constructor(private readonly pool: BufferPool) {}

  get(kit: KitColors): HTMLCanvasElement {
    const key = kit.pattern + kit.shirt + kit.shirtAlt + kit.shorts + kit.socks;
    let image = this.images.get(key);
    if (!image) {
      image = this.paint(kit);
      this.images.set(key, image);
    }
    return image;
  }

  private paint(kit: KitColors): HTMLCanvasElement {
    const { canvas, ctx } = this.pool.create(JERSEY_W, JERSEY_H);
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#05090c';
    const shirt = new Path2D('M20 3 L25 2 Q30 8 35 2 L40 3 L57 13 L52 27 L45 23 L45 48 L15 48 L15 23 L8 27 L3 13 Z');
    ctx.lineWidth = 3;
    ctx.stroke(shirt);
    ctx.fillStyle = kit.shirt;
    ctx.fill(shirt);
    ctx.save();
    ctx.clip(shirt);
    ctx.fillStyle = kit.shirtAlt;
    if (kit.pattern === 'stripes') for (let x = 9; x < JERSEY_W; x += 12) ctx.fillRect(x, 0, 6, 50);
    else if (kit.pattern === 'hoops') for (let y = 10; y < 48; y += 12) ctx.fillRect(0, y, JERSEY_W, 6);
    else if (kit.pattern === 'halves') ctx.fillRect(JERSEY_W / 2, 0, JERSEY_W / 2, 50);
    else if (kit.pattern === 'sash') {
      ctx.beginPath();
      ctx.moveTo(12, 4);
      ctx.lineTo(24, 2);
      ctx.lineTo(48, 48);
      ctx.lineTo(34, 48);
      ctx.fill();
    }
    ctx.fillStyle = vertical(ctx, 0, 48, 'rgba(255,255,255,0.22)', 'rgba(0,0,0,0.24)');
    ctx.fillRect(0, 0, JERSEY_W, 50);
    ctx.restore();

    const shorts = new Path2D('M16 50 L44 50 L47 64 L33 64 L30 57 L27 64 L13 64 Z');
    ctx.lineWidth = 2.5;
    ctx.stroke(shorts);
    ctx.fillStyle = kit.shorts;
    ctx.fill(shorts);
    for (const x of [16, 36]) {
      ctx.fillStyle = '#05090c';
      ctx.fillRect(x - 1, 65, 10, 13);
      ctx.fillStyle = kit.socks;
      ctx.fillRect(x, 65, 8, 12);
    }
    return canvas;
  }
}
