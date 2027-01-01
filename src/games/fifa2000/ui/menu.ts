import { type ConsoleAudio, VOLUME_STEPS, type VolumeChannel } from '../../../console/audio';
import { UI_BACK, UI_MOVE, UI_SELECT } from '../../../console/uiSounds';
import { VIEW_H, VIEW_W } from '../core/constants';
import type { InputManager } from '../../../console/input';
import { PixelFont } from '../../../console/pixelFont';
import type { MatchSim } from '../sim/match';
import { DIFFICULTY_ORDER, HALF_MINUTES, TOGGLES, WEATHER_ORDER } from '../settings';
import type { Difficulty, WeatherType } from '../types/contracts';

/** Меню паузы: настройки действуют сразу и переходят в следующий матч. */

const DIFFICULTY_LABEL: Readonly<Record<Difficulty, string>> = {
  rookie: 'ROOKIE', amateur: 'AMATEUR', pro: 'PRO', world_class: 'WORLD CLASS',
};
const WEATHER_LABEL: Readonly<Record<WeatherType, string>> = {
  clear: 'CLEAR', overcast: 'OVERCAST', night: 'NIGHT', rain: 'RAIN', snow: 'SNOW',
};
const LABELS = [
  'RESUME', 'FORMATION', 'STYLE', 'DIFFICULTY', 'WEATHER', 'HALF LENGTH',
  'OFFSIDES', 'FOULS', 'CARDS', 'INJURIES', 'FATIGUE', 'KNOCKOUT', 'GOLDEN GOAL', 'AUDIO', 'NEW MATCH',
  'EXIT TO CONSOLE',
] as const;
const RESUME = 0;
const FIRST_TOGGLE = 6;
const EXIT = LABELS.length - 1;
const NEW_MATCH = EXIT - 1;
const AUDIO = NEW_MATCH - 1;
const AUDIO_LABELS = ['MASTER VOLUME', 'CROWD VOLUME', 'SFX VOLUME', 'SOUND', 'BACK'] as const;
const AUDIO_MUTE = 3;
const AUDIO_BACK = 4;

const ROW_H = 16;
const TOP = 76;
const LEFT = 208;
const VALUE_X = 342;
const WIDTH = 224;

/** `changed` — настройки изменены, пора сохранить. */
export type MenuAction = 'none' | 'changed' | 'resume' | 'newMatch' | 'exit';

export class PauseMenu {
  private cursor = 0;
  private lastX = 0;
  private lastY = 0;
  private readonly white = new PixelFont('#ffffff');
  private readonly yellow = new PixelFont('#ffe14a');
  private readonly grey = new PixelFont('#8890a8');

  /** Открыто подменю звука. */
  private inAudio = false;

  constructor(private readonly audio: ConsoleAudio) {}

  open(): void {
    this.cursor = 0;
    this.inAudio = false;
  }

  update(input: InputManager, sim: MatchSim): MenuAction {
    const x = input.screenDirX > 0.5 ? 1 : input.screenDirX < -0.5 ? -1 : 0;
    const y = input.screenDirY > 0.5 ? 1 : input.screenDirY < -0.5 ? -1 : 0;
    const stepX = x !== this.lastX ? x : 0;
    const stepY = y !== this.lastY ? y : 0;
    this.lastX = x;
    this.lastY = y;
    const count = this.inAudio ? AUDIO_LABELS.length : LABELS.length;
    if (stepY !== 0) {
      this.cursor = (this.cursor + stepY + count) % count;
      this.audio.ui(UI_MOVE);
    }
    const press = input.A.justPressed || input.B.justPressed || input.C.justPressed;
    if (this.inAudio) {
      this.updateAudio(stepX, press);
      return 'none';
    }
    if (press || stepX !== 0) this.audio.ui(UI_SELECT);
    if (press && this.cursor === AUDIO) {
      this.inAudio = true;
      this.cursor = 0;
      return 'none';
    }
    if (press && this.cursor === RESUME) return 'resume';
    if (press && this.cursor === NEW_MATCH) return 'newMatch';
    if (press && this.cursor === EXIT) return 'exit';
    const step = stepX !== 0 ? stepX : press ? 1 : 0;
    if (step === 0 || this.cursor === RESUME || this.cursor >= AUDIO) return 'none';
    this.change(sim, step > 0 ? 1 : -1);
    return 'changed';
  }

