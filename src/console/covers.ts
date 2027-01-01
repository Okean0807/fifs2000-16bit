/** Мини-обложки картриджей и фон лаунчера: рисуются один раз при создании лаунчера. */
import type { Emblem } from './cartridge';
import { SCREEN_H, SCREEN_W } from './config';
import { seeded } from './synth';
import { fillRounded, paintBall, roundedPath, vertical } from './uiArt';

export function paintBackdrop(ctx: CanvasRenderingContext2D): void {
  ctx.fillStyle = vertical(ctx, 0, SCREEN_H, '#17306a', '#0b1736', '#04070f');
  ctx.fillRect(0, 0, SCREEN_W, SCREEN_H);
  const glow = ctx.createRadialGradient(SCREEN_W / 2, 150, 20, SCREEN_W / 2, 150, 380);
  glow.addColorStop(0, 'rgba(80,140,230,0.35)');
  glow.addColorStop(1, 'rgba(80,140,230,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, SCREEN_W, SCREEN_H);
  // Мягкие диагональные волны.
  ctx.strokeStyle = 'rgba(255,255,255,0.05)';
  for (let i = 0; i < 7; i++) {
    ctx.lineWidth = 10 + (i % 3) * 8;
    ctx.beginPath();
    ctx.moveTo(-40 + i * 110, SCREEN_H + 20);
    ctx.bezierCurveTo(60 + i * 110, 260, 40 + i * 110, 120, 220 + i * 110, -20);
    ctx.stroke();
  }
}

export function paintCover(
  ctx: CanvasRenderingContext2D, emblem: Emblem, x: number, y: number, w: number, h: number,
): void {
  ctx.save();
  roundedPath(ctx, x, y, w, h, 9);
  ctx.clip();
  if (emblem === 'ball') pitchCover(ctx, x, y, w, h);
  else rinkCover(ctx, x, y, w, h);
  // Блик глянцевой наклейки.
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + w * 0.55, y);
  ctx.lineTo(x + w * 0.2, y + h);
  ctx.lineTo(x, y + h);
  ctx.fill();
  ctx.restore();
}

/** Трибуны с точками зрителей. */
function stands(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  const random = seeded(5);
  const colors = ['#e8d0b0', '#d84a4a', '#f4f4f4', '#3f6fd0', '#f0c43c', '#28384c'];
  ctx.fillStyle = '#1a2438';
  ctx.fillRect(x, y, w, h);
  for (let row = y + 2; row < y + h - 2; row += 4) {
    for (let col = x + ((row >> 2) & 1) * 2; col < x + w; col += 4) {
      fillRounded(ctx, col, row, 3, 3, 1.5, colors[Math.floor(random() * colors.length)]);
    }
  }
}

/** Прожектор с ореолом. */
function floodlight(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  const glow = ctx.createRadialGradient(x, y, 1, x, y, 30);
  glow.addColorStop(0, 'rgba(255,255,230,0.95)');
  glow.addColorStop(0.2, 'rgba(220,240,255,0.5)');
  glow.addColorStop(1, 'rgba(220,240,255,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(x - 30, y - 30, 60, 60);
}

function pitchCover(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  const horizon = y + 66;
  ctx.fillStyle = vertical(ctx, y, 66, '#050b20', '#2a4a8a');
  ctx.fillRect(x, y, w, 66);
  stands(ctx, x, y + 30, w, 36);
  floodlight(ctx, x + 22, y + 16);
  floodlight(ctx, x + w - 22, y + 16);
  ctx.fillStyle = '#1f7a38';
  ctx.fillRect(x, horizon, w, h);
  // Полосы газона расходятся от горизонта.
  ctx.fillStyle = '#2a9446';
  const cx = x + w / 2;
  for (let i = -4; i < 4; i += 2) {
    ctx.beginPath();
    ctx.moveTo(cx + i * 22, horizon);
    ctx.lineTo(cx + (i + 1) * 22, horizon);
    ctx.lineTo(cx + (i + 1) * 60, y + h);
    ctx.lineTo(cx + i * 60, y + h);
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.7)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(x, horizon + 6);
  ctx.lineTo(x + w, horizon + 6);
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(cx, y + h - 22, 70, 20, 0, 0, Math.PI * 2);
  ctx.stroke();
  fillRounded(ctx, cx - 30, y + h - 27, 60, 10, 5, 'rgba(0,0,0,0.45)');
  paintBall(ctx, cx - 31, y + h - 84, 62);
}

function rinkCover(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  const board = y + 58;
  ctx.fillStyle = '#0a1024';
  ctx.fillRect(x, y, w, 58);
  stands(ctx, x, y + 18, w, 40);
  floodlight(ctx, x + w / 2, y + 8);
  ctx.fillStyle = '#d8b020';
  ctx.fillRect(x, board, w, 4);
  ctx.fillStyle = '#eef4fa';
  ctx.fillRect(x, board + 4, w, 7);
  ctx.fillStyle = vertical(ctx, board + 11, h - 69, '#b9dcee', '#f2fbff');
  ctx.fillRect(x, board + 11, w, h);
  const cx = x + w / 2;
  ctx.fillStyle = '#c8323c';
  ctx.fillRect(x, y + h - 36, w, 4);
  ctx.fillStyle = '#2458b0';
  ctx.fillRect(x + 40, board + 11, 4, h);
  ctx.fillRect(x + w - 44, board + 11, 4, h);
  ctx.strokeStyle = '#c8323c';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(cx, y + h - 34, 46, 18, 0, 0, Math.PI * 2);
  ctx.stroke();
  // Скрещённые клюшки.
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const side of [-1, 1]) {
    for (const [color, width] of [['#151b24', 9], ['#c98a46', 5]] as const) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(cx + side * 44, y + 42);
      ctx.lineTo(cx - side * 30, y + h - 26);
      ctx.lineTo(cx - side * 52, y + h - 30);
      ctx.stroke();
    }
  }
  fillRounded(ctx, cx - 16, y + h - 24, 32, 13, 6, '#0d1218');
  fillRounded(ctx, cx - 16, y + h - 24, 32, 7, 4, '#3a4652');
}
