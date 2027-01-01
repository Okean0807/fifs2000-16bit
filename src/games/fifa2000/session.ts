import type { ConsoleHost } from '../../console/cartridge';
import { createExhibition } from './data/exhibition';
import { Camera } from './render/camera';
import { MatchRenderer } from './render/matchRenderer';
import { MatchSim } from './sim/match';
import { Hud } from './ui/hud';
import { PauseMenu } from './ui/menu';

/** На стандарте камера заглядывает вперёд по прицелу, u: на угловом — до штрафной. */
const AIM_LOOK = 60;
const AIM_LOOK_CORNER = 130;

/**
 * Один запуск картриджа: композиционный корень игры. Только здесь sim, render и ui знают
 * друг о друге. Всё состояние — в полях, поэтому после `destroy()` его целиком забирает GC.
 */
export class Session {
  sim = new MatchSim(createExhibition(randomSeed()));
  readonly camera = new Camera();
  // Команды в выставочном матче не меняются, поэтому рендерер переживает новый матч.
  private readonly renderer = new MatchRenderer(this.sim.state);
  private readonly hud: Hud;
  private readonly menu = new PauseMenu();
  private paused = false;

  constructor(private readonly host: ConsoleHost) {
    this.hud = new Hud(!host.touch);
    this.camera.mode = this.sim.state.request.camera;
    this.camera.snapTo(this.sim.state.ball.x, this.sim.state.ball.y);
    host.input.view = this.camera;
  }

  update(dt: number): void {
    const { input } = this.host;
    const m = this.sim.state;
    if (input.toggleCamera.justPressed) this.camera.toggle();
    if (m.phase === 'fullTime' && !this.paused) {
      if (input.start.justPressed) this.newMatch();
      else if (input.B.justPressed) this.host.returnToLauncher();
      return;
    }
    if (input.start.justPressed) {
      this.paused = !this.paused;
      this.menu.open();
    }
    if (this.paused) {
      const action = this.menu.update(input, this.sim);
      if (action === 'resume') this.paused = false;
      else if (action === 'newMatch') this.newMatch();
      else if (action === 'exit') this.host.returnToLauncher();
      return;
    }
    this.sim.update(dt, input);
    const b = m.ball;
    const look = m.phase !== 'setPiece' ? 0 : m.setKind === 'corner' ? AIM_LOOK_CORNER : AIM_LOOK;
    this.camera.follow(b.x + m.aimX * look, b.y + m.aimY * look, b.vx, b.vy);
  }

  render(ctx: CanvasRenderingContext2D): void {
    const m = this.sim.state;
    // На паузе состояние стоит: интерполяция дала бы дрожание между двумя шагами.
    const frozen = this.paused || m.phase === 'fullTime';
    this.renderer.render(ctx, this.camera, m, frozen ? 1 : this.host.alpha);
    this.hud.render(ctx, m, this.camera, this.host.fps, this.paused);
    if (this.paused) this.menu.render(ctx, this.sim);
  }

  destroy(): void {
    this.renderer.destroy();
  }

  /** Новый матч с настройками и схемой, выбранными в меню. */
  private newMatch(): void {
    const old = this.sim.state;
    const request = createExhibition(randomSeed());
    request.rules = { ...old.rules };
    request.style = old.style;
    request.difficulty = old.difficulty;
    this.sim = new MatchSim(request);
    const m = this.sim.state;
    if (old.humanTeam !== -1) m.setFormation(old.humanTeam, old.teams[old.humanTeam].formation);
    this.paused = false;
    this.camera.snapTo(m.ball.x, m.ball.y);
  }
}

function randomSeed(): number {
  return Date.now() & 0x7fffffff;
}
