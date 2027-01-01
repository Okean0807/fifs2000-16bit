import type { ConsoleAudio } from '../../../console/audio';
import { AUDIO_HINTS, AudioPanel } from '../../../console/audioPanel';
import type { InputManager } from '../../../console/input';
import { type ButtonHint, ITEM_H, MenuNav, TITLE_H, UI_COLORS, type UiKit, ballIcon } from '../../../console/uiKit';
import { UI_BACK, UI_MOVE, UI_SELECT } from '../../../console/uiSounds';
import { VIEW_H, VIEW_W } from '../core/constants';
import type { Camera } from '../render/camera';
import { DIFFICULTY_ORDER, HALF_MINUTES, TOGGLES, WEATHER_ORDER } from '../settings';
import { FORMATIONS } from '../sim/formations';
import type { MatchSim } from '../sim/match';
import type { MatchState } from '../sim/matchState';
import type { Difficulty, HalfMinutes, WeatherType } from '../types/contracts';

/** Меню паузы: главное окно и подменю. Настройки действуют сразу и переходят в следующий матч. */

const DIFFICULTY_LABEL: Readonly<Record<Difficulty, string>> = {
  rookie: 'ROOKIE', amateur: 'AMATEUR', pro: 'PRO', world_class: 'WORLD CLASS',
};
const WEATHER_LABEL: Readonly<Record<WeatherType, string>> = {
  clear: 'CLEAR', overcast: 'OVERCAST', night: 'NIGHT', rain: 'RAIN', snow: 'SNOW',
};
const HALF_LABEL: Readonly<Record<HalfMinutes, string>> = {
  2: '2 MIN', 4: '4 MIN', 6: '6 MIN', 8: '8 MIN', 10: '10 MIN', 20: '20 MIN', 45: '45 MIN',
};

const MAIN = ['RESUME MATCH', 'TEAM & TACTICS', 'MATCH OPTIONS', 'RULES', 'AUDIO', 'NEW MATCH', 'EXIT TO CONSOLE'] as const;
const M_RESUME = 0;
const M_TACTICS = 1;
const M_OPTIONS = 2;
const M_RULES = 3;
const M_AUDIO = 4;
const M_NEW = 5;
const M_EXIT = 6;

const TACTICS = ['FORMATION', 'CAMERA', 'BACK'] as const;
const OPTIONS = ['STYLE', 'DIFFICULTY', 'WEATHER', 'HALF LENGTH', 'BACK'] as const;
const RULES = ['OFFSIDES', 'FOULS', 'CARDS', 'INJURIES', 'FATIGUE', 'KNOCKOUT', 'GOLDEN GOAL', 'BACK'] as const;

const HINTS_MAIN: readonly ButtonHint[] = [
  { button: 'D', key: 'WASD', label: 'SELECT' },
  { button: 'C', key: 'L', label: 'OK' },
  { button: 'B', key: 'K', label: 'RESUME' },
  { button: 'S', key: 'ENTER', label: 'RESUME' },
];
const HINTS_SUB: readonly ButtonHint[] = [
  { button: 'D', key: 'WASD', label: 'SELECT / CHANGE' },
  { button: 'C', key: 'L', label: 'OK' },
  { button: 'B', key: 'K', label: 'BACK' },
];

// Мини-поле расстановки.
const PITCH_W_PX = 260;
const PITCH_H_PX = 180;
// Окно тактики уже экрана: по бокам на телефоне лежат крестовина и кнопки.
const TACTICS_W = 496;
const COLUMN_W = 190;

type Screen = 'main' | 'tactics' | 'options' | 'rules' | 'audio';

/** `changed` — настройки изменены, пора сохранить. */
export type MenuAction = 'none' | 'changed' | 'resume' | 'newMatch' | 'exit';

export class PauseMenu {
  private screen: Screen = 'main';
  private cursor = 0;
  /** Пункт главного окна, в который вернёт `B`. */
  private mainCursor = 0;
  private readonly nav = new MenuNav();
  private readonly panel: AudioPanel;

