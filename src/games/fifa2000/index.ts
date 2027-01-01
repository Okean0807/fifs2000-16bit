import type { ConsoleHost, GameCartridge } from '../../console/cartridge';
import { Session } from './session';

/** Картридж №1. */
export class Fifa2000 implements GameCartridge {
  readonly id = 'fifa2000';
  readonly title = 'FIFA 2000';
  readonly subtitle = 'SEASON 1999/2000';

  private session: Session | null = null;

  init(host: ConsoleHost): void {
    const session = new Session(host);
    this.session = session;
    // Доступ из консоли браузера и автотестов, в production-сборку не попадает.
    if (import.meta.env.DEV) {
      const game = {
        camera: session.camera,
        input: host.input,
        get sim() { return session.sim; },
        get match() { return session.sim.state; },
      };
      Object.assign(window, { game });
    }
  }

  update(dt: number): void {
    this.session?.update(dt);
  }

  render(ctx: CanvasRenderingContext2D): void {
    this.session?.render(ctx);
  }

  destroy(): void {
    this.session?.destroy();
    this.session = null;
    if (import.meta.env.DEV) Reflect.deleteProperty(window, 'game');
  }
}
