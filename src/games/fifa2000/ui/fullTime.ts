import type { ConsoleAudio } from '../../../console/audio';
import type { InputManager } from '../../../console/input';
import { type ButtonHint, MenuNav, type UiKit } from '../../../console/uiKit';
import { UI_MOVE, UI_SELECT } from '../../../console/uiSounds';
import { VIEW_W } from '../core/constants';
import { drawCard } from '../render/matchRenderer';
import { EVENT_CARD, EVENT_GOAL, EVENT_SUB } from '../sim/eventLog';
import { type MatchState, SHOT_OWN_GOAL, SHOT_PENALTY } from '../sim/matchState';
import type { TeamData } from '../types/contracts';
import { displayName } from '../data/names';
import type { MenuFrame } from './frame';

/** Экран после финального свистка: табло, авторы голов и удаления, выбор дальше. */

/** Кнопки молчат, пока игрок не отпустил удар, с которым закончился матч, с. */
const LOCK = 1;
/** Место под название в табло. */
const NAME_W = 162;
const MAX_ROWS = 8;
const ROW_H = 15;
const COLUMN_W = 268;
const LIST_Y = 156;
const BUTTON_W = 180;
const BUTTON_H = 28;
const BUTTON_Y = 296;
const BUTTONS = ['REMATCH', 'TEAM SELECT', 'MAIN MENU'] as const;
const ACTIONS = ['newMatch', 'teamSelect', 'mainMenu'] as const;
const HINTS: readonly ButtonHint[] = [
  { button: 'D', key: 'AD', label: 'SELECT' },
  { button: 'C', key: 'L', label: 'OK' },
];

export type FullTimeAction = 'none' | (typeof ACTIONS)[number];

export class FullTimeScreen {
  private cursor = 0;
  private time = 0;
  private readonly nav = new MenuNav();
  private readonly names = new Map<TeamData, string>();

  constructor(
    private readonly ui: UiKit,
    private readonly frame: MenuFrame,
    private readonly audio: ConsoleAudio,
    private readonly showKeys: boolean,
  ) {}

  reset(): void {
    this.cursor = 0;
    this.time = 0;
  }

  update(dt: number, input: InputManager): FullTimeAction {
    this.time += dt;
    const { nav } = this;
    nav.update(input);
    const step = nav.stepX !== 0 ? nav.stepX : nav.stepY;
    if (step !== 0) {
      this.cursor = (this.cursor + step + BUTTONS.length) % BUTTONS.length;
      this.audio.ui(UI_MOVE);
    }
    if (this.time < LOCK) return 'none';
    if (!(input.A.justPressed || input.C.justPressed || input.start.justPressed)) return 'none';
    this.audio.ui(UI_SELECT);
    return ACTIONS[this.cursor];
  }

  render(ctx: CanvasRenderingContext2D, m: MatchState): void {
    const { ui } = this;
    this.frame.draw(ctx, m.notice);
    this.scoreboard(ctx, m);
    if (m.request.mode === 'penalties') this.kicks(ctx, m);
    else this.events(ctx, m);
    for (let i = 0; i < BUTTONS.length; i++) {
      const x = 60 + i * (BUTTON_W + 12);
      const selected = i === this.cursor;
      ui.drawCapsule(ctx, x, BUTTON_Y, BUTTON_W, BUTTON_H, selected);
      (selected ? ui.lime : ui.item).drawCentered(ctx, BUTTONS[i], x + BUTTON_W / 2, BUTTON_Y + 9);
    }
    ui.drawButtonHints(ctx, HINTS, this.showKeys);
  }

  private teamName(data: TeamData): string {
    let name = this.names.get(data);
    if (name === undefined) {
      name = displayName(data.name);
      this.names.set(data, name);
    }
    return name;
  }

  private scoreboard(ctx: CanvasRenderingContext2D, m: MatchState): void {
    const { ui } = this;
    const cx = WIN_CENTER;
    ui.drawInset(ctx, 70, 68, 544, 66);
    for (let t = 0; t < 2; t++) {
      const data = m.teams[t].data;
      const chip = t === 0 ? 82 : 582;
      this.frame.drawChip(ctx, t === 0 ? m.request.kits.home : m.request.kits.away, chip, 80, true);
      const name = this.teamName(data);
      // Длинное название мельче, иначе заезжает под счёт.
      const font = ui.item.width(name) > NAME_W ? ui.small : ui.item;
      if (t === 0) font.draw(ctx, name, chip + 28, 96);
      else font.drawRight(ctx, name, chip - 12, 96);
    }
    ui.drawCapsule(ctx, cx - 70, 76, 140, 44, false);
    const shootout = m.request.mode === 'penalties';
    const homeScore = shootout ? m.homePens : m.homeScore;
    const awayScore = shootout ? m.awayPens : m.awayScore;
    const home = ui.score.intWidth(homeScore);
    ui.score.drawInt(ctx, homeScore, cx - 18 - home, 86);
    ui.score.drawCentered(ctx, '-', cx, 86);
    ui.score.drawInt(ctx, awayScore, cx + 16, 86);
    const note = 123;
    if (shootout) {
      ui.small.drawCentered(ctx, 'PENALTY SHOOTOUT', cx, note);
    } else if (m.decidedBy === 'penalties') {
      ui.small.draw(ctx, 'PENALTIES', cx - 52, note);
      const end = ui.gold.drawInt(ctx, m.homePens, cx + 20, note - 1);
      ui.gold.drawInt(ctx, m.awayPens, ui.gold.draw(ctx, '-', end + 2, note - 1) + 2, note - 1);
    } else if (m.decidedBy !== 'regular') {
      ui.small.drawCentered(ctx, m.decidedBy === 'goldenGoal' ? 'GOLDEN GOAL' : 'AFTER EXTRA TIME', cx, note);
    }
  }

