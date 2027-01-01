/**
 * Сохранения консоли в `localStorage`: ключ `console:<cartridgeId>:<key>`, значение — JSON.
 * Приватный режим, запрет доступа и переполнение не ломают игру: значение остаётся в памяти
 * и живёт до перезагрузки страницы. Читать и писать по событию, не в горячем цикле.
 */

export interface CartridgeStorage {
  /** Разобранное значение или `null`. Тип и диапазоны проверяет вызывающий. */
  load(key: string): unknown;
  save(key: string, value: unknown): void;
  remove(key: string): void;
}

export class ConsoleStorage {
  /** Копия записанного на случай, когда хранилище недоступно. */
  private readonly memory = new Map<string, string>();
  private readonly backend: Storage | null = openBackend();

  /** Изолированное пространство имён одного картриджа. */
  scope(cartridgeId: string): CartridgeStorage {
    const prefix = `console:${cartridgeId}:`;
    return {
      load: (key) => this.read(prefix + key),
      save: (key, value) => this.write(prefix + key, JSON.stringify(value)),
      remove: (key) => this.erase(prefix + key),
    };
  }

  private read(key: string): unknown {
    let raw = this.memory.get(key) ?? null;
    try {
      raw ??= this.backend?.getItem(key) ?? null;
      return raw === null ? null : (JSON.parse(raw) as unknown);
    } catch {
      return null;
    }
  }

  private write(key: string, raw: string): void {
    this.memory.set(key, raw);
    try {
      this.backend?.setItem(key, raw);
    } catch {
      // Квота или приватный режим: остаётся копия в памяти.
    }
  }

  private erase(key: string): void {
    this.memory.delete(key);
    try {
      this.backend?.removeItem(key);
    } catch {
      // Нечего делать.
    }
  }
}

function openBackend(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}
