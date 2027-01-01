/**
 * `TEAM MANAGEMENT` до матча: старт, скамейка и резерв слева, расстановка и шкалы справа.
 * Два нажатия меняют любых двух игроков местами. Строки и оценки пересчитываются по нажатию.
 */
import type { ConsoleAudio } from '../../../console/audio';
import type { InputManager } from '../../../console/input';
import { type ButtonHint, type MenuNav, type UiKit } from '../../../console/uiKit';
import { UI_BACK, UI_MOVE, UI_SELECT } from '../../../console/uiSounds';
import { BENCH, type TeamSetup } from '../data/exhibition';
import { arrange, lineupRatings, overallAt } from '../data/lineup';
import { displayName } from '../data/names';
import { playerOverall } from '../data/ratings';
import { FORMATION_CYCLE, FORMATIONS } from '../sim/formations';
import type { Formation, KitColors, PlayerData, TeamData, TeamRatings } from '../types/contracts';
import type { MenuFrame } from './frame';

export const MANAGEMENT_HINTS: readonly ButtonHint[] = [
  { button: 'D', key: 'WASD', label: 'PICK / SHAPE' },
  { button: 'C', key: 'L', label: 'SWAP' },
  { button: 'B', key: 'K', label: 'BACK' },
  { button: 'X', key: 'U', label: 'RESET' },
  { button: 'Y', key: 'I', label: 'SIDE' },
];

const VISIBLE = 14;
const ROW_H = 16;
const LIST_Y = 92;
const STAT_LABELS = ['ATT', 'MID', 'DEF', 'OVR'] as const;

interface Row {
  tag: string;
  position: string;
  number: number;
  name: string;
  overall: number;
  misfit: boolean;
}

/** Заявка одной команды, которую правит игрок. */
export class TeamPlan {
  formation: Formation;
  order: PlayerData[];
  readonly rows: Row[] = [];
  readonly numbers: number[] = new Array<number>(11).fill(0);
  ratings!: TeamRatings;
  readonly title: string;

  constructor(readonly team: TeamData) {
    this.formation = team.defaultFormation;
    this.order = team.players.slice();
    this.title = displayName(team.name);
    this.refresh();
  }

  get setup(): TeamSetup {
    return { formation: this.formation, order: this.order.map((p) => p.id) };
  }

  reset(): void {
    this.formation = this.team.defaultFormation;
    this.order = this.team.players.slice();
    this.refresh();
  }

  cycle(step: 1 | -1): void {
    const count = FORMATION_CYCLE.length;
    const at = FORMATION_CYCLE.indexOf(this.formation);
    this.formation = FORMATION_CYCLE[(at + step + count) % count];
    arrange(this.order, this.formation);
    this.refresh();
  }

  swap(a: number, b: number): void {
    const first = this.order[a];
    this.order[a] = this.order[b];
    this.order[b] = first;
    this.refresh();
  }

  private refresh(): void {
    const slots = FORMATIONS[this.formation];
    for (let i = 0; i < this.order.length; i++) {
      const p = this.order[i];
      const starter = i < 11;
      this.rows[i] = {
        tag: starter ? 'XI' : i < 11 + BENCH ? 'SUB' : 'RES',
        position: p.position,
        number: p.number,
        name: p.shortName,
        overall: starter ? overallAt(p, slots[i].role) : playerOverall(p),
        misfit: starter && p.position !== slots[i].role,
      };
      if (starter) this.numbers[i] = p.number;
    }
    this.ratings = lineupRatings(this.order, this.formation);
  }
}

export class TeamManagement {
  /** −1 — строка схемы. */
  private cursor = 0;
  private marked = -1;
  private scroll = 0;

  constructor(
    private readonly ui: UiKit, private readonly frame: MenuFrame, private readonly audio: ConsoleAudio,
  ) {}

  open(): void {
    this.cursor = this.scroll = 0;
    this.marked = -1;
  }

