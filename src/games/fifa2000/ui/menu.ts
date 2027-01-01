import type { ConsoleAudio } from '../../../console/audio';
import { AUDIO_HINTS, AudioPanel } from '../../../console/audioPanel';
import type { InputManager } from '../../../console/input';
import { type ButtonHint, MenuNav, type UiKit } from '../../../console/uiKit';
import { UI_BACK, UI_MOVE, UI_SELECT } from '../../../console/uiSounds';
import type { Camera } from '../render/camera';
import { DIFFICULTY_ORDER, HALF_MINUTES, TOGGLES, WEATHER_ORDER } from '../settings';
import type { MatchSim } from '../sim/match';
import type { MatchState, TeamState } from '../sim/matchState';
import type { Difficulty, HalfMinutes, TeamData, WeatherType } from '../types/contracts';
import { displayName } from '../data/names';
import type { MenuFrame } from './frame';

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
/** Пояснение к выбранному правилу, по две строки. */
const RULE_HELP: readonly (readonly [string, string])[] = [
  ['THE REFEREE FLAGS', 'OFFSIDE PLAYERS'],
  ['ILLEGAL TACKLES', 'ARE PUNISHED'],
  ['YELLOW AND RED', 'CARDS ARE SHOWN'],
  ['PLAYERS CAN BE', 'HURT AND REPLACED'],
  ['STAMINA DRAINS', 'OVER THE MATCH'],
  ['A DRAW GOES TO', 'EXTRA TIME'],
  ['FIRST GOAL IN EXTRA', 'TIME WINS'],
  ['RETURN TO THE', 'PAUSE MENU'],
];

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
const TITLES = {
  main: 'PAUSE', tactics: 'TEAM & TACTICS', options: 'GAME SETTINGS', rules: 'RULES', audio: 'AUDIO',
} as const;

type Screen = keyof typeof TITLES;

/** `changed` — настройки изменены, пора сохранить. */
export type MenuAction = 'none' | 'changed' | 'resume' | 'newMatch' | 'exit';

export class PauseMenu {
  private screen: Screen = 'main';
  private cursor = 0;
  /** Пункт главного окна, в который вернёт `B`. */
  private mainCursor = 0;
  private readonly nav = new MenuNav();
  private readonly panel: AudioPanel;
  /** Названия и номера стартового состава: считаются один раз на команду. */
  private readonly names = new Map<TeamData, string>();
  private readonly shirts: number[] = new Array<number>(11).fill(0);

  constructor(
    private readonly ui: UiKit,
    private readonly frame: MenuFrame,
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
    this.frame.draw(ctx, TITLES[this.screen]);
    switch (this.screen) {
      case 'main': this.renderMain(ctx, m); break;
      case 'tactics': this.renderTactics(ctx, m, camera); break;
      case 'options': this.renderOptions(ctx, m); break;
      case 'rules': this.renderRules(ctx, m); break;
      case 'audio': this.renderAudio(ctx); break;
    }
    const hints = this.screen === 'main' ? HINTS_MAIN : this.screen === 'audio' ? AUDIO_HINTS : HINTS_SUB;
    this.ui.drawButtonHints(ctx, hints, this.showKeys);
  }

  private renderMain(ctx: CanvasRenderingContext2D, m: MatchState): void {
    for (let i = 0; i < MAIN.length; i++) {
      this.ui.drawMenuItem(ctx, 70, 78 + i * 34, 220, MAIN[i], i === this.cursor);
    }
    this.matchCard(ctx, m, 310, 72);
  }

  /** Правый инфо-блок: счёт, команды и поле с расстановкой. */
  private matchCard(ctx: CanvasRenderingContext2D, m: MatchState, x: number, y: number): void {
    const { ui, frame } = this;
    const w = 304;
    ui.drawInset(ctx, x, y, w, 244);
    const cx = x + (w >> 1);
    for (let t = 0; t < 2; t++) {
      const data = m.teams[t].data;
      const left = t === 0 ? x + 10 : x + w - 24;
      frame.drawChip(ctx, t === 0 ? m.request.kits.home : m.request.kits.away, left, y + 9);
      if (t === 0) ui.item.draw(ctx, data.shortName, left + 18, y + 17);
      else ui.item.drawRight(ctx, data.shortName, left - 8, y + 17);
    }
    const home = ui.score.intWidth(m.homeScore);
    ui.score.drawInt(ctx, m.homeScore, cx - 18 - home, y + 10);
    ui.score.drawCentered(ctx, '-', cx, y + 10);
    ui.score.drawInt(ctx, m.awayScore, cx + 16, y + 10);

    const team = m.teams[m.humanTeam === 1 ? 1 : 0];
    const { kits } = m.request;
    const kit = team.side === 0 ? kits.home : kits.away;
    const keeper = team.side === 0 ? kits.homeKeeper : kits.awayKeeper;
    frame.drawPitch(ctx, x + 12, y + 44, w - 24, 170, team, kit, keeper, null);
    ui.dim.draw(ctx, 'FORMATION', x + 14, y + 224);
    ui.gold.draw(ctx, team.formation, x + 96, y + 223);
    const minute = Math.min(120, m.minute) | 0;
    const end = ui.gold.drawInt(ctx, minute, x + w - 40, y + 223);
    ui.gold.draw(ctx, "'", end, y + 223);
    ui.dim.drawRight(ctx, 'MINUTE', x + w - 48, y + 224);
  }

