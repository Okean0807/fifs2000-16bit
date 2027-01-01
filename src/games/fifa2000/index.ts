import type { ConsoleHost, GameCartridge } from '../../console/cartridge';
import { PixelFont } from '../../console/pixelFont';
import { loadPlayerMaster } from './render/sprites';
import { Session } from './session';

/** Картридж №1. */
export class Fifa2000 implements GameCartridge {
  readonly id = 'fifa2000';
  readonly title = 'FIFA 2000';
  readonly subtitle = 'SEASON 1999/2000';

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
    loadPlayerMaster(loading.signal)
      .then((master) => {
        if (!loading.signal.aborted) this.start(new Session(host, master));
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
