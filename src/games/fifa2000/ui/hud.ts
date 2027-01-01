import type { Camera } from '../render/camera';
import type { MatchState, SetPieceKind } from '../sim/matchState';
import { VIEW_H, VIEW_W } from '../core/constants';
import { drawCard } from '../render/matchRenderer';
import { PixelFont } from '../../../console/pixelFont';
import { EVENT_CARD, EVENT_GOAL } from '../sim/eventLog';
import { SHOT_OWN_GOAL, SHOT_PENALTY } from '../sim/matchState';

const PANEL = 'rgba(16,20,44,0.85)';
const ACCENT = '#e8b820';
const STAMINA_W = 100;
const BOARD_X = 10;
const BOARD_Y = 10;
/** Сколько шагов выезжает баннер гола. */
const BANNER_IN = 18;
/** Сколько секунд после старта показывать подсказку по кнопкам. */
const HINT_TIME = 15;
const HINT_BALL = 'BALL: J LOB  K PASS  L SHOOT  U SKILL  I THROUGH  O SPRINT';
const HINT_DEFENCE = 'DEFENCE: J SLIDE  K SWITCH  L TACKLE  U PRESS  I KEEPER';
/** Подсказки на стандартах: клавиатурные буквы и кнопки Sega для тача. */
const SET_HINTS_KEYS: Readonly<Record<SetPieceKind, string>> = {
  throwIn: 'WASD: AIM   K SHORT   J LONG',
  corner: 'WASD: AIM   HOLD J: CROSS   K PASS',
  goalKick: 'WASD: AIM   HOLD J: LONG   K PASS',
  freeKick: 'WASD: AIM   HOLD L: SHOT   HOLD J: LOB   K PASS',
  penalty: 'HOLD L: POWER   WASD ON RELEASE: CORNER',
};
const SET_HINTS_PAD: Readonly<Record<SetPieceKind, string>> = {
  throwIn: 'AIM   B SHORT   A LONG',
  corner: 'AIM   HOLD A   B PASS',
  goalKick: 'AIM   HOLD A   B PASS',
  freeKick: 'HOLD C: SHOT   A: LOB',
  penalty: 'HOLD C + D-PAD',
};
const PERIOD_END = [0, 45, 90, 105, 120, 120];
const MAX_ROWS = 9;

export class Hud {
  private readonly white = new PixelFont('#ffffff');
  private readonly yellow = new PixelFont('#ffe14a');

  /** Тёмные цифры на светлой и на золотой подложке: тень в цвет подложки не мажет глиф. */
  private readonly dark = new PixelFont('#101428', '#f4f4f8');
  private readonly badge = new PixelFont('#101428', ACCENT);
  /** Шаг, на котором появился баннер гола. */
  private bannerTick = -1;

  /**
   * @param showKeyHint клавиатурный режим: подсказки по клавишам и плашка игрока снизу
   *   (на тач-экране низ занят крестовиной и кнопками).
   */
  constructor(private readonly showKeyHint: boolean) {}

  reset(): void {
    this.bannerTick = -1;
  }

  render(
    ctx: CanvasRenderingContext2D, m: MatchState, camera: Camera, fps: number, paused: boolean,
  ): void {
    this.scoreboard(ctx, m);
    this.status(ctx, camera, fps);
    if (m.shootout) this.shootout(ctx, m);
    else this.playerPanel(ctx, m);
    if (paused) return;
    if (m.phase === 'fullTime') {
      this.fullTime(ctx, m);
      return;
    }
    this.notice(ctx, m);
    if (m.subTimer > 0) this.substitution(ctx, m);

    if (m.phase === 'setPiece') this.setPieceHint(ctx, m);
    else if (this.showKeyHint && m.period === 1 && m.clock < HINT_TIME) {
      this.white.drawCentered(ctx, HINT_BALL, VIEW_W / 2, 336);
      this.white.drawCentered(ctx, HINT_DEFENCE, VIEW_W / 2, 348);
    }
  }

