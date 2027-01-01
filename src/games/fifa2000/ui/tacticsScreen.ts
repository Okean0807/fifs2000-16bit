/**
 * `TEAM & TACTICS` на паузе: игроки на поле и на скамейке со стаминой, карточками и травмами,
 * перестановки и замены в два нажатия, схема и камера. Замены проверяет `sim`.
 */
import type { ConsoleAudio } from '../../../console/audio';
import type { InputManager } from '../../../console/input';
import type { ButtonHint, MenuNav, UiKit } from '../../../console/uiKit';
import { UI_BACK, UI_MOVE, UI_SELECT } from '../../../console/uiSounds';
import type { Camera } from '../render/camera';
import { drawCard } from '../render/matchRenderer';
import type { MatchSim } from '../sim/match';
import type { MatchState } from '../sim/matchState';
import { type SubResult, subsLeft } from '../sim/substitutions';
import type { MenuFrame } from './frame';

export const TACTICS_HINTS: readonly ButtonHint[] = [
  { button: 'D', key: 'WASD', label: 'SELECT / CHANGE' },
  { button: 'C', key: 'L', label: 'SWAP / SUB' },
  { button: 'B', key: 'K', label: 'BACK' },
];

const ROW_H = 13;
const LIST_Y = 78;
/** Строки курсора: схема, камера, дальше игроки. */
const R_FORMATION = 0;
const R_CAMERA = 1;
const R_PLAYERS = 2;
const MAX_ROWS = 18;
const MESSAGE_TIME = 2.5;

const MESSAGES: Readonly<Record<SubResult, string>> = {
  ok: '', noSubs: 'NO SUBS LEFT', sentOff: 'SENT OFF: NO CHANGE', notAvailable: 'PLAYER NOT AVAILABLE',
  closed: 'NO CHANGES NOW',
};

export class TacticsScreen {
  private cursor = R_FORMATION;
  /** Строка списка первого выбранного или −1. */
  private marked = -1;
  private message = '';
  private messageTicks = 0;
  /** Id заявки (`squad`) по строкам: 11 мест на поле, затем все остальные этой команды. */
  private readonly rows = new Int16Array(MAX_ROWS);
  private count = 0;
  private empty = 0;
  private readonly numbers: number[] = new Array<number>(11).fill(0);

  constructor(
    private readonly ui: UiKit, private readonly frame: MenuFrame, private readonly audio: ConsoleAudio,
  ) {}

  open(m: MatchState): void {
    this.cursor = R_FORMATION;
    this.marked = -1;
    this.messageTicks = 0;
    this.refresh(m);
    // Травмированный сразу под курсором.
    for (let i = 0; i < 11; i++) {
      const p = m.players[side(m) * 11 + i];
      if (p.injured && !p.sentOff) {
        this.cursor = R_PLAYERS + i;
        break;
      }
    }
  }

  /** `back` — закрыть, `changed` — настройки или состав изменены. */
  update(input: InputManager, nav: MenuNav, sim: MatchSim, camera: Camera): 'none' | 'changed' | 'back' {
    const m = sim.state;
    if (this.messageTicks > 0) this.messageTicks--;
    this.refresh(m);
    const press = input.A.justPressed || input.C.justPressed;
    if (input.B.justPressed) {
      this.audio.ui(UI_BACK);
      if (this.marked < 0) return 'back';
      this.marked = -1;
      return 'none';
    }
    const count = R_PLAYERS + this.count;
    if (nav.stepY !== 0) {
      this.cursor = (this.cursor + nav.stepY + count) % count;
      this.audio.ui(UI_MOVE);
      return 'none';
    }
    const step = nav.stepX !== 0 ? nav.stepX : press ? 1 : 0;
    if (this.cursor < R_PLAYERS) {
      if (step === 0) return 'none';
      this.audio.ui(UI_SELECT);
      if (this.cursor === R_FORMATION) sim.cycleFormation(step > 0 ? 1 : -1);
      else camera.toggle();
      return 'changed';
    }
    if (!press) return 'none';
    const row = this.cursor - R_PLAYERS;
    this.audio.ui(UI_SELECT);
    if (this.marked < 0) {
      this.marked = row;
      return 'none';
    }
    const first = this.marked;
    this.marked = -1;
    // Двое со скамейки: просто переносим отметку.
    if (first >= 11 && row >= 11) {
      this.marked = row;
      return 'none';
    }
    if (first === row) return 'none';
    const base = side(m) * 11;
    const result = first < 11 && row < 11
      ? sim.swapPositions(base + first, base + row)
      : sim.substitute(base + Math.min(first, row), this.rows[Math.max(first, row)]);
    this.message = MESSAGES[result];
    this.messageTicks = result === 'ok' ? 0 : MESSAGE_TIME * 60;
    if (result !== 'ok') this.audio.ui(UI_BACK);
    this.refresh(m);
    return result === 'ok' ? 'changed' : 'none';
  }