  private teamName(data: TeamData): string {
    let name = this.names.get(data);
    if (name === undefined) {
      name = displayName(data.name);
      this.names.set(data, name);
    }
    return name;
  }

  /** Номера игроков на поле — по их текущим местам. */
  private numbers(m: MatchState, team: TeamState): readonly number[] {
    const first = team === m.teams[0] ? 0 : 11;
    for (let i = 0; i < 11; i++) this.shirts[i] = m.players[first + i].data.number;
    return this.shirts;
  }

  private renderTactics(ctx: CanvasRenderingContext2D, m: MatchState, camera: Camera): void {
    const { ui, frame } = this;
    const team = m.teams[m.humanTeam === 1 ? 1 : 0];
    for (let i = 0; i < TACTICS.length; i++) {
      // Значение — под названием: колонка узкая.
      const row = 76 + i * 54;
      const selected = i === this.cursor;
      ui.drawMenuItem(ctx, 70, row, 200, TACTICS[i], selected);
      if (i === 0) ui.drawSelector(ctx, 170, row + 23, 80, team.formation, selected);
      else if (i === 1) ui.drawSelector(ctx, 170, row + 23, 80, camera.mode === 'iso' ? 'ISO FIFA 98' : 'SIDE TV', selected);
    }
    ui.drawInset(ctx, 70, 236, 200, 82);
    const { kits } = m.request;
    const kit = team.side === 0 ? kits.home : kits.away;
    const keeper = team.side === 0 ? kits.homeKeeper : kits.awayKeeper;
    frame.drawChip(ctx, kit, 80, 244);
    ui.item.draw(ctx, this.teamName(team.data), 102, 252);
    frame.drawCup(ctx, 80, 268);
    ui.dim.draw(ctx, 'STARTING XI', 138, 282);
    ui.gold.draw(ctx, team.formation, 138, 298);

    ui.drawInset(ctx, 290, 72, 324, 246);
    frame.drawPitch(ctx, 300, 82, 304, 226, team, kit, keeper, this.numbers(m, team));
  }

  private renderOptions(ctx: CanvasRenderingContext2D, m: MatchState): void {
    const { ui } = this;
    ui.drawInset(ctx, 68, 72, 332, 244);
    for (let i = 0; i < OPTIONS.length; i++) {
      const row = 88 + i * 46;
      const selected = i === this.cursor;
      ui.drawMenuItem(ctx, 76, row, 316, OPTIONS[i], selected);
      if (i === OPTIONS.length - 1) continue;
      const value = i === 0 ? (m.style === 'arcade' ? 'ARCADE' : 'SIMULATION')
        : i === 1 ? DIFFICULTY_LABEL[m.difficulty]
          : i === 2 ? WEATHER_LABEL[m.weather] : HALF_LABEL[m.rules.halfMinutes];
      ui.drawSelector(ctx, 310, row, 74, value, selected);
    }
    const team = m.teams[m.humanTeam === 1 ? 1 : 0];
    ui.drawInset(ctx, 414, 72, 200, 244);
    this.frame.drawCup(ctx, 490, 84);
    ui.item.drawCentered(ctx, 'EXHIBITION', 514, 140);
    const { kits } = m.request;
    const kit = team.side === 0 ? kits.home : kits.away;
    const keeper = team.side === 0 ? kits.homeKeeper : kits.awayKeeper;
    this.frame.drawPitch(ctx, 424, 160, 180, 120, team, kit, keeper, null);
    ui.gold.drawCentered(ctx, team.formation, 514, 292);
  }

  private renderRules(ctx: CanvasRenderingContext2D, m: MatchState): void {
    const { ui } = this;
    ui.drawInset(ctx, 68, 68, 332, 254);
    for (let i = 0; i < RULES.length; i++) {
      const row = 74 + i * 30;
      ui.drawMenuItem(ctx, 76, row, 316, RULES[i], i === this.cursor);
      if (i < TOGGLES.length) ui.drawBadge(ctx, 336, row, m.rules[TOGGLES[i]]);
    }
    ui.drawInset(ctx, 414, 68, 200, 254);
    this.frame.drawCup(ctx, 490, 100);
    ui.gold.drawCentered(ctx, RULES[this.cursor], 514, 180);
    ui.small.drawCentered(ctx, RULE_HELP[this.cursor][0], 514, 210);
    ui.small.drawCentered(ctx, RULE_HELP[this.cursor][1], 514, 228);
  }

  private renderAudio(ctx: CanvasRenderingContext2D): void {
    const { ui } = this;
    ui.drawInset(ctx, 68, 72, 332, 244);
    this.panel.render(ctx, 76, 88, 316, 46);
    ui.drawInset(ctx, 414, 72, 200, 244);
    this.frame.drawCup(ctx, 490, 116);
    ui.gold.drawCentered(ctx, 'STADIUM SOUND', 514, 196);
    ui.small.drawCentered(ctx, 'CROWD, BALL AND', 514, 226);
    ui.small.drawCentered(ctx, 'REFEREE WHISTLE', 514, 244);
  }
}

function cycle<T>(list: readonly T[], value: T, step: 1 | -1): T {
  return list[(list.indexOf(value) + step + list.length) % list.length];
}