  constructor(
    private readonly ui: UiKit,
    private readonly audio: ConsoleAudio,
    private readonly showKeys: boolean,
  ) {
    this.panel = new AudioPanel(ui, audio);
  }

  open(): void {
    this.screen = 'main';
    this.cursor = this.mainCursor = 0;
  }

  update(input: InputManager, sim: MatchSim, camera: Camera): MenuAction {
    if (this.screen === 'audio') {
      if (this.panel.update(input)) this.back();
      this.nav.update(input);
      return 'none';
    }
    const { nav } = this;
    nav.update(input);
    const count = this.screen === 'main' ? MAIN.length
      : this.screen === 'tactics' ? TACTICS.length
        : this.screen === 'options' ? OPTIONS.length : RULES.length;
    if (nav.stepY !== 0) {
      this.cursor = (this.cursor + nav.stepY + count) % count;
      this.audio.ui(UI_MOVE);
    }
    const press = input.A.justPressed || input.C.justPressed;
    if (this.screen === 'main') {
      if (input.B.justPressed) {
        this.audio.ui(UI_BACK);
        return 'resume';
      }
      return press ? this.choose(input) : 'none';
    }
    // Последняя строка каждого подменю — `BACK`.
    if (input.B.justPressed || (press && this.cursor === count - 1)) {
      this.audio.ui(UI_BACK);
      this.back();
      return 'none';
    }
    const step = nav.stepX !== 0 ? nav.stepX : press ? 1 : 0;
    if (step === 0 || this.cursor === count - 1) return 'none';
    this.audio.ui(UI_SELECT);
    this.change(sim, camera, step > 0 ? 1 : -1);
    return 'changed';
  }

  private choose(input: InputManager): MenuAction {
    this.audio.ui(UI_SELECT);
    switch (this.cursor) {
      case M_RESUME: return 'resume';
      case M_NEW: return 'newMatch';
      case M_EXIT: return 'exit';
      case M_TACTICS: this.enter('tactics'); break;
      case M_OPTIONS: this.enter('options'); break;
      case M_RULES: this.enter('rules'); break;
      case M_AUDIO:
        this.enter('audio');
        this.panel.open(input);
        break;
    }
    return 'none';
  }

  private enter(screen: Screen): void {
    this.mainCursor = this.cursor;
    this.screen = screen;
    this.cursor = 0;
  }

  private back(): void {
    this.screen = 'main';
    this.cursor = this.mainCursor;
  }

  private change(sim: MatchSim, camera: Camera, step: 1 | -1): void {
    const m = sim.state;
    if (this.screen === 'tactics') {
      if (this.cursor === 0) sim.cycleFormation(step);
      else camera.toggle();
      return;
    }
    if (this.screen === 'rules') {
      const key = TOGGLES[this.cursor];
      m.rules[key] = !m.rules[key];
    } else if (this.cursor === 0) {
      m.style = m.style === 'arcade' ? 'simulation' : 'arcade';
    } else if (this.cursor === 1) {
      m.difficulty = cycle(DIFFICULTY_ORDER, m.difficulty, step);
    } else if (this.cursor === 2) {
      m.weather = cycle(WEATHER_ORDER, m.weather, step);
    } else {
      m.rules.halfMinutes = cycle(HALF_MINUTES, m.rules.halfMinutes, step);
    }
    m.applySettings();
  }