  private notice(ctx: CanvasRenderingContext2D, m: MatchState): void {
    if (m.phase !== 'goal') this.bannerTick = -1;
    if (m.notice === '') return;
    if (m.phase === 'setPiece') {
      // Внизу по центру: сверху исполнитель углового, по краям — тач-кнопки.
      const w = m.notice.length * 12 + 24;
      const x = (VIEW_W - w) >> 1;
      ctx.fillStyle = PANEL;
      ctx.fillRect(x, 306, w, 22);
      ctx.fillStyle = ACCENT;
      ctx.fillRect(x, 306, 4, 22);
      ctx.fillRect(x + w - 4, 306, 4, 22);
      this.white.drawCentered(ctx, m.notice, VIEW_W / 2, 310, 2);
      return;
    }
    if (m.phase === 'goal' && !m.shootout) {
      this.goalBanner(ctx, m);
      return;
    }
    this.yellow.drawCentered(ctx, m.notice, VIEW_W / 2, 104, 4);
    if (m.phase === 'break') {
      this.bigScore(ctx, m, 148);
      return;
    }
    if (m.noticePlayer < 0) return;
    const name = m.squad[m.noticePlayer].shortName;
    this.white.drawCentered(ctx, name, VIEW_W / 2, 148, 2);
    if (m.noticeCard > 0) drawCard(ctx, ((VIEW_W - name.length * 12) >> 1) - 18, 150, m.noticeCard);
  }

  /** ТВ-баннер гола: полоса выезжает сбоку, под словом — автор, минута и счёт. */
  private goalBanner(ctx: CanvasRenderingContext2D, m: MatchState): void {
    if (this.bannerTick < 0 || this.bannerTick > m.tick) this.bannerTick = m.tick;
    const age = Math.min(1, (m.tick - this.bannerTick) / BANNER_IN);
    const x = ((1 - age) * (1 - age) * -VIEW_W) | 0;
    ctx.fillStyle = PANEL;
    ctx.fillRect(x, 84, VIEW_W, 76);
    ctx.fillStyle = ACCENT;
    ctx.fillRect(x, 84, VIEW_W, 3);
    ctx.fillRect(x, 157, VIEW_W, 3);
    const team = m.lastScorer < 0 ? 0 : m.ownGoal ? 1 - m.players[m.lastScorer].team : m.players[m.lastScorer].team;
    const kit = m.teams[team].data.kitHome;
    ctx.fillStyle = kit.shirt;
    ctx.fillRect(x + 60, 94, 14, 56);
    ctx.fillStyle = kit.pattern === 'plain' ? kit.shorts : kit.shirtAlt;
    ctx.fillRect(x + 74, 94, 14, 56);
    this.white.draw(ctx, m.teams[team].data.shortName, x + 100, 115, 2);
    const cx = x + VIEW_W / 2;
    this.yellow.drawCentered(ctx, m.notice, cx, 92, 5);
    if (m.noticePlayer >= 0) {
      this.white.drawCentered(ctx, m.squad[m.noticePlayer].shortName, cx, 134, 2);
    }
    if (m.ownGoal) this.yellow.draw(ctx, 'OWN GOAL', x + 500, 104);
    this.yellow.drawInt(ctx, m.homeScore, x + 500, 122, 1, 3);
    this.yellow.draw(ctx, '-', x + 522, 122, 3);
    this.yellow.drawInt(ctx, m.awayScore, x + 544, 122, 1, 3);
  }

  private substitution(ctx: CanvasRenderingContext2D, m: MatchState): void {
    ctx.fillStyle = PANEL;
    ctx.fillRect(VIEW_W - 138, 44, 128, 28);
    this.yellow.draw(ctx, 'INJURED', VIEW_W - 134, 48);
    this.white.draw(ctx, m.squad[m.subOut].shortName, VIEW_W - 84, 48);
    if (m.subIn >= 0) {
      this.yellow.draw(ctx, 'IN', VIEW_W - 134, 60);
      this.white.draw(ctx, m.squad[m.subIn].shortName, VIEW_W - 84, 60);
    } else {
      this.white.draw(ctx, 'PLAYS ON', VIEW_W - 134, 60);
    }
  }

  private setPieceHint(ctx: CanvasRenderingContext2D, m: MatchState): void {
    if (m.humanTeam < 0) return;
    const own = m.humanTeam === m.setSide;
    const hint = this.showKeyHint ? SET_HINTS_KEYS : SET_HINTS_PAD;
    if (m.setKind === 'penalty') {
      this.yellow.drawCentered(ctx, own ? hint.penalty : 'HOLD D-PAD: DIVE', VIEW_W / 2, 340);
    } else if (own && m.setReady) {
      this.yellow.drawCentered(ctx, hint[m.setKind], VIEW_W / 2, 340);
    }
  }

