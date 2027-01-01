/**
 * Рисование скруглённых 32-битных деталей: только для пререндера в буферы, не для кадра.
 */

export function roundedPath(
  ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number,
): void {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Вертикальный градиент по равномерным опорным цветам. */
export function vertical(
  ctx: CanvasRenderingContext2D, y: number, h: number, ...colors: string[]
): CanvasGradient {
  const gradient = ctx.createLinearGradient(0, y, 0, y + h);
  for (let i = 0; i < colors.length; i++) gradient.addColorStop(i / (colors.length - 1), colors[i]);
  return gradient;
}

export function fillRounded(
  ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number,
  style: string | CanvasGradient,
): void {
  roundedPath(ctx, x, y, w, h, r);
  ctx.fillStyle = style;
  ctx.fill();
}

/** Объёмная стальная рамка с тенью вокруг окна с заливкой `inner`. */
export function metalFrame(
  ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number,
  inner: string | CanvasGradient,
): void {
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.6)';
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 4;
  fillRounded(ctx, x, y, w, h, r, '#05090c');
  ctx.restore();
  fillRounded(ctx, x + 1, y + 1, w - 2, h - 2, r - 1, vertical(ctx, y, h, '#b4cbd8', '#6a8899', '#3d5462', '#182630'));
  fillRounded(ctx, x + 5, y + 5, w - 10, h - 10, r - 4, '#0a1317');
  fillRounded(ctx, x + 6, y + 6, w - 12, h - 12, r - 5, inner);
}

/** Капсула с бликом по верху и тонкой рамкой. */
export function glossCapsule(
  ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number,
  rim: string, top: string, bottom: string,
): void {
  fillRounded(ctx, x, y, w, h, h / 2, rim);
  fillRounded(ctx, x + 1.5, y + 1.5, w - 3, h - 3, h / 2, vertical(ctx, y, h, top, bottom));
  fillRounded(ctx, x + h * 0.35, y + 2.5, w - h * 0.7, h * 0.28, h * 0.14, 'rgba(255,255,255,0.22)');
}

/** Объёмный кожаный мяч диаметром `d` с левым верхом в (x, y). */
export function paintBall(ctx: CanvasRenderingContext2D, x: number, y: number, d: number): void {
  const r = d / 2;
  const cx = x + r;
  const cy = y + r;
  const sphere = ctx.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.1, cx, cy, r);
  sphere.addColorStop(0, '#ffffff');
  sphere.addColorStop(0.65, '#d5dde6');
  sphere.addColorStop(1, '#6d7c8c');
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = sphere;
  ctx.fill();
  ctx.clip();
  ctx.fillStyle = '#151b24';
  ctx.strokeStyle = '#4b5866';
  ctx.lineWidth = Math.max(0.6, d / 48);
  pentagon(ctx, cx, cy, r * 0.34, -Math.PI / 2);
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI / 2 + (i * Math.PI * 2) / 5;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r * 0.34, cy + Math.sin(a) * r * 0.34);
    ctx.lineTo(cx + Math.cos(a) * r * 0.75, cy + Math.sin(a) * r * 0.75);
    ctx.stroke();
    pentagon(ctx, cx + Math.cos(a) * r * 0.98, cy + Math.sin(a) * r * 0.98, r * 0.27, a + Math.PI);
  }
  ctx.restore();
  ctx.beginPath();
  ctx.arc(cx, cy, r - 0.5, 0, Math.PI * 2);
  ctx.strokeStyle = '#0a1016';
  ctx.lineWidth = 1;
  ctx.stroke();
}

function pentagon(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, turn: number): void {
  ctx.beginPath();
  for (let i = 0; i < 5; i++) {
    const a = turn + (i * Math.PI * 2) / 5;
    ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.fill();
}

/** Кубок-водяной знак, вписанный в квадрат `d`. */
export function paintCup(ctx: CanvasRenderingContext2D, x: number, y: number, d: number): void {
  const u = d / 20;
  ctx.fillStyle = vertical(ctx, y, d, '#ffe9a0', '#c8961e');
  ctx.strokeStyle = '#c8961e';
  ctx.lineWidth = 1.5 * u;
  ctx.beginPath();
  ctx.moveTo(x + 5 * u, y + u);
  ctx.lineTo(x + 15 * u, y + u);
  ctx.bezierCurveTo(x + 15 * u, y + 9 * u, x + 13 * u, y + 12 * u, x + 10 * u, y + 12 * u);
  ctx.bezierCurveTo(x + 7 * u, y + 12 * u, x + 5 * u, y + 9 * u, x + 5 * u, y + u);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x + 5 * u, y + 4.5 * u, 2.5 * u, Math.PI * 0.5, Math.PI * 1.5);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x + 15 * u, y + 4.5 * u, 2.5 * u, -Math.PI * 0.5, Math.PI * 0.5);
  ctx.stroke();
  ctx.fillRect(x + 9 * u, y + 11 * u, 2 * u, 5 * u);
  fillRounded(ctx, x + 5 * u, y + 15.5 * u, 10 * u, 3.5 * u, u, ctx.fillStyle as CanvasGradient);
}
