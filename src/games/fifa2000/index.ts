import type { ConsoleHost, GameCartridge } from '../../console/cartridge';
import { PixelFont } from '../../console/pixelFont';
import { FIFA_SOUNDS } from './audio/bank';
import { DEFAULT_AWAY, DEFAULT_HOME } from './data/exhibition';
import { TeamRepository } from './data/teamRepository';
import { loadPlayerMaster } from './render/sprites';
import { Session } from './session';

/** Замены синтеза живыми записями: см. `public/assets/fifa2000/audio/manifest.json`. */
const SOUND_MANIFEST = `${import.meta.env.BASE_URL}assets/fifa2000/audio/manifest.json`;

const DATABASE = `${import.meta.env.BASE_URL}assets/fifa2000/data/`;

/** Пара матча; в dev-сборке её меняет `?match=de_koln,de_bochum`. */
function matchTeams(): [string, string] {
  if (import.meta.env.DEV) {
    const [home, away] = new URLSearchParams(location.search).get('match')?.split(',') ?? [];
    if (home && away) return [home, away];
  }
  return [DEFAULT_HOME, DEFAULT_AWAY];
}

/** Картридж №1. */
export class Fifa2000 implements GameCartridge {
  readonly id = 'fifa2000';
  readonly title = 'FIFA 2000';
  readonly subtitle = 'SEASON 1999/2000';
  readonly emblem = 'ball';

  private session: Session | null = null;
  private host: ConsoleHost | null = null;
  /** Отменяет загрузку, если картридж закрыли раньше, чем она кончилась. */
  private loading: AbortController | null = null;
  private failed = false;
  private font: PixelFont | null = null;

  init(host: ConsoleHost): void {
    this.host = host;
    this.failed = false;
    this.font = new PixelFont('#ffffff');
    const loading = new AbortController();
    this.loading = loading;
    const repository = new TeamRepository(DATABASE, loading.signal);
    const [homeId, awayId] = matchTeams();
    Promise.all([
      loadPlayerMaster(loading.signal),
      host.audio.loadBank(FIFA_SOUNDS, SOUND_MANIFEST, loading.signal),
      repository.loadTeam(homeId),
      repository.loadTeam(awayId),
    ])
      .then(([master, bank, home, away]) => {
        if (loading.signal.aborted) return;
        host.audio.use(bank);
        this.start(new Session(host, master, home, away));
      })
      .catch((error: unknown) => {
        if (loading.signal.aborted) return;
        console.error(error);
        this.failed = true;
      });
  }

  update(dt: number): void {
    if (this.session) this.session.update(dt);
    else if (this.host?.input.B.justPressed) this.host.returnToLauncher();
  }

  render(ctx: CanvasRenderingContext2D): void {
    if (this.session) {
      this.session.render(ctx);
      return;
    }
    const { host, font } = this;
    if (!host || !font) return;
    ctx.fillStyle = '#12152c';
    ctx.fillRect(0, 0, host.width, host.height);
    font.drawCentered(ctx, this.failed ? 'LOAD ERROR   B: EXIT' : 'LOADING', host.width / 2, host.height / 2, 2);
  }

  destroy(): void {
    this.loading?.abort();
    this.loading = null;
    this.session?.destroy();
    this.session = null;
    this.host?.audio.unload();
    this.host = null;
    this.font = null;
    if (import.meta.env.DEV) Reflect.deleteProperty(window, 'game');
  }

  private start(session: Session): void {
    this.session = session;
    // Доступ из консоли браузера и автотестов, в production-сборку не попадает.
    if (import.meta.env.DEV) {
      const { host } = this;
      const game = {
        camera: session.camera,
        input: host?.input,
        get sim() { return session.sim; },
        get match() { return session.sim.state; },
      };
      Object.assign(window, { game });
    }
  }
}
