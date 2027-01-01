/** Предвыделенный протокол матча. `MatchResult` собирается из него один раз после финала. */

export const EVENT_GOAL = 0;
export const EVENT_CARD = 1;
export const EVENT_INJURY = 2;
/** `player` — вышел, `other` — ушёл, `detail` — причина. */
export const EVENT_SUB = 3;

const CAPACITY = 256;

export class EventLog {
  count = 0;
  readonly kind = new Uint8Array(CAPACITY);
  readonly minute = new Uint8Array(CAPACITY);
  readonly side = new Uint8Array(CAPACITY);
  /** Индекс в `MatchState.squad`. */
  readonly player = new Int16Array(CAPACITY);
  /** Ассистент (гол) или −1. */
  readonly other = new Int16Array(CAPACITY);
  /** Код вида гола, карточки или число пропускаемых матчей. */
  readonly detail = new Uint8Array(CAPACITY);

  add(kind: number, minute: number, side: number, player: number, other: number, detail: number): void {
    if (this.count >= CAPACITY) return;
    const i = this.count++;
    this.kind[i] = kind;
    this.minute[i] = minute;
    this.side[i] = side;
    this.player[i] = player;
    this.other[i] = other;
    this.detail[i] = detail;
  }
}
