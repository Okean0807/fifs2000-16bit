import { VIEW_H, VIEW_W } from './core/constants';
import { InputManager } from './core/input';
import { GameLoop } from './core/loop';
import { createExhibition } from './data/exhibition';
import { Camera } from './render/camera';
import { MatchRenderer } from './render/matchRenderer';
import { MatchSim } from './sim/match';
import { Hud } from './ui/hud';
import { PauseMenu } from './ui/menu';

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
let sim = new MatchSim(createExhibition(Date.now() & 0x7fffffff));
// Команды в выставочном матче не меняются, поэтому рендерер переживает новый матч.
const renderer = new MatchRenderer(sim.state);
camera.mode = sim.state.request.camera;
const hud = new Hud(!hasTouch);
const menu = new PauseMenu();
camera.snapTo(sim.state.ball.x, sim.state.ball.y);

let paused = false;
/** На стандарте камера заглядывает вперёд по прицелу, u: на угловом — до штрафной. */
const AIM_LOOK = 60;
const AIM_LOOK_CORNER = 130;

/** Новый матч с настройками и схемой, выбранными в меню. */
function newMatch(): void {
  const old = sim.state;
  const request = createExhibition(Date.now() & 0x7fffffff);
  request.rules = { ...old.rules };
  request.style = old.style;
  request.difficulty = old.difficulty;
  sim = new MatchSim(request);
  if (old.humanTeam !== -1) sim.state.setFormation(old.humanTeam, old.teams[old.humanTeam].formation);
  paused = false;
  camera.snapTo(sim.state.ball.x, sim.state.ball.y);
}

function update(dt: number): void {
  input.poll(camera);
  if (input.toggleCamera.justPressed) camera.toggle();
  const m = sim.state;
  if (m.phase === 'fullTime' && !paused) {
    if (input.start.justPressed) newMatch();
    return;
  }
  if (input.start.justPressed) {
    paused = !paused;
    menu.open();
  }
  if (paused) {
    const action = menu.update(input, sim);
    if (action === 'resume') paused = false;
    else if (action === 'newMatch') newMatch();
    return;
  }
  sim.update(dt, input);
  const b = m.ball;
  const look = m.phase !== 'setPiece' ? 0 : m.setKind === 'corner' ? AIM_LOOK_CORNER : AIM_LOOK;
  camera.follow(b.x + m.aimX * look, b.y + m.aimY * look, b.vx, b.vy);
}

function render(alpha: number): void {
  const m = sim.state;
  // На паузе состояние стоит: интерполяция дала бы дрожание между двумя шагами.
  const frozen = paused || m.phase === 'fullTime';
  renderer.render(ctx, camera, m, frozen ? 1 : alpha);
  hud.render(ctx, m, camera, loop.fps, paused);
  if (paused) menu.render(ctx, sim);
}

const loop = new GameLoop(update, render);
loop.start();

// Доступ из консоли и автотестов, в production-сборку не попадает.
if (import.meta.env.DEV) {
  const game = { camera, input, loop, get sim() { return sim; }, get match() { return sim.state; } };
  Object.assign(window, { game });
}
