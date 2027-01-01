import { VIEW_H, VIEW_W } from './core/constants';
import { InputManager } from './core/input';
import { GameLoop } from './core/loop';
import { createExhibition } from './data/exhibition';
import { Camera } from './render/camera';
import { MatchRenderer } from './render/matchRenderer';
import { MatchSim } from './sim/match';
import { Hud } from './ui/hud';

/** Композиционный корень: только здесь sim, render и ui знают друг о друге. */

const canvas = document.getElementById('screen') as HTMLCanvasElement;
canvas.width = VIEW_W;
canvas.height = VIEW_H;
const context = canvas.getContext('2d', { alpha: false });
if (!context) throw new Error('Canvas 2D недоступен');
const ctx = context;
ctx.imageSmoothingEnabled = false;

/** Ниже этой доли от полного размера целочисленный масштаб оставляет слишком большие поля. */
const MIN_INTEGER_FILL = 0.85;

function resize(): void {
  const dpr = window.devicePixelRatio || 1;
  const fit = Math.min((innerWidth * dpr) / VIEW_W, (innerHeight * dpr) / VIEW_H);
  const whole = Math.floor(fit);
  const scale = whole / fit >= MIN_INTEGER_FILL ? whole : fit;
  canvas.style.width = `${(VIEW_W * scale) / dpr}px`;
  canvas.style.height = `${(VIEW_H * scale) / dpr}px`;
}
addEventListener('resize', resize);
resize();

const hasTouch = matchMedia('(any-pointer: coarse)').matches;
document.body.classList.toggle('touch', hasTouch);

const input = new InputManager();
input.attach(window);
input.attachTouch(document.getElementById('touch') as HTMLElement);

const camera = new Camera();
const sim = new MatchSim(createExhibition(Date.now() & 0x7fffffff));
const match = sim.state;
const renderer = new MatchRenderer(match);
camera.mode = match.request.camera;
const hud = new Hud(!hasTouch);
camera.snapTo(match.ball.x, match.ball.y);

let paused = false;
/** Знак горизонтали крестовины на прошлом шаге: одно нажатие — одно переключение. */
let lastMenuDir = 0;

function update(dt: number): void {
  input.poll(camera);
  if (input.start.justPressed) paused = !paused;
  if (input.toggleCamera.justPressed) camera.toggle();
  if (paused) {
    const dir = input.screenDirX > 0.5 ? 1 : input.screenDirX < -0.5 ? -1 : 0;
    if (dir !== 0 && dir !== lastMenuDir) sim.cycleFormation(dir);
    lastMenuDir = dir;
    return;
  }
  sim.update(dt, input);
  camera.follow(match.ball.x, match.ball.y, match.ball.vx, match.ball.vy);
}

function render(alpha: number): void {
  // На паузе состояние стоит: интерполяция дала бы дрожание между двумя шагами.
  renderer.render(ctx, camera, match, paused ? 1 : alpha);
  hud.render(ctx, match, camera, loop.fps, paused);
}

const loop = new GameLoop(update, render);
loop.start();

// Доступ из консоли и автотестов, в production-сборку не попадает.
if (import.meta.env.DEV) Object.assign(window, { game: { sim, match, camera, input, loop } });
