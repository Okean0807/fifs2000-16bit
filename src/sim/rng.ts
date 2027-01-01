/** ГПСЧ mulberry32: матч полностью воспроизводим по `MatchRequest.seed`. */
export class Rng {
  private state: number;

  constructor(seed: number) {
    this.state = seed | 0;
  }

  /** [0, 1) */
  next(): number {
    this.state = (this.state + 0x6d2b79f5) | 0;
    let t = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** (−1, 1), значения у нуля вероятнее. */
  spread(): number {
    return this.next() - this.next();
  }

  chance(p: number): boolean {
    return this.next() < p;
  }
}
