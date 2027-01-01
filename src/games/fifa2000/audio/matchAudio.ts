/** Связывает события матча с микшером. Читает состояние `sim` и не меняет его, кроме очистки очереди. */
import type { ConsoleAudio } from '../../../console/audio';
import { PENALTY_AREA_D, PITCH_W } from '../core/constants';
import {
  CUE_BOUNCE, CUE_CHANCE, CUE_GOAL, CUE_HEADER, CUE_LOB, CUE_NET, CUE_OUTRAGE, CUE_PASS, CUE_POST,
  CUE_SAVE, CUE_SHOT, CUE_SLIDE, CUE_TOUCH, CUE_WHISTLE, CUE_WHISTLE_FULL, CUE_WHISTLE_HALF,
} from '../sim/cues';
import type { MatchState } from '../sim/matchState';
import { SOUND } from './bank';

/** Дальше от ворот накал фоновый. */
const FINAL_THIRD = PITCH_W / 3;
/** После гола трибуны ещё шумят, с. */
const ROAR_TIME = 6;
/** Ширина стереокартины: края поля не уходят целиком в один канал. */
const PAN_WIDTH = 0.75;

const PRIORITY_CHANCE = 1;
const PRIORITY_OUTRAGE = 2;
const PRIORITY_GOAL = 3;

export class MatchAudio {
  private roar = 0;
  private variant = 0;

  constructor(private readonly audio: ConsoleAudio) {
    audio.ambience(SOUND.crowdLoop);
  }

  /** Раз в шаг после `sim.update()`. */
  update(dt: number, m: MatchState): void {
    const q = m.cues;
    for (let i = 0; i < q.count; i++) this.play(q.kind[i], (q.x[i] / PITCH_W) * 2 * PAN_WIDTH - PAN_WIDTH, q.power[i], m);
    q.clear();

    if (this.roar > 0) this.roar -= dt;
    this.audio.bed(m.weather === 'rain' ? SOUND.rainLoop : -1);
    this.audio.intensity(this.heat(m));
  }

  reset(): void {
    this.roar = 0;
  }

  private heat(m: MatchState): number {
    if (this.roar > 0) return 1;
    if (m.phase === 'break' || m.phase === 'fullTime') return 0.2;
    const toGoal = Math.max(0, Math.min(m.ball.x, PITCH_W - m.ball.x));
    if (toGoal < PENALTY_AREA_D) return 0.85;
    if (toGoal < FINAL_THIRD) return 0.45 + (0.3 * (FINAL_THIRD - toGoal)) / (FINAL_THIRD - PENALTY_AREA_D);
    return 0.3;
  }

  /** Следующий вариант из `count`, чтобы два одинаковых не шли подряд. */
  private next(first: number, count: number): number {
    this.variant = (this.variant + 1) % 6;
    return first + (this.variant % count);
  }

  private play(kind: number, pan: number, power: number, m: MatchState): void {
    const a = this.audio;
    switch (kind) {
      case CUE_PASS:
        a.play(this.next(SOUND.pass, SOUND.passCount), pan, 0.5 + 0.5 * power);
        break;
      case CUE_SHOT:
        a.play(this.next(SOUND.shot, SOUND.shotCount), pan, 0.7 + 0.3 * power);
        break;
      case CUE_LOB:
        a.play(this.next(SOUND.lob, SOUND.lobCount), pan, 0.6 + 0.4 * power);
        break;
      case CUE_HEADER:
        a.play(this.next(SOUND.bounce, SOUND.bounceCount), pan, 1.4);
        break;
      case CUE_TOUCH:
        a.play(this.next(SOUND.pass, SOUND.passCount), pan, 0.15 + 0.5 * power);
        break;
      case CUE_BOUNCE:
        a.play(this.next(SOUND.bounce, SOUND.bounceCount), pan, 0.25 + 0.75 * power);
        break;
      case CUE_POST:
        a.play(SOUND.post, pan, 0.45 + 0.55 * power);
        break;
      case CUE_NET:
        a.play(SOUND.net, pan, 0.4 + 0.6 * power);
        break;
      case CUE_SLIDE:
        a.play(m.weather === 'rain' ? SOUND.slideWet : SOUND.slideDry, pan, 1);
        break;
      case CUE_SAVE:
        a.play(SOUND.save, pan, 0.35 + 0.65 * power);
        break;
      case CUE_CHANCE:
        a.say(SOUND.ooh, PRIORITY_CHANCE, 1);
        break;
      case CUE_GOAL:
        this.roar = ROAR_TIME;
        a.say(SOUND.goal, PRIORITY_GOAL, 1);
        break;
      case CUE_OUTRAGE:
        a.say(SOUND.boo, PRIORITY_OUTRAGE, 0.6 + 0.4 * power);
        break;
      case CUE_WHISTLE:
        a.play(SOUND.whistle, 0, 1);
        break;
      case CUE_WHISTLE_HALF:
        a.play(SOUND.whistleHalf, 0, 1);
        break;
      case CUE_WHISTLE_FULL:
        a.play(SOUND.whistleFull, 0, 1);
        break;
    }
  }
}
