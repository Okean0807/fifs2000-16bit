import type { ConsoleAudio } from '../../../console/audio';
import { AUDIO_HINTS, AudioPanel } from '../../../console/audioPanel';
import type { InputManager } from '../../../console/input';
import { type ButtonHint, MenuNav, type UiKit } from '../../../console/uiKit';
import { UI_BACK, UI_MOVE, UI_SELECT } from '../../../console/uiSounds';
import type { Camera } from '../render/camera';
import type { MatchSim } from '../sim/match';
import type { MatchState, TeamState } from '../sim/matchState';
import type { TeamData } from '../types/contracts';
import { displayName } from '../data/names';
import type { MenuFrame } from './frame';
import {
  changeOption, OPTIONS, renderAudio, renderOptions, renderRules, RULES, toggleRule,
} from './settingsPanels';

/** Меню паузы: главное окно и подменю. Настройки действуют сразу и переходят в следующий матч. */

const MAIN = ['RESUME MATCH', 'TEAM & TACTICS', 'MATCH OPTIONS', 'RULES', 'AUDIO', 'REMATCH', 'MAIN MENU', 'EXIT TO CONSOLE'] as const;
const M_RESUME = 0;
const M_TACTICS = 1;
const M_OPTIONS = 2;
const M_RULES = 3;
const M_AUDIO = 4;
const M_NEW = 5;
const M_MENU = 6;
const M_EXIT = 7;

const TACTICS = ['FORMATION', 'CAMERA', 'BACK'] as const;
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
export type MenuAction = 'none' | 'changed' | 'resume' | 'newMatch' | 'mainMenu' | 'exit';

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
      case M_MENU: return 'mainMenu';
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
    if (this.screen === 'rules') toggleRule(m, this.cursor);
    else changeOption(m, this.cursor, step);
    m.applySettings();
  }

  render(ctx: CanvasRenderingContext2D, sim: MatchSim, camera: Camera): void {
    const m = sim.state;
    this.frame.draw(ctx, TITLES[this.screen]);
    switch (this.screen) {
      case 'main': this.renderMain(ctx, m); break;
      case 'tactics': this.renderTactics(ctx, m, camera); break;
      case 'options': this.renderOptionsScreen(ctx, m); break;
      case 'rules': renderRules(ctx, this.ui, this.frame, m, this.cursor); break;
      case 'audio': renderAudio(ctx, this.ui, this.frame, this.panel); break;
    }
    const hints = this.screen === 'main' ? HINTS_MAIN : this.screen === 'audio' ? AUDIO_HINTS : HINTS_SUB;
    this.ui.drawButtonHints(ctx, hints, this.showKeys);
  }

  private renderMain(ctx: CanvasRenderingContext2D, m: MatchState): void {
    for (let i = 0; i < MAIN.length; i++) {
      this.ui.drawMenuItem(ctx, 70, 72 + i * 31, 220, MAIN[i], i === this.cursor);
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

  private renderOptionsScreen(ctx: CanvasRenderingContext2D, m: MatchState): void {
    const { ui } = this;
    renderOptions(ctx, ui, m, this.cursor);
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
}