  render(ctx: CanvasRenderingContext2D, sim: MatchSim, camera: Camera): void {
    const m = sim.state;
    ctx.fillStyle = 'rgba(5,9,28,0.68)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    switch (this.screen) {
      case 'main': this.renderMain(ctx, m); break;
      case 'tactics': this.renderTactics(ctx, m, camera); break;
      case 'options': this.renderOptions(ctx, m); break;
      case 'rules': this.renderRules(ctx, m); break;
      case 'audio': this.panel.render(ctx, 90); break;
    }
    const hints = this.screen === 'main' ? HINTS_MAIN : this.screen === 'audio' ? AUDIO_HINTS : HINTS_SUB;
    this.ui.drawButtonHints(ctx, hints, this.showKeys);
  }

  private renderMain(ctx: CanvasRenderingContext2D, m: MatchState): void {
    const { ui } = this;
    const w = 260;
    const x = (VIEW_W - w) >> 1;
    const y = 56;
    const scoreH = 30;
    ui.drawPanel(ctx, x, y, w, TITLE_H + scoreH + MAIN.length * ITEM_H + 12, 'PAUSE');

    // Мини-счёт под заголовком.
    const sy = y + TITLE_H + 2;
    ctx.fillStyle = UI_COLORS.black;
    ctx.fillRect(x + 12, sy, w - 24, 22);
    const cx = x + (w >> 1);
    for (let t = 0; t < 2; t++) {
      const kit = m.teams[t].data.kitHome;
      const chip = t === 0 ? x + 18 : x + w - 26;
      ctx.fillStyle = kit.shirt;
      ctx.fillRect(chip, sy + 4, 8, 14);
      ctx.fillStyle = kit.pattern === 'plain' ? kit.shorts : kit.shirtAlt;
      ctx.fillRect(chip + 4, sy + 4, 4, 14);
    }
    ui.text.draw(ctx, m.teams[0].data.shortName, x + 32, sy + 8);
    ui.text.draw(ctx, m.teams[1].data.shortName, x + w - 50, sy + 8);
    ui.gold.drawInt(ctx, m.homeScore, cx - (m.homeScore > 9 ? 38 : 26), sy + 4, 1, 2);
    ui.gold.draw(ctx, '-', cx - 5, sy + 4, 2);
    ui.gold.drawInt(ctx, m.awayScore, cx + 16, sy + 4, 1, 2);

    for (let i = 0; i < MAIN.length; i++) {
      const row = y + TITLE_H + scoreH + 3 + i * ITEM_H;
      const selected = i === this.cursor;
      ui.drawMenuItem(ctx, x + 30, row, w - 46, MAIN[i], selected);
      if (selected) ctx.drawImage(ballIcon(15), x + 11, row + 1);
    }
  }

  private renderTactics(ctx: CanvasRenderingContext2D, m: MatchState, camera: Camera): void {
    const { ui } = this;
    const team = m.teams[m.humanTeam === 1 ? 1 : 0];
    const x = (VIEW_W - TACTICS_W) >> 1;
    const y = 52;
    ui.drawPanel(ctx, x, y, TACTICS_W, TITLE_H + PITCH_H_PX + 40, 'TEAM & TACTICS');

    for (let i = 0; i < TACTICS.length; i++) {
      // Значение — под названием: колонка узкая.
      const row = y + TITLE_H + 12 + i * 50;
      const selected = i === this.cursor;
      ui.drawMenuItem(ctx, x + 22, row, COLUMN_W, TACTICS[i], selected);
      if (selected) ui.drawCursor(ctx, x + 12, row);
      if (i === 0) ui.drawSelector(ctx, x + 117, row + ITEM_H, 70, team.formation, false);
      else if (i === 1) ui.drawSelector(ctx, x + 117, row + ITEM_H, 70, camera.mode === 'iso' ? 'ISO FIFA 98' : 'SIDE TV', false);
    }

    const px = x + TACTICS_W - PITCH_W_PX - 14;
    const py = y + TITLE_H + 8;
    this.pitch(ctx, px, py);
    const kit = team.data.kitHome;
    const slots = FORMATIONS[team.formation];
    for (let i = 0; i < slots.length; i++) {
      // Атака — вправо: `u` вдоль поля, `v` поперёк.
      const dx = (px + 14 + slots[i].u * (PITCH_W_PX - 40)) | 0;
      const dy = (py + 10 + slots[i].v * (PITCH_H_PX - 20)) | 0;
      const colors = i === 0 ? team.data.kitKeeper : kit;
      ctx.fillStyle = UI_COLORS.black;
      ctx.fillRect(dx - 4, dy - 5, 9, 11);
      ctx.fillRect(dx - 5, dy - 4, 11, 9);
      ctx.fillStyle = colors.shirt;
      ctx.fillRect(dx - 3, dy - 4, 7, 9);
      ctx.fillRect(dx - 4, dy - 3, 9, 7);
      ctx.fillStyle = colors.pattern === 'plain' ? colors.shorts : colors.shirtAlt;
      ctx.fillRect(dx - 1, dy - 1, 3, 3);
    }
    ui.text.draw(ctx, team.data.shortName, px + 6, py + PITCH_H_PX - 12);
  }

  /** Зелёное поле с разметкой; атака — вправо. */
  private pitch(ctx: CanvasRenderingContext2D, x: number, y: number): void {
    ctx.fillStyle = UI_COLORS.black;
    ctx.fillRect(x - 2, y - 2, PITCH_W_PX + 4, PITCH_H_PX + 4);
    for (let i = 0; i < 10; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#1f7a3a' : '#248a42';
      ctx.fillRect(x + (i * PITCH_W_PX) / 10, y, PITCH_W_PX / 10, PITCH_H_PX);
    }
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    this.box(ctx, x + 4, y + 4, PITCH_W_PX - 8, PITCH_H_PX - 8);
    ctx.fillRect(x + PITCH_W_PX / 2, y + 4, 1, PITCH_H_PX - 8);
    this.box(ctx, x + PITCH_W_PX / 2 - 22, y + PITCH_H_PX / 2 - 22, 45, 45);
    this.box(ctx, x + 4, y + 45, 44, PITCH_H_PX - 90);
    this.box(ctx, x + PITCH_W_PX - 48, y + 45, 44, PITCH_H_PX - 90);
  }

  private box(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
    ctx.fillRect(x, y, w, 1);
    ctx.fillRect(x, y + h - 1, w, 1);
    ctx.fillRect(x, y, 1, h);
    ctx.fillRect(x + w - 1, y, 1, h);
  }

  private renderOptions(ctx: CanvasRenderingContext2D, m: MatchState): void {
    const { ui } = this;
    const w = 340;
    const x = (VIEW_W - w) >> 1;
    const y = 80;
    ui.drawPanel(ctx, x, y, w, TITLE_H + OPTIONS.length * ITEM_H + 12, 'MATCH OPTIONS');
    for (let i = 0; i < OPTIONS.length; i++) {
      const row = y + TITLE_H + 3 + i * ITEM_H;
      const selected = i === this.cursor;
      ui.drawMenuItem(ctx, x + 16, row, w - 32, OPTIONS[i], selected);
      if (selected) ui.drawCursor(ctx, x + 8, row);
      if (i === OPTIONS.length - 1) continue;
      const value = i === 0 ? (m.style === 'arcade' ? 'ARCADE' : 'SIMULATION')
        : i === 1 ? DIFFICULTY_LABEL[m.difficulty]
          : i === 2 ? WEATHER_LABEL[m.weather] : HALF_LABEL[m.rules.halfMinutes];
      ui.drawSelector(ctx, x + 232, row, 62, value, selected);
    }
  }

  private renderRules(ctx: CanvasRenderingContext2D, m: MatchState): void {
    const { ui } = this;
    const w = 280;
    const x = (VIEW_W - w) >> 1;
    const y = 68;
    ui.drawPanel(ctx, x, y, w, TITLE_H + RULES.length * ITEM_H + 12, 'RULES');
    for (let i = 0; i < RULES.length; i++) {
      const row = y + TITLE_H + 3 + i * ITEM_H;
      const selected = i === this.cursor;
      ui.drawMenuItem(ctx, x + 16, row, w - 32, RULES[i], selected);
      if (selected) ui.drawCursor(ctx, x + 8, row);
      if (i < TOGGLES.length) ui.drawBadge(ctx, x + w - 56, row, m.rules[TOGGLES[i]]);
    }
  }
}

function cycle<T>(list: readonly T[], value: T, step: 1 | -1): T {
  return list[(list.indexOf(value) + step + list.length) % list.length];
}
