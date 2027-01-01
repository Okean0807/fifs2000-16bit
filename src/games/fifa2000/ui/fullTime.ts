import type { ConsoleAudio } from '../../../console/audio';
import type { InputManager } from '../../../console/input';
import { type ButtonHint, ITEM_H, MenuNav, TITLE_H, UI_COLORS, type UiKit } from '../../../console/uiKit';
import { UI_MOVE, UI_SELECT } from '../../../console/uiSounds';
import { VIEW_H, VIEW_W } from '../core/constants';
import { drawCard } from '../render/matchRenderer';
import { EVENT_CARD, EVENT_GOAL } from '../sim/eventLog';
import { type MatchState, SHOT_OWN_GOAL, SHOT_PENALTY } from '../sim/matchState';

/** Экран после финального свистка: табло, авторы голов и удаления, выбор дальше. */

/** Кнопки молчат, пока игрок не отпустил удар, с которым закончился матч, с. */
const LOCK = 1;
const MAX_ROWS = 9;
const ROW_H = 14;
const PANEL_X = 60;
const PANEL_Y = 14;
const PANEL_W = 520;
const PANEL_H = 318;
const BUTTON_W = 180;
const BUTTON_Y = 300;
const BUTTONS = ['NEW MATCH', 'EXIT TO CONSOLE'] as const;
const HINTS: readonly ButtonHint[] = [
  { button: 'D', key: 'AD', label: 'SELECT' },
  { button: 'C', key: 'L', label: 'OK' },
];

export type FullTimeAction = 'none' | 'newMatch' | 'exit';

export class FullTimeScreen {
  private cursor = 0;
  private time = 0;
  private readonly nav = new MenuNav();

  constructor(
    private readonly ui: UiKit,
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
      this.cursor = step > 0 ? 1 : 0;
      this.audio.ui(UI_MOVE);
    }
    if (this.time < LOCK) return 'none';
    if (!(input.A.justPressed || input.C.justPressed || input.start.justPressed)) return 'none';
    this.audio.ui(UI_SELECT);
    return this.cursor === 0 ? 'newMatch' : 'exit';
  }

  render(ctx: CanvasRenderingContext2D, m: MatchState): void {
    const { ui } = this;
    ctx.fillStyle = 'rgba(5,9,28,0.75)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    ui.drawPanel(ctx, PANEL_X, PANEL_Y, PANEL_W, PANEL_H, m.notice);
    this.scoreboard(ctx, m);
    this.events(ctx, m);
    for (let i = 0; i < BUTTONS.length; i++) {
      const x = VIEW_W / 2 - BUTTON_W - 10 + i * (BUTTON_W + 20);
      const selected = i === this.cursor;
      ui.drawPanel(ctx, x - 5, BUTTON_Y - 5, BUTTON_W + 10, ITEM_H + 7);
      ui.drawMenuItem(ctx, x, BUTTON_Y - 1, BUTTON_W, BUTTONS[i], selected);
      if (selected) ui.drawCursor(ctx, x - 14, BUTTON_Y - 1);
    }
    ui.drawButtonHints(ctx, HINTS, this.showKeys);
  }

  private scoreboard(ctx: CanvasRenderingContext2D, m: MatchState): void {
    const { ui } = this;
    const y = PANEL_Y + TITLE_H + 6;
    const cx = VIEW_W / 2;
    ui.drawPanel(ctx, PANEL_X + 16, y, PANEL_W - 32, 52);
    for (let t = 0; t < 2; t++) {
      const data = m.teams[t].data;
      const kit = data.kitHome;
      const chip = t === 0 ? PANEL_X + 30 : PANEL_X + PANEL_W - 46;
      ctx.fillStyle = kit.shirt;
      ctx.fillRect(chip, y + 12, 16, 28);
      ctx.fillStyle = kit.pattern === 'plain' ? kit.shorts : kit.shirtAlt;
      ctx.fillRect(chip + 8, y + 12, 8, 28);
      ui.text.draw(ctx, data.shortName, t === 0 ? chip + 28 : chip - 66, y + 17, 3);
    }
    ctx.fillStyle = UI_COLORS.black;
    ctx.fillRect(cx - 70, y + 8, 140, 36);
    ui.gold.drawInt(ctx, m.homeScore, cx - (m.homeScore > 9 ? 60 : 42), y + 12, 1, 4);
    ui.gold.draw(ctx, '-', cx - 11, y + 12, 4);
    ui.gold.drawInt(ctx, m.awayScore, cx + 22, y + 12, 1, 4);
    const note = y + 56;
    if (m.decidedBy === 'penalties') {
      ui.text.draw(ctx, 'PENALTIES', cx - 55, note);
      ui.gold.drawInt(ctx, m.homePens, cx + 9, note);
      ui.gold.draw(ctx, '-', cx + 21, note);
      ui.gold.drawInt(ctx, m.awayPens, cx + 33, note);
    } else if (m.decidedBy !== 'regular') {
      ui.text.drawCentered(ctx, m.decidedBy === 'goldenGoal' ? 'GOLDEN GOAL' : 'AFTER EXTRA TIME', cx, note);
    }
  }

  /** Голы с минутами и удаления в двух колонках по командам. */
  private events(ctx: CanvasRenderingContext2D, m: MatchState): void {
    const { ui } = this;
    const log = m.log;
    let home = 0;
    let away = 0;
    for (let i = 0; i < log.count; i++) {
      const kind = log.kind[i];
      const red = kind === EVENT_CARD && log.detail[i] > 0;
      if (kind !== EVENT_GOAL && !red) continue;
      const row = log.side[i] === 0 ? home++ : away++;
      if (row >= MAX_ROWS) continue;
      const x = log.side[i] === 0 ? PANEL_X + 36 : VIEW_W / 2 + 40;
      const y = 150 + row * ROW_H;
      let end = ui.gold.drawInt(ctx, log.minute[i], x, y);
      ui.gold.draw(ctx, "'", end, y);
      if (red) drawCard(ctx, x + 24, y - 2, 2);
      const name = m.squad[log.player[i]].shortName;
      ui.text.draw(ctx, name, x + 38, y);
      if (kind !== EVENT_GOAL) continue;
      end = x + 44 + name.length * 6;
      if (log.detail[i] === SHOT_OWN_GOAL) ui.dim.draw(ctx, 'OG', end, y);
      else if (log.detail[i] === SHOT_PENALTY) ui.dim.draw(ctx, 'PEN', end, y);
    }
    // Не влезшие в колонку — числом.
    if (home > MAX_ROWS) ui.dim.drawInt(ctx, home - MAX_ROWS, PANEL_X + 74, 150 + MAX_ROWS * ROW_H);
    if (away > MAX_ROWS) ui.dim.drawInt(ctx, away - MAX_ROWS, VIEW_W / 2 + 78, 150 + MAX_ROWS * ROW_H);
    if (home > MAX_ROWS) ui.dim.draw(ctx, 'MORE +', PANEL_X + 36, 150 + MAX_ROWS * ROW_H);
    if (away > MAX_ROWS) ui.dim.draw(ctx, 'MORE +', VIEW_W / 2 + 40, 150 + MAX_ROWS * ROW_H);
  }
}
