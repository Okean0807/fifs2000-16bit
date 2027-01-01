import { BufferPool } from '../../console/buffer';
import type { ConsoleHost, GameCartridge } from '../../console/cartridge';
import { UiKit } from '../../console/uiKit';
import { UI_SELECT } from '../../console/uiSounds';
import { FIFA_SOUNDS } from './audio/bank';
import { Catalog } from './data/catalog';
import { DEFAULT_AWAY, DEFAULT_HOME } from './data/exhibition';
import { displayName } from './data/names';
import { TeamRepository } from './data/teamRepository';
import { loadPlayerMaster, type PlayerMaster } from './render/sprites';
import { type Fixture, Session } from './session';
import type { MatchMode } from './types/contracts';
import { MenuFrame } from './ui/frame';
import { LoadingScreen } from './ui/loading';
import { MainMenu } from './ui/mainMenu';
import { TeamSelect } from './ui/teamSelect';
import { TitleScreen } from './ui/title';

/** Замены синтеза живыми записями: см. `public/assets/fifa2000/audio/manifest.json`. */
const SOUND_MANIFEST = `${import.meta.env.BASE_URL}assets/fifa2000/audio/manifest.json`;

const DATABASE = `${import.meta.env.BASE_URL}assets/fifa2000/data/`;

/** Экран загрузки не мелькает: держится хотя бы столько, с. */
const MIN_LOADING = 0.5;

/** Начальная пара; в dev-сборке её меняет `?match=de_koln,de_bochum`. */
function defaultTeams(): [string, string] {
  if (import.meta.env.DEV) {
    const [home, away] = new URLSearchParams(location.search).get('match')?.split(',') ?? [];
    if (home && away) return [home, away];
  }
  return [DEFAULT_HOME, DEFAULT_AWAY];
}

type Screen = 'loading' | 'title' | 'menu' | 'select' | 'match';

/** Всё, что живёт от `init()` до `destroy()`. */
interface Run {
  readonly host: ConsoleHost;
  readonly pool: BufferPool;
  readonly abort: AbortController;
  readonly repository: TeamRepository;
  readonly ui: UiKit;
  readonly frame: MenuFrame;
  readonly loading: LoadingScreen;
  /** Появляются, когда загрузились спрайты, звук и индекс мира. */
  master: PlayerMaster | null;
  title: TitleScreen | null;
  menu: MainMenu | null;
  select: TeamSelect | null;
}

/** Картридж №1: титул → меню → выбор команд → матч. */
export class Fifa2000 implements GameCartridge {
  readonly id = 'fifa2000';
  readonly title = 'FIFA 2000';
  readonly subtitle = 'SEASON 1999/2000';
  readonly emblem = 'ball';

  private run: Run | null = null;
  private session: Session | null = null;
  private screen: Screen = 'loading';
  private mode: MatchMode = 'match';
  /** Загруженный матч ждёт конца экрана загрузки. */
  private fixture: Fixture | null = null;
  private loadingTime = 0;

  init(host: ConsoleHost): void {
    const pool = new BufferPool();
    const abort = new AbortController();
    const ui = new UiKit();
    const frame = new MenuFrame(ui, pool);
    const run: Run = {
      host, pool, abort, ui, frame,
      repository: new TeamRepository(DATABASE, abort.signal),
      loading: new LoadingScreen(ui, frame),
      master: null, title: null, menu: null, select: null,
    };
    this.run = run;
    this.screen = 'loading';
    this.mode = 'match';
    this.fixture = null;
    run.loading.open('', '');
    Promise.all([
      loadPlayerMaster(abort.signal),
      host.audio.loadBank(FIFA_SOUNDS, SOUND_MANIFEST, abort.signal),
      run.repository.loadIndex(),
    ])
      .then(([master, bank, index]) => {
        if (abort.signal.aborted) return;
        host.audio.use(bank);
        const keys = !host.touch;
        const [home, away] = defaultTeams();
        run.master = master;
        run.title = new TitleScreen(ui, pool, keys);
        run.menu = new MainMenu(ui, frame, host.audio, host.storage, keys);
        run.select = new TeamSelect(
          ui, frame, pool, host.audio, new Catalog(index), run.repository, keys, home, away,
        );
        this.screen = 'title';
      })
      .catch((error: unknown) => this.fail(run, error));
    // Доступ из консоли браузера и автотестов, в production-сборку не попадает.
    if (import.meta.env.DEV) {
      const screen = (): Screen => this.screen;
      Object.assign(window, { front: { get screen() { return screen(); } } });
    }
  }