  /** Перечитывает, кто где: 11 мест, затем скамейка, заменённые и удалённые. */
  private refresh(m: MatchState): void {
    const team = side(m);
    this.empty = 0;
    for (let i = 0; i < 11; i++) {
      const p = m.players[team * 11 + i];
      this.rows[i] = p.squadIndex;
      this.numbers[i] = p.data.number;
      if (p.sentOff) this.empty |= 1 << i;
    }
    this.count = 11;
    for (let status = 0; status < 4; status++) {
      if (status === 1) continue;
      for (let s = 0; s < m.squad.length && this.count < MAX_ROWS; s++) {
        if (m.sideOfSquad(s) === team && m.squadStatus[s] === status) this.rows[this.count++] = s;
      }
    }
  }

  render(ctx: CanvasRenderingContext2D, sim: MatchSim, camera: Camera): void {
    const { ui } = this;
    const m = sim.state;
    const team = side(m);
    ui.drawInset(ctx, 62, 62, 336, 266);
    ui.dim.draw(ctx, 'PLAYER', 138, 66);
    ui.dim.draw(ctx, 'STAMINA', 270, 66);
    for (let i = 0; i < this.count; i++) {
      // Между стартом и скамейкой — зазор с чертой.
      const y = LIST_Y + i * ROW_H + (i >= 11 ? 5 : 0);
      const selected = this.cursor === R_PLAYERS + i;
      if (selected) ui.drawCapsule(ctx, 64, y - 3, 332, 14, true);
      if (i === this.marked) {
        ctx.fillStyle = '#a4ff70';
        ctx.fillRect(66, y - 1, 4, 9);
      }
      if (i === 11) {
        ctx.fillStyle = '#52707c';
        ctx.fillRect(70, y - 5, 320, 1);
      }
      this.renderRow(ctx, m, i, y);
    }

    const panel = 404;
    ui.drawInset(ctx, panel, 62, 218, 266);
    const left = subsLeft(m, team);
    ui.gold.draw(ctx, 'SUBS LEFT:', panel + 42, 70);
    ui.gold.drawInt(ctx, left, panel + 166, 70);
    for (let i = R_FORMATION; i <= R_CAMERA; i++) {
      const y = 90 + i * 40;
      const selected = this.cursor === i;
      ui.drawMenuItem(ctx, panel + 8, y - 4, 202, i === R_FORMATION ? 'FORMATION' : 'CAMERA', selected);
      const value = i === R_FORMATION ? m.teams[team].formation : camera.mode === 'iso' ? 'ISO FIFA 98' : 'SIDE TV';
      ui.drawSelector(ctx, panel + 109, y + 17, 80, value, selected);
    }
    const { kits } = m.request;
    const highlight = this.cursor >= R_PLAYERS && this.cursor < R_PLAYERS + 11 ? this.cursor - R_PLAYERS : -1;
    this.frame.drawPitch(
      ctx, panel + 12, 178, 194, 128, m.teams[team].formation, team === 0 ? kits.home : kits.away,
      team === 0 ? kits.homeKeeper : kits.awayKeeper, this.numbers, highlight, this.empty,
    );
    if (this.messageTicks > 0) ui.smallGold.drawCentered(ctx, this.message, panel + 109, 312);
  }

  private renderRow(ctx: CanvasRenderingContext2D, m: MatchState, i: number, y: number): void {
    const { ui } = this;
    const s = this.rows[i];
    const data = m.squad[s];
    const onPitch = i < 11;
    const p = onPitch ? m.players[side(m) * 11 + i] : null;
    const status = m.squadStatus[s];
    // Место удалённого пустует.
    if (p?.sentOff) {
      if (status === 3) drawCard(ctx, 106, y - 1, 2);
      ui.dim.draw(ctx, status === 3 ? data.shortName : 'EMPTY SLOT', 138, y);
      ui.smallGold.draw(ctx, status === 3 ? 'SENT OFF' : '', 270, y);
      return;
    }
    const font = i === this.marked ? ui.smallLime : onPitch ? ui.small : ui.dim;
    ui.dim.draw(ctx, data.position, 74, y);
    ui.smallGold.drawInt(ctx, data.number, 112, y);
    font.draw(ctx, data.shortName, 138, y);
    // Не своё место: полевой в воротах или чужое амплуа.
    if (p && p.role !== data.position) ui.smallGold.draw(ctx, '!', 258, y);
    if (status === 3) drawCard(ctx, 246, y - 1, 2);
    else if (m.squadYellow[s] > 0) drawCard(ctx, 246, y - 1, 1);
    if (p?.injured) ui.smallGold.draw(ctx, 'INJ', 362, y);
    if (status === 2) ui.dim.draw(ctx, 'SUBBED', 270, y);
    else if (status === 3) ui.dim.draw(ctx, 'SENT OFF', 270, y);
    else {
      const stamina = p ? p.stamina : 1;
      ctx.fillStyle = '#0a0c18';
      ctx.fillRect(270, y, 82, 7);
      ctx.fillStyle = stamina > 0.6 ? '#58d858' : stamina > 0.3 ? '#ffd23c' : '#f04030';
      ctx.fillRect(271, y + 1, (stamina * 80) | 0, 5);
    }
  }
}

function side(m: MatchState): 0 | 1 {
  return m.humanTeam === 1 ? 1 : 0;
}