  /** Крупный счёт по центру без создания строк. */
  private bigScore(ctx: CanvasRenderingContext2D, m: MatchState, y: number): void {
    const cx = VIEW_W / 2;
    this.white.draw(ctx, m.teams[0].data.shortName, cx - 118, y, 2);
    this.white.draw(ctx, m.teams[1].data.shortName, cx + 82, y, 2);
    this.yellow.drawInt(ctx, m.homeScore, cx - 48, y - 4, 1, 3);
    this.yellow.draw(ctx, '-', cx - 7, y - 4, 3);
    this.yellow.drawInt(ctx, m.awayScore, cx + 32, y - 4, 1, 3);
  }

  private fullTime(ctx: CanvasRenderingContext2D, m: MatchState): void {
    ctx.fillStyle = 'rgba(8,10,24,0.72)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    const cx = VIEW_W / 2;
    this.yellow.drawCentered(ctx, m.notice, cx, 60, 4);
    this.bigScore(ctx, m, 108);
    if (m.decidedBy === 'penalties') {
      this.white.draw(ctx, 'PENS', cx - 70, 130);
      this.white.drawInt(ctx, m.homePens, cx - 24, 130);
      this.white.draw(ctx, '-', cx - 3, 130);
      this.white.drawInt(ctx, m.awayPens, cx + 18, 130);
    } else if (m.decidedBy === 'extraTime') {
      this.white.drawCentered(ctx, 'AFTER EXTRA TIME', cx, 130);
    }
    let home = 0;
    let away = 0;
    const log = m.log;
    for (let i = 0; i < log.count; i++) {
      const kind = log.kind[i];
      const red = kind === EVENT_CARD && log.detail[i] > 0;
      if (kind !== EVENT_GOAL && !red) continue;
      const row = log.side[i] === 0 ? home++ : away++;
      if (row >= MAX_ROWS) continue;
      const x = log.side[i] === 0 ? 150 : 360;
      const y = 152 + row * 14;
      this.yellow.drawInt(ctx, log.minute[i], x, y);
      if (red) drawCard(ctx, x + 22, y - 2, 2);
      const name = m.squad[log.player[i]].shortName;
      this.white.draw(ctx, name, x + 34, y);
      if (kind !== EVENT_GOAL) continue;
      const end = x + 38 + name.length * 6;
      if (log.detail[i] === SHOT_OWN_GOAL) this.yellow.draw(ctx, 'OG', end, y);
      else if (log.detail[i] === SHOT_PENALTY) this.yellow.draw(ctx, 'PEN', end, y);
    }
    this.white.drawCentered(ctx, this.showKeyHint ? 'ENTER: NEW MATCH   K: EXIT' : 'START: NEW MATCH   B: EXIT', cx, 320);
  }

  private shootout(ctx: CanvasRenderingContext2D, m: MatchState): void {
    ctx.fillStyle = PANEL;
    ctx.fillRect(BOARD_X, 50, 132, 30);
    for (let t = 0; t < 2; t++) {
      const y = 55 + t * 12;
      this.white.draw(ctx, m.teams[t].data.shortName, 14, y);
      this.yellow.drawInt(ctx, t === 0 ? m.homePens : m.awayPens, 38, y);
      const offset = t === m.shootoutFirst ? 0 : 1;
      // После пяти ударов окно сдвигается вместе с серией.
      const round = m.shootoutCount >> 1;
      const from = round < 5 ? 0 : round - 4;
      for (let k = 0; k < 5; k++) {
        const r = m.shootoutKicks[(from + k) * 2 + offset];
        ctx.fillStyle = r === 1 ? '#58d858' : r === 2 ? '#f04030' : '#4a5070';
        ctx.fillRect(58 + k * 15, y, 10, 7);
      }
    }
  }