  private updateAudio(stepX: number, press: boolean): void {
    if (this.cursor === AUDIO_BACK) {
      if (!press) return;
      this.inAudio = false;
      this.cursor = AUDIO;
      this.audio.ui(UI_BACK);
    } else if (this.cursor === AUDIO_MUTE) {
      if (stepX === 0 && !press) return;
      this.audio.toggleMute();
      this.audio.ui(UI_SELECT);
    } else {
      const step = stepX !== 0 ? stepX : press ? 1 : 0;
      if (step === 0) return;
      this.audio.changeVolume(this.cursor as VolumeChannel, step);
      this.audio.ui(UI_MOVE);
    }
  }

  private change(sim: MatchSim, step: 1 | -1): void {
    const m = sim.state;
    switch (this.cursor) {
      case 1:
        sim.cycleFormation(step);
        return;
      case 2:
        m.style = m.style === 'arcade' ? 'simulation' : 'arcade';
        break;
      case 3:
        m.difficulty = cycle(DIFFICULTY_ORDER, m.difficulty, step);
        break;
      case 4:
        m.weather = cycle(WEATHER_ORDER, m.weather, step);
        break;
      case 5:
        m.rules.halfMinutes = cycle(HALF_MINUTES, m.rules.halfMinutes, step);
        break;
      default: {
        const key = TOGGLES[this.cursor - FIRST_TOGGLE];
        if (key) m.rules[key] = !m.rules[key];
      }
    }
    m.applySettings();
  }

  render(ctx: CanvasRenderingContext2D, sim: MatchSim): void {
    const m = sim.state;
    ctx.fillStyle = 'rgba(8,10,24,0.72)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    this.white.drawCentered(ctx, 'PAUSE', VIEW_W / 2, 40, 4);
    ctx.fillStyle = 'rgba(232,184,32,0.28)';
    ctx.fillRect(LEFT - 6, TOP + this.cursor * ROW_H - 3, WIDTH + 12, ROW_H);
    if (this.inAudio) {
      this.renderAudio(ctx);
      return;
    }
    for (let i = 0; i < LABELS.length; i++) {
      const y = TOP + i * ROW_H;
      const font = i === this.cursor ? this.yellow : this.white;
      font.draw(ctx, LABELS[i], LEFT, y);
      switch (i) {
        case 1:
          font.draw(ctx, m.teams[m.humanTeam === 1 ? 1 : 0].formation, VALUE_X, y);
          break;
        case 2:
          font.draw(ctx, m.style === 'arcade' ? 'ARCADE' : 'SIMULATION', VALUE_X, y);
          break;
        case 3:
          font.draw(ctx, DIFFICULTY_LABEL[m.difficulty], VALUE_X, y);
          break;
        case 4:
          font.draw(ctx, WEATHER_LABEL[m.weather], VALUE_X, y);
          break;
        case 5:
          font.draw(ctx, 'MIN', font.drawInt(ctx, m.rules.halfMinutes, VALUE_X, y) + 4, y);
          break;
        default:
          if (i >= FIRST_TOGGLE && i < AUDIO) {
            const on = m.rules[TOGGLES[i - FIRST_TOGGLE]];
            (on ? font : this.grey).draw(ctx, on ? 'ON' : 'OFF', VALUE_X, y);
          }
      }
    }
  }

  private renderAudio(ctx: CanvasRenderingContext2D): void {
    for (let i = 0; i < AUDIO_LABELS.length; i++) {
      const y = TOP + i * ROW_H;
      const font = i === this.cursor ? this.yellow : this.white;
      font.draw(ctx, AUDIO_LABELS[i], LEFT, y);
      if (i === AUDIO_MUTE) {
        font.draw(ctx, this.audio.muted ? 'OFF' : 'ON', VALUE_X, y);
      } else if (i < AUDIO_MUTE) {
        const value = this.audio.volume(i as VolumeChannel);
        for (let k = 0; k < VOLUME_STEPS; k++) {
          ctx.fillStyle = k < value ? (i === this.cursor ? '#ffe14a' : '#f4f4f8') : '#3a3f5c';
          ctx.fillRect(VALUE_X + k * 9, y, 7, 8);
        }
      }
    }
  }
}

function cycle<T>(list: readonly T[], value: T, step: 1 | -1): T {
  return list[(list.indexOf(value) + step + list.length) % list.length];
}