  update(dt: number): void {
    const { run, session } = this;
    if (!run) return;
    const { input, audio } = run.host;
    if (session) {
      const exit = session.update(dt);
      if (exit !== 'none') this.leaveMatch(run, exit === 'teamSelect' ? 'select' : 'menu');
      return;
    }
    switch (this.screen) {
      case 'loading':
        this.updateLoading(run, dt);
        break;
      case 'title': {
        const action = run.title!.update(dt, input);
        if (action === 'start') {
          audio.ui(UI_SELECT);
          this.toMenu(run);
        } else if (action === 'exit') run.host.returnToLauncher();
        break;
      }
      case 'menu': {
        const action = run.menu!.update(input);
        if (action === 'friendly' || action === 'penalties') {
          this.mode = action === 'friendly' ? 'match' : 'penalties';
          this.screen = 'select';
          run.select!.open(this.mode, input);
        } else if (action === 'title') this.screen = 'title';
        else if (action === 'exit') run.host.returnToLauncher();
        break;
      }
      case 'select': {
        const action = run.select!.update(dt, input);
        if (action === 'back') this.toMenu(run);
        else if (action === 'start') this.load(run);
        break;
      }
    }
  }

  render(ctx: CanvasRenderingContext2D): void {
    const { run, session } = this;
    if (session) {
      session.render(ctx);
      return;
    }
    if (!run) return;
    switch (this.screen) {
      case 'loading': run.loading.render(ctx); break;
      case 'title': run.title!.render(ctx); break;
      case 'menu': run.menu!.render(ctx); break;
      case 'select': run.select!.render(ctx); break;
    }
  }

  destroy(): void {
    const { run } = this;
    run?.abort.abort();
    this.closeSession();
    run?.pool.release();
    run?.host.audio.unload();
    this.run = null;
    this.fixture = null;
    if (import.meta.env.DEV) Reflect.deleteProperty(window, 'front');
  }

  private toMenu(run: Run): void {
    this.screen = 'menu';
    run.menu!.open(run.host.input);
  }

  private load(run: Run): void {
    const { home, away, homeAlternate, awayAlternate } = run.select!.selection;
    const { mode } = this;
    this.screen = 'loading';
    this.loadingTime = 0;
    this.fixture = null;
    run.loading.open(displayName(home.name), displayName(away.name));
    Promise.all([run.repository.loadTeam(home.id), run.repository.loadTeam(away.id)])
      .then(([homeTeam, awayTeam]) => {
        if (run.abort.signal.aborted) return;
        this.fixture = { home: homeTeam, away: awayTeam, homeAlternate, awayAlternate, mode };
      })
      .catch((error: unknown) => this.fail(run, error));
  }

  private updateLoading(run: Run, dt: number): void {
    run.loading.update(dt);
    if (run.loading.failed) {
      if (!run.host.input.B.justPressed) return;
      // Не загрузился сам картридж — выходим; не загрузился матч — назад к выбору.
      if (!run.select) run.host.returnToLauncher();
      else {
        this.screen = 'select';
        run.select.open(this.mode, run.host.input);
      }
      return;
    }
    this.loadingTime += dt;
    const { fixture } = this;
    if (!fixture || this.loadingTime < MIN_LOADING || !run.master) return;
    this.fixture = null;
    this.screen = 'match';
    const session = new Session(run.host, run.master, fixture);
    this.session = session;
    if (import.meta.env.DEV) {
      const game = {
        camera: session.camera,
        input: run.host.input,
        get sim() { return session.sim; },
        get match() { return session.sim.state; },
      };
      Object.assign(window, { game });
    }
  }

  private leaveMatch(run: Run, screen: 'select' | 'menu'): void {
    this.closeSession();
    if (screen === 'menu') this.toMenu(run);
    else {
      this.screen = 'select';
      run.select!.open(this.mode, run.host.input);
    }
  }

  private closeSession(): void {
    this.session?.destroy();
    this.session = null;
    if (import.meta.env.DEV) Reflect.deleteProperty(window, 'game');
  }

  private fail(run: Run, error: unknown): void {
    if (run.abort.signal.aborted) return;
    console.error(error);
    this.screen = 'loading';
    run.loading.failed = true;
  }
}