  /** Табло: цвета команд, счёт, часы и карточки каждой стороны. */
  private scoreboard(ctx: CanvasRenderingContext2D, m: MatchState): void {
    const over = m.added >= 0 && !m.shootout;
    const x = BOARD_X;
    const y = BOARD_Y;
    ctx.fillStyle = PANEL;
    ctx.fillRect(x, y, 172, 22);
    ctx.fillStyle = '#f4f4f8';
    ctx.fillRect(x + 44, y + 2, 46, 18);
    ctx.fillStyle = ACCENT;
    ctx.fillRect(x, y + 22, 172, 2);
    this.team(ctx, m, 0, x + 4, y);
    this.team(ctx, m, 1, x + 96, y);
    this.dark.drawInt(ctx, m.homeScore, x + (m.homeScore > 9 ? 48 : 52), y + 4, 1, 2);
    this.dark.draw(ctx, '-', x + 64, y + 4, 2);
    this.dark.drawInt(ctx, m.awayScore, x + 76, y + 4, 1, 2);

    // Игровое время; после свистка табло стоит на 45:00 и показывает добавленные минуты.
    const limit = PERIOD_END[m.period];
    const minute = Math.min(limit, m.minute);
    let tx = this.yellow.drawInt(ctx, minute | 0, x + (minute >= 100 ? 130 : 136), y + 8, 2);
    this.yellow.draw(ctx, ':', tx, y + 8);
    tx = this.yellow.drawInt(ctx, ((minute % 1) * 60) | 0, tx + 6, y + 8, 2);
    if (over) {
      ctx.fillStyle = PANEL;
      ctx.fillRect(x + 174, y + 4, 24, 14);
      this.white.draw(ctx, '+', x + 178, y + 8);
      this.white.drawInt(ctx, m.added, x + 185, y + 8);
    }
  }

  private team(ctx: CanvasRenderingContext2D, m: MatchState, side: 0 | 1, x: number, y: number): void {
    const data = m.teams[side].data;
    const kit = data.kitHome;
    ctx.fillStyle = kit.shirt;
    ctx.fillRect(x, y + 4, 6, 14);
    ctx.fillStyle = kit.pattern === 'plain' ? kit.shorts : kit.shirtAlt;
    ctx.fillRect(x + 3, y + 4, 3, 14);
    this.white.draw(ctx, data.shortName, x + 12, y + 8);
    // Значки карточек под табло: жёлтые и удаления.
    let mark = x;
    for (let i = 0; i < m.squad.length; i++) {
      if (m.sideOfSquad(i) !== side) continue;
      const red = m.squadStatus[i] === 3;
      if (!red && m.squadYellow[i] === 0) continue;
      ctx.fillStyle = red ? '#e83030' : '#ffd820';
      ctx.fillRect(mark, y + 26, 4, 6);
      mark += 6;
    }
  }

  private status(ctx: CanvasRenderingContext2D, camera: Camera, fps: number): void {
    ctx.fillStyle = PANEL;
    ctx.fillRect(VIEW_W - 92, 10, 82, 26);
    this.yellow.draw(ctx, camera.mode === 'iso' ? 'ISO FIFA 98' : 'SIDE TV', VIEW_W - 87, 14);
    this.white.draw(ctx, 'FPS', VIEW_W - 87, 25);
    this.white.drawInt(ctx, fps, VIEW_W - 63, 25);
  }

  /** Активный игрок: номер, фамилия, стамина и сила удара. */
  private playerPanel(ctx: CanvasRenderingContext2D, m: MatchState): void {
    if (m.controlled < 0) return;
    const p = m.players[m.controlled];
    const x = BOARD_X;
    const y = this.showKeyHint ? VIEW_H - 78 : 48;
    ctx.fillStyle = PANEL;
    ctx.fillRect(x, y, 160, 38);
    ctx.fillStyle = ACCENT;
    ctx.fillRect(x, y, 26, 38);
    this.badge.drawInt(ctx, p.data.shirtNumber, x + (p.data.shirtNumber > 9 ? 2 : 8), y + 12, 1, 2);
    this.white.draw(ctx, p.data.shortName, x + 32, y + 5);
    if (m.squadYellow[p.squadIndex] > 0) drawCard(ctx, x + 148, y + 3, 1);
    if (p.injured) this.yellow.draw(ctx, '+', x + 138, y + 5);
    ctx.fillStyle = '#0a0c18';
    ctx.fillRect(x + 32, y + 17, STAMINA_W + 2, 7);
    ctx.fillRect(x + 32, y + 28, STAMINA_W + 2, 5);
    ctx.fillStyle = p.stamina > 0.5 ? '#58d858' : p.stamina > 0.2 ? '#ffd23c' : '#f04030';
    ctx.fillRect(x + 33, y + 18, (p.stamina * STAMINA_W) | 0, 5);
    if (m.charge !== 'none') {
      ctx.fillStyle = m.power < 0.85 ? '#f4f4f8' : '#f04030';
      ctx.fillRect(x + 33, y + 29, (m.power * STAMINA_W) | 0, 3);
    }
  }
}
