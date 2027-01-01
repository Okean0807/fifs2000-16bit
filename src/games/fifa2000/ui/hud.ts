import type { Camera } from '../render/camera';
import type { MatchState, SetPieceKind } from '../sim/matchState';
import { VIEW_H, VIEW_W } from '../core/constants';
import { drawCard } from '../render/matchRenderer';
import { PixelFont } from '../../../console/pixelFont';
import { EVENT_CARD, EVENT_GOAL } from '../sim/eventLog';
import { SHOT_OWN_GOAL, SHOT_PENALTY } from '../sim/matchState';

const PANEL = 'rgba(16,20,44,0.85)';
const ACCENT = '#e8b820';
const STAMINA_W = 70;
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

  /** @param showKeyHint показывать клавиатурную подсказку (на тач-экране не нужна). */
  constructor(private readonly showKeyHint: boolean) {}

  render(
    ctx: CanvasRenderingContext2D, m: MatchState, camera: Camera, fps: number, paused: boolean,
  ): void {
    this.scoreboard(ctx, m);
    this.status(ctx, camera, fps);
    if (m.shootout) this.shootout(ctx, m);
    else this.stamina(ctx, m);
    if (paused) return;
    if (m.phase === 'fullTime') {
      this.fullTime(ctx, m);
      return;
    }
    this.notice(ctx, m);
    if (m.subTimer > 0) this.substitution(ctx, m);

    if (m.phase === 'setPiece') this.setPieceHint(ctx, m);
    else if (this.showKeyHint && m.period === 1 && m.clock < HINT_TIME) {
      this.white.drawCentered(ctx, HINT_BALL, VIEW_W / 2, 247);
      this.white.drawCentered(ctx, HINT_DEFENCE, VIEW_W / 2, 258);
    }
  }

  private notice(ctx: CanvasRenderingContext2D, m: MatchState): void {
    if (m.notice === '') return;
    if (m.phase === 'setPiece') {
      // Внизу по центру: сверху исполнитель углового, по краям — тач-кнопки.
      const w = m.notice.length * 12 + 12;
      ctx.fillStyle = PANEL;
      ctx.fillRect((VIEW_W - w) >> 1, 222, w, 20);
      this.white.drawCentered(ctx, m.notice, VIEW_W / 2, 225, 2);
      return;
    }
    const big = m.phase === 'goal';
    (big ? this.yellow : this.white).drawCentered(ctx, m.notice, VIEW_W / 2, 74, big ? 4 : 3);
    if (m.phase === 'break') {
      this.score(ctx, m, 106);
      return;
    }
    if (m.noticePlayer < 0) return;
    const name = m.squad[m.noticePlayer].shortName;
    this.white.drawCentered(ctx, name, VIEW_W / 2, 112);
    if (m.noticeCard > 0) {
      drawCard(ctx, ((VIEW_W - name.length * 6) >> 1) - 14, 110, m.noticeCard);
    } else if (big && m.ownGoal) {
      this.white.drawCentered(ctx, 'OWN GOAL', VIEW_W / 2, 124);
    }
  }

  private substitution(ctx: CanvasRenderingContext2D, m: MatchState): void {
    ctx.fillStyle = PANEL;
    ctx.fillRect(VIEW_W - 128, 38, 120, 24);
    this.yellow.draw(ctx, 'INJURED', VIEW_W - 124, 41);
    this.white.draw(ctx, m.squad[m.subOut].shortName, VIEW_W - 76, 41);
    if (m.subIn >= 0) {
      this.yellow.draw(ctx, 'IN', VIEW_W - 124, 51);
      this.white.draw(ctx, m.squad[m.subIn].shortName, VIEW_W - 76, 51);
    } else {
      this.white.draw(ctx, 'PLAYS ON', VIEW_W - 124, 51);
    }
  }

  private setPieceHint(ctx: CanvasRenderingContext2D, m: MatchState): void {
    if (m.humanTeam < 0) return;
    const own = m.humanTeam === m.setSide;
    const hint = this.showKeyHint ? SET_HINTS_KEYS : SET_HINTS_PAD;
    if (m.setKind === 'penalty') {
      this.yellow.drawCentered(ctx, own ? hint.penalty : 'HOLD D-PAD: DIVE', VIEW_W / 2, 250);
    } else if (own && m.setReady) {
      this.yellow.drawCentered(ctx, hint[m.setKind], VIEW_W / 2, 250);
    }
  }

  /** Крупный счёт по центру без создания строк. */
  private score(ctx: CanvasRenderingContext2D, m: MatchState, y: number): void {
    const cx = VIEW_W / 2;
    this.white.draw(ctx, m.teams[0].data.shortName, cx - 60, y);
    this.white.draw(ctx, m.teams[1].data.shortName, cx + 42, y);
    this.yellow.drawInt(ctx, m.homeScore, cx - 20, y);
    this.yellow.draw(ctx, '-', cx - 3, y);
    this.yellow.drawInt(ctx, m.awayScore, cx + 14, y);
  }

  private fullTime(ctx: CanvasRenderingContext2D, m: MatchState): void {
    ctx.fillStyle = 'rgba(8,10,24,0.72)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    const cx = VIEW_W / 2;
    this.yellow.drawCentered(ctx, m.notice, cx, 44, 3);
    this.score(ctx, m, 76);
    if (m.decidedBy === 'penalties') {
      this.white.draw(ctx, 'PENS', cx - 60, 90);
      this.white.drawInt(ctx, m.homePens, cx - 20, 90);
      this.white.draw(ctx, '-', cx - 3, 90);
      this.white.drawInt(ctx, m.awayPens, cx + 14, 90);
    } else if (m.decidedBy === 'extraTime') {
      this.white.drawCentered(ctx, 'AFTER EXTRA TIME', cx, 90);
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
      const x = log.side[i] === 0 ? 70 : 260;
      const y = 110 + row * 12;
      this.yellow.drawInt(ctx, log.minute[i], x, y);
      if (red) drawCard(ctx, x + 22, y - 2, 2);
      const name = m.squad[log.player[i]].shortName;
      this.white.draw(ctx, name, x + 34, y);
      if (kind !== EVENT_GOAL) continue;
      const end = x + 38 + name.length * 6;
      if (log.detail[i] === SHOT_OWN_GOAL) this.yellow.draw(ctx, 'OG', end, y);
      else if (log.detail[i] === SHOT_PENALTY) this.yellow.draw(ctx, 'PEN', end, y);
    }
    this.white.drawCentered(ctx, this.showKeyHint ? 'ENTER: NEW MATCH   K: EXIT' : 'START: NEW MATCH   B: EXIT', cx, 240);
  }

  private shootout(ctx: CanvasRenderingContext2D, m: MatchState): void {
    ctx.fillStyle = PANEL;
    ctx.fillRect(8, 26, 124, 26);
    for (let s = 0; s < 2; s++) {
      const y = 29 + s * 11;
      this.white.draw(ctx, m.teams[s].data.shortName, 12, y);
      this.yellow.drawInt(ctx, s === 0 ? m.homePens : m.awayPens, 34, y);
      const offset = s === m.shootoutFirst ? 0 : 1;
      // После пяти ударов окно сдвигается вместе с серией.
      const round = m.shootoutCount >> 1;
      const from = round < 5 ? 0 : round - 4;
      for (let k = 0; k < 5; k++) {
        const r = m.shootoutKicks[(from + k) * 2 + offset];
        ctx.fillStyle = r === 1 ? '#58d858' : r === 2 ? '#f04030' : '#4a5070';
        ctx.fillRect(54 + k * 13, y, 8, 7);
      }
    }
  }

  private scoreboard(ctx: CanvasRenderingContext2D, m: MatchState): void {
    const over = m.added >= 0 && !m.shootout;
    const width = over ? 146 : 124;
    ctx.fillStyle = PANEL;
    ctx.fillRect(8, 8, width, 13);
    ctx.fillStyle = ACCENT;
    ctx.fillRect(8, 21, width, 1);
    this.white.draw(ctx, m.teams[0].data.shortName, 12, 11);
    let x = this.yellow.drawInt(ctx, m.homeScore, 34, 11);
    this.yellow.draw(ctx, '-', x, 11);
    x = this.yellow.drawInt(ctx, m.awayScore, x + 6, 11);
    this.white.draw(ctx, m.teams[1].data.shortName, x + 4, 11);

    // Игровое время; после свистка табло стоит на 45:00 и показывает добавленные минуты.
    const limit = PERIOD_END[m.period];
    const minute = Math.min(limit, m.minute);
    x = this.white.drawInt(ctx, minute | 0, minute >= 100 ? 92 : 98, 11, 2);
    this.white.draw(ctx, ':', x, 11);
    x = this.white.drawInt(ctx, ((minute % 1) * 60) | 0, x + 6, 11, 2);
    if (over) this.yellow.drawInt(ctx, m.added, this.plus(ctx, x + 4), 11);
  }

  private plus(ctx: CanvasRenderingContext2D, x: number): number {
    this.yellow.draw(ctx, '+', x, 11);
    return x + 6;
  }

  private status(ctx: CanvasRenderingContext2D, camera: Camera, fps: number): void {
    ctx.fillStyle = PANEL;
    ctx.fillRect(VIEW_W - 92, 8, 84, 24);
    this.yellow.draw(ctx, camera.mode === 'iso' ? 'ISO FIFA 98' : 'SIDE TV', VIEW_W - 88, 11);
    this.white.draw(ctx, 'FPS', VIEW_W - 88, 21);
    this.white.drawInt(ctx, fps, VIEW_W - 64, 21);
  }

  private stamina(ctx: CanvasRenderingContext2D, m: MatchState): void {
    if (m.controlled < 0) return;
    const p = m.players[m.controlled];
    const y = 26; // сверху: низ экрана занят тач-крестовиной
    ctx.fillStyle = PANEL;
    ctx.fillRect(8, y, 112, 20);
    this.yellow.drawInt(ctx, p.data.shirtNumber, 12, y + 2);
    this.white.draw(ctx, p.data.shortName, 30, y + 2);
    if (m.squadYellow[p.squadIndex] > 0) drawCard(ctx, 108, y + 5, 1);
    ctx.fillStyle = '#0a0c18';
    ctx.fillRect(12, y + 12, STAMINA_W + 2, 5);
    ctx.fillStyle = p.stamina > 0.5 ? '#58d858' : p.stamina > 0.2 ? '#ffd23c' : '#f04030';
    ctx.fillRect(13, y + 13, (p.stamina * STAMINA_W) | 0, 3);
    if (p.injured) this.yellow.draw(ctx, '+', 90, y + 11);
  }
}