  /** Возвращает `true`, когда экран пора закрыть. `plan === null`, пока состав грузится. */
  update(input: InputManager, nav: MenuNav, stepX: number, plan: TeamPlan | null): boolean {
    const press = input.A.justPressed || input.C.justPressed;
    if (input.B.justPressed) {
      this.audio.ui(UI_BACK);
      if (this.marked < 0) return true;
      this.marked = -1;
      return false;
    }
    if (input.Z.justPressed || input.start.justPressed) {
      this.audio.ui(UI_BACK);
      return true;
    }
    if (!plan) return false;
    const count = plan.rows.length;
    if (nav.stepY !== 0) {
      this.cursor = ((this.cursor + 1 + nav.stepY + count + 1) % (count + 1)) - 1;
      this.audio.ui(UI_MOVE);
    } else if (stepX !== 0 || (press && this.cursor < 0)) {
      plan.cycle(stepX < 0 ? -1 : 1);
      this.marked = -1;
      this.audio.ui(UI_SELECT);
    } else if (input.X.justPressed) {
      plan.reset();
      this.marked = -1;
      this.audio.ui(UI_SELECT);
    } else if (press) {
      this.audio.ui(UI_SELECT);
      if (this.marked < 0) this.marked = this.cursor;
      else {
        if (this.marked !== this.cursor) plan.swap(this.marked, this.cursor);
        this.marked = -1;
      }
    }
    if (this.cursor >= 0) {
      if (this.cursor < this.scroll) this.scroll = this.cursor;
      else if (this.cursor >= this.scroll + VISIBLE) this.scroll = this.cursor - VISIBLE + 1;
    }
    return false;
  }

  render(
    ctx: CanvasRenderingContext2D, plan: TeamPlan | null, side: 0 | 1, kit: KitColors, keeperKit: KitColors,
    message: string,
  ): void {
    const { ui } = this;
    ui.drawInset(ctx, 62, 62, 278, 266);
    ui.drawInset(ctx, 346, 62, 276, 266);
    ui.smallLime.draw(ctx, side === 0 ? 'HOME' : 'AWAY', 70, 70);
    if (!plan) {
      ui.gold.drawCentered(ctx, message, 201, 180);
      return;
    }
    ui.small.drawRight(ctx, plan.title, 332, 70);
    const end = Math.min(plan.rows.length, this.scroll + VISIBLE);
    for (let i = this.scroll; i < end; i++) {
      const y = LIST_Y + (i - this.scroll) * ROW_H;
      const row = plan.rows[i];
      if (i === this.cursor) ui.drawCapsule(ctx, 64, y - 5, 274, 17, true);
      if (i === this.marked) {
        ctx.fillStyle = '#a4ff70';
        ctx.fillRect(66, y - 2, 4, 10);
      }
      // Черта между стартом, скамейкой и резервом.
      if (i === 11 || i === 11 + BENCH) {
        ctx.fillStyle = '#52707c';
        ctx.fillRect(70, y - 5, 262, 1);
      }
      const font = i === this.marked ? ui.smallLime : i < 11 ? ui.small : ui.dim;
      ui.dim.draw(ctx, row.tag, 74, y);
      font.draw(ctx, row.position, 104, y);
      ui.smallGold.drawInt(ctx, row.number, 132, y);
      font.draw(ctx, row.name, 156, y);
      if (row.misfit) ui.smallGold.draw(ctx, '!POS', 272, y);
      ui.smallLime.drawInt(ctx, row.overall, 314, y);
    }
    const formationRow = this.cursor < 0;
    if (formationRow) ui.drawCapsule(ctx, 352, 66, 264, 20, true);
    ui.drawSelector(ctx, 484, 66, 70, plan.formation, formationRow);
    const highlight = this.cursor >= 0 && this.cursor < 11 ? this.cursor : -1;
    this.frame.drawPitch(ctx, 356, 90, 256, 158, plan.formation, kit, keeperKit, plan.numbers, highlight);
    const r = plan.ratings;
    for (let i = 0; i < 4; i++) {
      const y = 252 + i * 17;
      const value = i === 0 ? r.att : i === 1 ? r.mid : i === 2 ? r.def : r.ovr;
      (i === 3 ? ui.smallGold : ui.dim).draw(ctx, STAT_LABELS[i], 378, y + 5);
      ui.drawMeterBar(ctx, 420, y, Math.round(value / 10), 10);
      ui.small.drawInt(ctx, value, 536, y + 5);
    }
  }
}