  /** Серия: все удары каждой стороны по порядку. */
  private kicks(ctx: CanvasRenderingContext2D, m: MatchState): void {
    const { ui } = this;
    ui.drawInset(ctx, 70, LIST_Y - 12, 544, 144);
    for (let t = 0; t < 2; t++) {
      const y = LIST_Y + 14 + t * 40;
      ui.item.draw(ctx, m.teams[t].data.shortName, 100, y);
      const offset = t === m.shootoutFirst ? 0 : 1;
      let shown = 0;
      for (let i = offset; i < m.shootoutCount && i < m.shootoutKicks.length; i += 2, shown++) {
        // Длинная серия уплотняется в два ряда по шестнадцать.
        ctx.fillStyle = m.shootoutKicks[i] === 1 ? '#58d858' : '#f04030';
        ctx.fillRect(160 + (shown % 16) * 27, y - 2 + ((shown / 16) | 0) * 14, 18, 12);
      }
    }
    this.frame.drawCup(ctx, cxCup, LIST_Y + 86);
  }

  /** Голы с минутами и удаления в двух колонках по командам. */
  private events(ctx: CanvasRenderingContext2D, m: MatchState): void {
    const { ui } = this;
    const log = m.log;
    let home = 0;
    let away = 0;
    ui.drawInset(ctx, 70, LIST_Y - 12, COLUMN_W, 144);
    ui.drawInset(ctx, 346, LIST_Y - 12, COLUMN_W, 144);
    for (let i = 0; i < log.count; i++) {
      const kind = log.kind[i];
      const red = kind === EVENT_CARD && log.detail[i] > 0;
      if (kind !== EVENT_GOAL && !red) continue;
      const row = log.side[i] === 0 ? home++ : away++;
      if (row >= MAX_ROWS) continue;
      const x = log.side[i] === 0 ? 86 : 362;
      const y = LIST_Y - 3 + row * ROW_H;
      ui.gold.draw(ctx, "'", ui.gold.drawInt(ctx, log.minute[i], x, y), y);
      if (red) drawCard(ctx, x + 30, y - 1, 2);
      const name = m.squad[log.player[i]].shortName;
      const end = ui.item.draw(ctx, name, x + 46, y) + 6;
      if (kind !== EVENT_GOAL) continue;
      if (log.detail[i] === SHOT_OWN_GOAL) ui.dim.draw(ctx, 'OG', end, y + 1);
      else if (log.detail[i] === SHOT_PENALTY) ui.dim.draw(ctx, 'PEN', end, y + 1);
    }
    // Замены — под голами и удалениями: вышедший зелёным, ушедший серым.
    for (let i = 0; i < log.count; i++) {
      if (log.kind[i] !== EVENT_SUB) continue;
      const row = log.side[i] === 0 ? home++ : away++;
      if (row >= MAX_ROWS) continue;
      const x = log.side[i] === 0 ? 86 : 362;
      const y = LIST_Y - 3 + row * ROW_H;
      ui.dim.draw(ctx, "'", ui.dim.drawInt(ctx, log.minute[i], x, y), y);
      const end = ui.smallLime.draw(ctx, m.squad[log.player[i]].shortName, x + 34, y) + 6;
      ui.dim.draw(ctx, m.squad[log.other[i]].shortName, ui.dim.draw(ctx, 'FOR', end, y) + 5, y);
    }
    this.columnFooter(ctx, home, 70);
    this.columnFooter(ctx, away, 346);
  }

  /** Пустая колонка — с кубком, переполненная — с числом не влезших. */
  private columnFooter(ctx: CanvasRenderingContext2D, rows: number, x: number): void {
    const { ui } = this;
    if (rows === 0) {
      this.frame.drawCup(ctx, x + COLUMN_W / 2 - 24, LIST_Y + 22);
      ui.dim.drawCentered(ctx, 'NO GOALS', x + COLUMN_W / 2, LIST_Y + 84);
    } else if (rows > MAX_ROWS) {
      const y = LIST_Y - 3 + MAX_ROWS * ROW_H;
      const end = ui.dim.draw(ctx, '+', x + 62, y);
      ui.dim.draw(ctx, 'MORE', ui.dim.drawInt(ctx, rows - MAX_ROWS, end, y) + 6, y);
    }
  }
}

const WIN_CENTER = (VIEW_W >> 1) + 22;
const cxCup = WIN_CENTER - 24;
