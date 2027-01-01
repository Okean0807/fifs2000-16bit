import type { ConsoleAudio } from './audio';
import type { InputManager } from './input';
import type { CartridgeStorage } from './storage';

/** Контракт между оболочкой и играми. Оболочка знает об игре только это. */

export type Emblem = 'ball' | 'puck';

export interface ConsoleHost {
  /** Внутреннее разрешение экрана в пикселях. */
  readonly width: number;
  readonly height: number;
  /** Опрошен оболочкой до `update()`. Камеру для поворота крестовины картридж ставит в `input.view`. */
  readonly input: InputManager;
  /** Доля шага 0..1 после последнего `update()` — для интерполяции в `render()`. */
  readonly alpha: number;
  readonly fps: number;
  /** Сенсорный экран: клавиатурные подсказки не нужны. */
  readonly touch: boolean;
  /** Сохранения запущенного картриджа, в его пространстве имён. */
  readonly storage: CartridgeStorage;
  /** Микшер консоли. Банк картриджа выгружается в `destroy()`. */
  readonly audio: ConsoleAudio;
  /** Закрыть картридж. Оболочка вызовет `destroy()` после текущего `update()`. */
  returnToLauncher(): void;
}

/**
 * Один экземпляр живёт всё время работы консоли; `init()` и `destroy()` могут чередоваться много раз.
 * `update()` и `render()` — горячий цикл, Zero-GC.
 */
export interface GameCartridge {
  readonly id: string;
  readonly title: string;
  readonly subtitle: string;
  /** Эмблема на карточке лаунчера. */
  readonly emblem?: Emblem;
  init(host: ConsoleHost): void;
  /** Фиксированный шаг 1/60 с. */
  update(dt: number): void;
  render(ctx: CanvasRenderingContext2D): void;
  /** Отпустить всё, что создал `init()`: буферы, подписки, ссылки. */
  destroy(): void;
}

/** Пустой слот лаунчера под будущую игру. */
export interface ComingSoonSlot {
  readonly id: string;
  readonly title: string;
  readonly subtitle: string;
  readonly comingSoon: true;
  readonly emblem?: Emblem;
}

export type LauncherSlot = GameCartridge | ComingSoonSlot;
