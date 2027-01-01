import { AudioMixer } from './audioMixer';
import type { ConsoleHost, GameCartridge, LauncherSlot } from './cartridge';
import { SCREEN_H, SCREEN_W } from './config';
import type { InputManager } from './input';
import { Launcher } from './launcher';
import { GameLoop } from './loop';
import { type CartridgeStorage, ConsoleStorage } from './storage';

/**
 * Оболочка консоли: владеет циклом, вводом и экраном, запускает и закрывает картриджи.
 * Подписки на ввод создаются один раз за жизнь страницы — картриджи их не трогают.
 */
export class ConsoleShell implements ConsoleHost {
  readonly width = SCREEN_W;
  readonly height = SCREEN_H;
  alpha = 0;
  readonly loop: GameLoop;

  private readonly launcher: Launcher;
  private active: GameCartridge | null = null;
  private closing = false;
  private readonly saves = new ConsoleStorage();
  storage: CartridgeStorage = this.saves.scope('console');
  readonly audio = new AudioMixer(this.saves.scope('console'));

  constructor(
    private readonly ctx: CanvasRenderingContext2D,
    readonly input: InputManager,
    slots: readonly LauncherSlot[],
    readonly touch: boolean,
  ) {
    this.audio.attach(window);
    this.launcher = new Launcher(slots, touch, this.audio);
    this.loop = new GameLoop((dt) => this.update(dt), (alpha) => this.render(alpha));
  }

  get fps(): number {
    return this.loop.fps;
  }

  /** `id` запущенного картриджа или `null` в лаунчере. */
  get activeId(): string | null {
    return this.active === null ? null : this.active.id;
  }

  start(): void {
    this.loop.start();
  }

  returnToLauncher(): void {
    this.closing = this.active !== null;
  }

  private update(dt: number): void {
    this.input.poll();
    // Геймпад не порождает событий DOM: будим звук по его кнопкам.
    if (this.input.C.justPressed || this.input.B.justPressed || this.input.start.justPressed) this.audio.unlock();
    this.audio.update();
    if (this.active === null) {
      const chosen = this.launcher.update(dt, this.input);
      if (chosen !== null) this.launch(chosen);
      return;
    }
    this.active.update(dt);
    // Закрываем между шагами: внутри `update()` картридж ещё пользуется своим состоянием.
    if (this.closing) this.close();
  }

  private render(alpha: number): void {
    this.alpha = alpha;
    if (this.active === null) this.launcher.render(this.ctx);
    else this.active.render(this.ctx);
  }

  private launch(cartridge: GameCartridge): void {
    this.input.reset();
    this.closing = false;
    this.storage = this.saves.scope(cartridge.id);
    cartridge.init(this);
    this.active = cartridge;
  }

  private close(): void {
    this.active?.destroy();
    // Страховка: ни один звук не переживает свой картридж.
    this.audio.unload();
    this.active = null;
    this.closing = false;
    this.storage = this.saves.scope('console');
    this.input.reset();
  }
}
