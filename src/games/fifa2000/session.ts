import { BufferPool } from '../../console/buffer';
import type { ConsoleHost } from '../../console/cartridge';
import { UiKit } from '../../console/uiKit';
import { MatchAudio } from './audio/matchAudio';
import { createExhibition, type TeamSetup } from './data/exhibition';
import { UI_BACK, UI_SELECT } from '../../console/uiSounds';
import { Camera } from './render/camera';
import { MatchRenderer } from './render/matchRenderer';
import type { PlayerMaster } from './render/sprites';
import { defaultSettings, loadSettings, saveSettings, type Settings } from './settings';
import { MatchSim } from './sim/match';
import { MenuFrame } from './ui/frame';
import { FullTimeScreen } from './ui/fullTime';
import { Hud } from './ui/hud';
import { PauseMenu } from './ui/menu';
import type { Formation, MatchMode, MatchRequest, TeamData } from './types/contracts';

/** На стандарте камера заглядывает вперёд по прицелу, u: на угловом — до штрафной. */
const AIM_LOOK = 60;
const AIM_LOOK_CORNER = 130;

export interface Fixture {
  home: TeamData;
  away: TeamData;
  homeAlternate: boolean;
  awayAlternate: boolean;
  mode: MatchMode;
  homeSetup?: TeamSetup;
  awaySetup?: TeamSetup;
}

/** Чем закончился шаг: картридж разбирает сессию и открывает экран. */
export type SessionExit = 'none' | 'teamSelect' | 'mainMenu';

/**
 * Один запуск картриджа: композиционный корень игры. Только здесь sim, render и ui знают
 * друг о друге. Всё состояние — в полях, поэтому после `destroy()` его целиком забирает GC.
 */
export class Session {
  sim: MatchSim;
  readonly camera = new Camera();
  // Команды в выставочном матче не меняются, поэтому рендерер переживает новый матч.
  private readonly renderer: MatchRenderer;
  private readonly hud: Hud;
  private readonly menu: PauseMenu;
  private readonly fullTime: FullTimeScreen;
  private readonly sound: MatchAudio;
  private readonly menuCanvases = new BufferPool();
  private paused = false;

  private readonly settings: Settings;

  constructor(
    private readonly host: ConsoleHost, master: PlayerMaster, private readonly fixture: Fixture,
  ) {
    this.settings = loadSettings(host.storage, defaultSettings());
    const settings = this.settings;
    this.sim = createSim(fixture, settings);
    this.renderer = new MatchRenderer(this.sim.state, master);
    this.hud = new Hud(!host.touch);
    const ui = new UiKit();
    const frame = new MenuFrame(ui, this.menuCanvases);
    this.menu = new PauseMenu(ui, frame, host.audio, !host.touch);
    this.fullTime = new FullTimeScreen(ui, frame, host.audio, !host.touch);
    this.sound = new MatchAudio(host.audio);
    this.camera.mode = settings.camera;
    this.camera.snapTo(this.sim.state.ball.x, this.sim.state.ball.y);
    host.input.view = this.camera;
  }

  update(dt: number): SessionExit {
    const { input } = this.host;
    const m = this.sim.state;
    if (input.toggleCamera.justPressed) {
      this.camera.toggle();
      this.save();
    }
    if (m.phase === 'fullTime' && !this.paused) {
      const choice = this.fullTime.update(dt, input);
      if (choice === 'newMatch') this.newMatch();
      else if (choice !== 'none') return choice;
      return 'none';
    }
    if (input.start.justPressed) {
      this.paused = !this.paused;
      this.menu.open();
      this.host.audio.ui(this.paused ? UI_SELECT : UI_BACK);
      this.host.audio.duck(this.paused);
    }
    if (this.paused) {
      const action = this.menu.update(input, this.sim, this.camera);
      if (action === 'changed') this.save();
      else if (action === 'resume') {
        this.paused = false;
        this.host.audio.duck(false);
      }
      else if (action === 'newMatch') this.newMatch();
      else if (action === 'mainMenu') return 'mainMenu';
      else if (action === 'exit') this.host.returnToLauncher();
      return 'none';
    }
    this.sim.update(dt, input);
    this.renderer.update(dt, m);
    this.sound.update(dt, m);
    const b = m.ball;
    const look = m.phase !== 'setPiece' ? 0 : m.setKind === 'corner' ? AIM_LOOK_CORNER : AIM_LOOK;
    this.camera.follow(b.x + m.aimX * look, b.y + m.aimY * look, b.vx, b.vy);
    return 'none';
  }

  render(ctx: CanvasRenderingContext2D): void {
    const m = this.sim.state;
    // На паузе состояние стоит: интерполяция дала бы дрожание между двумя шагами.
    const frozen = this.paused || m.phase === 'fullTime';
    this.renderer.render(ctx, this.camera, m, frozen ? 1 : this.host.alpha);
    this.hud.render(ctx, m, this.camera, this.host.fps, this.paused);
    if (this.paused) this.menu.render(ctx, this.sim, this.camera);
    else if (m.phase === 'fullTime') this.fullTime.render(ctx, m);
  }

  destroy(): void {
    this.renderer.destroy();
    this.menuCanvases.release();
    // Трибуны и поворот крестовины не должны пережить матч: дальше идут меню.
    this.host.audio.ambience(-1);
    this.host.audio.bed(-1);
    this.host.audio.duck(false);
    this.host.input.view = null;
  }

  /** Новый матч с настройками и схемой, выбранными в меню. */
  private newMatch(): void {
    const old = this.sim.state;
    Object.assign(this.settings, {
      camera: this.camera.mode, style: old.style, difficulty: old.difficulty, weather: old.weather, rules: old.rules,
    });
    this.sim = createSim(this.fixture, this.settings, old.teams[0].formation, old.teams[1].formation);
    const m = this.sim.state;
    this.renderer.reset();
    this.hud.reset();
    this.sound.reset();
    this.fullTime.reset();
    this.host.audio.duck(false);
    this.paused = false;
    this.camera.snapTo(m.ball.x, m.ball.y);
  }

  private save(): void {
    const m = this.sim.state;
    saveSettings(this.host.storage, {
      camera: this.camera.mode, style: m.style, difficulty: m.difficulty, weather: m.weather, rules: m.rules,
    });
  }
}

/** `home` / `away` — схемы, выбранные по ходу прошлого матча. */
function createSim(fixture: Fixture, settings: Settings, home?: Formation, away?: Formation): MatchSim {
  const request: MatchRequest = createExhibition(randomSeed(), fixture.home, fixture.away, fixture);
  request.camera = settings.camera;
  request.style = settings.style;
  request.difficulty = settings.difficulty;
  request.weather = settings.weather;
  request.rules = { ...settings.rules };
  const sim = new MatchSim(request);
  if (home) sim.state.setFormation(0, home);
  if (away) sim.state.setFormation(1, away);
  return sim;
}

function randomSeed(): number {
  return Date.now() & 0x7fffffff;
}
