/** Контракт звука между оболочкой и играми. Игра видит только его. */

/** Рецепт одного звука: рендерится в буфер при загрузке. */
export interface SoundSpec {
  /** Имя для манифеста внешних сэмплов. */
  readonly id: string;
  readonly seconds: number;
  readonly channels: 1 | 2;
  /** Целевой пик после нормализации, 0..1: задаёт относительную громкость звуков банка. */
  readonly peak: number;
  /** Бесшовный цикл: хвост будет вмонтирован в начало. */
  readonly loop?: boolean;
  render(ctx: OfflineAudioContext): void;
}

/** Готовые буферы; номер звука — его номер в списке рецептов. */
export interface SoundBank {
  readonly buffers: readonly (AudioBuffer | null)[];
  /** Сколько звуков заменено файлами из манифеста. */
  readonly external: number;
}

export const VOLUME_MASTER = 0;
export const VOLUME_AMBIENCE = 1;
export const VOLUME_SFX = 2;
export type VolumeChannel = 0 | 1 | 2;
export const VOLUME_STEPS = 10;

/**
 * Микшер консоли. Методы проигрывания безопасны до разблокировки звука: они просто ничего не делают.
 */
export interface ConsoleAudio {
  /**
   * Рендерит рецепты; `manifestUrl` — JSON `{ "<id>": "файл.ogg" }` с заменами. Не отклоняется:
   * без файла остаётся синтез, при отказе синтеза — тишина.
   */
  loadBank(specs: readonly SoundSpec[], manifestUrl: string | null, signal: AbortSignal): Promise<SoundBank>;
  /** Сделать банк текущим: номера в `play`, `say` и слоях относятся к нему. */
  use(bank: SoundBank): void;
  /** Остановить все звуки банка и отпустить его. */
  unload(): void;

  /** Фоновый цикл арены. `-1` — выключить. */
  ambience(sound: number): void;
  /** Накал 0..1: громкость и яркость фона. */
  intensity(value: number): void;
  /** Второй фоновый слой (погода). `-1` — выключить. */
  bed(sound: number): void;
  /** Эффект с позицией `pan` −1..1 и случайной вариацией скорости. */
  play(sound: number, pan: number, gain: number): void;
  /** Событие публики: звучат по одному, старшее по `priority` вытесняет младшее. */
  say(sound: number, priority: number, gain: number): void;
  /** Пауза игры приглушает фон и гасит очередь. */
  duck(paused: boolean): void;
  /** Щелчок интерфейса: `UI_MOVE`, `UI_SELECT`, `UI_BACK`. */
  ui(sound: number): void;

  volume(channel: VolumeChannel): number;
  changeVolume(channel: VolumeChannel, step: number): void;
  readonly muted: boolean;
  toggleMute(): void;
}
