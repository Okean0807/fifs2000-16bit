import type { Formation, MatchRequest, MatchResult } from '../types/contracts';
import type { InputManager } from '../../../console/input';
import {
  BOARD_DIST, GOAL_AREA_HALF_W, GOAL_H, GOAL_HALF_W, PITCH_CX, PITCH_CY, PITCH_H, PITCH_W,
} from '../core/constants';
import { BALL_R } from './ball';
import { bestDefender, controlHuman } from './control';
import { CUE_BOUNCE, CUE_CHANCE, CUE_GOAL, CUE_NET, CUE_POST, CUE_WHISTLE } from './cues';
import { resolveBodies, resolveSlides, resolveTouches } from './duel';
import { EVENT_GOAL } from './eventLog';
import type { Footballer } from './footballer';
import type { GoalFrame } from './goal';
import { FORMATION_CYCLE } from './formations';
import { keeperContact, thinkKeeper } from './keeper';
import { aiSubstitutions } from './aiSubs';
import { type SubResult, substitute, swapPositions } from './substitutions';
import { MatchState, SHOT_OPEN, SHOT_OWN_GOAL } from './matchState';
import { thinkPlayer, thinkTeam } from './outfield';
import { kickIsDead, nextKick, recordKick, shootoutDecided, startShootout } from './penalties';
import { buildResult } from './result';
import { logMinute } from './rules';
import { beginSetPiece, updateSetPiece } from './setPieces';

/** Матч 11v11: порядок шага, часы, ведение мяча, голы, выходы за линии, смена фаз. */

const GOAL_PAUSE = 2.6;
const OUT_PAUSE = 0.7;
const BREAK_PAUSE = 3;
const PROTECT_TIME = 0.9;
const AUTO_SWITCH_DIST = 260;

/** Удар, прошедший в пределах этого окна у ворот, — момент. */
const CHANCE_HALF_W = GOAL_HALF_W + 70;
const CHANCE_HEIGHT = GOAL_H + 40;

const DRIBBLE_DIST = 8;
const DRIBBLE_SPRINT_DIST = 12;

/** Границы периодов в игровых минутах: индекс — номер периода. */
const PERIOD_START = [0, 0, 45, 90, 105];
const PERIOD_END = [0, 45, 90, 105, 120];
/** Судья не даёт свисток, пока мяч ближе этого к воротам. */
const DANGER_DIST = 250;
/** Но ждёт не дольше этого, игровых минут. */
const MAX_OVERRUN = 2;

export class MatchSim {
  readonly state: MatchState;
  private switchTimer = 0;
  private lastPossession = -1;
  /** Кто разыгрывает мяч с центра после гола. */
  private restartSide: 0 | 1 = 0;
  private sinceKick = 0;
  private cachedResult: MatchResult | null = null;

  constructor(request: MatchRequest) {
    this.state = new MatchState(request);
    this.kickOff(0);
    if (request.mode === 'penalties') startShootout(this.state);
  }

  /** Итог матча; `null`, пока он не окончен. Собирается один раз. */
  result(): MatchResult | null {
    if (this.state.phase !== 'fullTime') return null;
    return (this.cachedResult ??= buildResult(this.state));
  }

  update(dt: number, input: InputManager): void {
    const m = this.state;
    if (m.phase === 'fullTime') {
      this.settle();
      return;
    }
    m.tick++;
    const gameMinutes = m.shootout ? 0 : (dt * 45) / (m.rules.halfMinutes * 60);
    if (m.phase === 'play') m.clock += dt;
    if (m.protectTimer > 0) m.protectTimer -= dt;
    if (m.subTimer > 0) m.subTimer -= dt;
    if (m.shotTimer > 0) m.shotTimer -= dt;
    if (m.penaltyTimer > 0) m.penaltyTimer -= dt;
    if (m.noRetouch >= 0 && (m.noRetouchTimer -= dt) <= 0) m.noRetouch = -1;
    if (m.receiver >= 0 && (m.receiveTimer -= dt) <= 0) m.receiver = -1;
    m.updateLandTime();

    if (m.phase === 'setPiece') updateSetPiece(m, dt, input);
    else if (m.phase === 'break' || m.shootout) this.standStill();
    else this.think(dt, input);

    for (let i = 0; i < 22; i++) {
      const p = m.players[i];
      p.update(
        dt, m.phase === 'break' ? 0 : gameMinutes, i === m.owner, i === m.owner && m.charge !== 'none',
        m.teams[p.team].env,
      );
    }
    resolveBodies(m, dt);
    if (m.phase === 'play' && !m.shootout) resolveSlides(m);
    if (m.phase !== 'setPiece') this.updateBall(dt, input);
    this.advance(dt, gameMinutes);
    // Плановые замены ИИ — только пока мяч мёртв.
    if (m.phase !== 'play' && !m.shootout) aiSubstitutions(m);
  }

  /** Замена по решению игрока; тратит одну из трёх. */
  substitute(pitchIndex: number, squadIndex: number): SubResult {
    return substitute(this.state, pitchIndex, squadIndex);
  }

  /** Два игрока на поле меняются местами, замена не тратится. */
  swapPositions(a: number, b: number): SubResult {
    return swapPositions(this.state, a, b);
  }

  private think(dt: number, input: InputManager): void {
    const m = this.state;
    thinkTeam(m, 0);
    thinkTeam(m, 1);
    this.autoSwitch(dt);
    controlHuman(m, input);
    for (let i = 0; i < 22; i++) {
      const p = m.players[i];
      if (p.sentOff) continue;
      const human = i === m.controlled && m.humanTeam >= 0;
      if (i % 11 === 0) {
        if (!human || p.action === 'hold' || m.phase !== 'play') thinkKeeper(m, p, dt);
      } else if (!human) {
        thinkPlayer(m, p, dt);
      }
    }
  }

  private standStill(): void {
    for (let i = 0; i < 22; i++) {
      const p = this.state.players[i];
      p.moveX = p.moveY = 0;
      p.wantsSprint = false;
    }
  }

  /** После финала всё замирает: интерполяция между двумя одинаковыми положениями. */
  private settle(): void {
    const m = this.state;
    m.ball.beginStep();
    for (let i = 0; i < 22; i++) {
      const p = m.players[i];
      p.prevX = p.x;
      p.prevY = p.y;
    }
  }

  /** Следующая схема команды человека (или хозяев, если играет ИИ). */
  cycleFormation(step: 1 | -1): Formation {
    const m = this.state;
    const side = m.humanTeam === 1 ? 1 : 0;
    const count = FORMATION_CYCLE.length;
    const at = FORMATION_CYCLE.indexOf(m.teams[side].formation);
    const next = FORMATION_CYCLE[(at + step + count) % count];
    m.setFormation(side, next);
    return next;
  }

  /** Управление переходит к лучшему защитнику при потере мяча и если игрок далеко от эпизода. */
  private autoSwitch(dt: number): void {
    const m = this.state;
    if (m.humanTeam < 0) return;
    const possession = m.possession();
    const lost = this.lastPossession === m.humanTeam && possession !== m.humanTeam;
    this.lastPossession = possession;
    this.switchTimer -= dt;
    if (possession === m.humanTeam || m.controlled < 0) return;
    const p = m.players[m.controlled];
    const dx = p.x - m.ball.x;
    const dy = p.y - m.ball.y;
    const far = dx * dx + dy * dy > AUTO_SWITCH_DIST * AUTO_SWITCH_DIST && this.switchTimer <= 0;
    // Бьющий остаётся под управлением: он ещё подкручивает мяч.
    if ((lost && m.ball.aftertouch <= 0) || far || p.index % 11 === 0 || p.sentOff) {
      m.controlled = bestDefender(m, -1);
      this.switchTimer = 1.2;
    }
  }

  // ───────────────────────── Часы и фазы ─────────────────────────

  private advance(dt: number, gameMinutes: number): void {
    const m = this.state;
    // «Золотой гол» мог закончить матч в этом же шаге.
    if (m.phase === 'fullTime') return;
    if (m.shootout) {
      this.advanceShootout(dt);
      return;
    }
    if (m.phase === 'break') {
      m.phaseTimer -= dt;
      if (m.phaseTimer <= 0) this.startPeriod(m.period + 1);
      return;
    }
    m.minute += gameMinutes;
    if (m.phase !== 'play') m.stoppage += gameMinutes;
    if (this.isPeriodOver()) {
      this.endPeriod();
      return;
    }
    if (m.phase === 'play' || m.phase === 'setPiece') return;
    m.phaseTimer -= dt;
    if (m.phaseTimer > 0) return;
    if (m.phase === 'goal') this.kickOff(this.restartSide);
    else beginSetPiece(m);
  }

  private isPeriodOver(): boolean {
    const m = this.state;
    const end = PERIOD_END[m.period];
    if (m.minute < end) return false;
    if (m.added < 0) {
      const regular = m.period <= 2;
      const extra = Math.round(m.stoppage * 0.35);
      m.added = Math.max(regular ? 1 : 0, Math.min(regular ? 5 : 2, extra));
    }
    const over = m.minute - end - m.added;
    if (over < 0) return false;
    // Назначенный или летящий пенальти доигрывается всегда.
    if (m.phase === 'goal' || m.penaltyTimer > 0) return false;
    if (m.setKind === 'penalty' && (m.phase === 'foul' || m.phase === 'setPiece')) return false;
    if (over > MAX_OVERRUN) return true;
    const toGoal = Math.min(m.ball.x, PITCH_W - m.ball.x);
    return m.phase === 'play' && toGoal > DANGER_DIST;
  }

  private endPeriod(): void {
    const m = this.state;
    const tied = m.homeScore === m.awayScore;
    m.ball.stop();
    if (m.period === 1 || m.period === 3) {
      m.stopPlay('break', BREAK_PAUSE, 'HALF TIME');
    } else if (!m.rules.knockout || !tied) {
      m.decidedBy = m.period === 2 ? 'regular' : 'extraTime';
      this.finish();
    } else {
      m.stopPlay('break', BREAK_PAUSE, m.period === 2 ? 'EXTRA TIME' : 'PENALTIES');
    }
  }

  private startPeriod(period: number): void {
    const m = this.state;
    if (period === 5) {
      startShootout(m);
      return;
    }
    m.period = period;
    m.minute = PERIOD_START[period];
    m.stoppage = 0;
    m.added = -1;
    // Смена ворот: хозяева атакуют вправо в нечётных периодах.
    const dir = period % 2 === 1 ? 1 : -1;
    m.teams[0].dir = dir;
    m.teams[1].dir = dir === 1 ? -1 : 1;
    this.kickOff(period % 2 === 1 ? 0 : 1);
  }

  private finish(): void {
    const m = this.state;
    m.stopPlay('fullTime', 0, 'FULL TIME');
    for (let i = 0; i < 22; i++) {
      const p = m.players[i];
      if (!p.sentOff) m.squadFatigue[p.squadIndex] = p.fatigue;
    }
  }

  private advanceShootout(dt: number): void {
    const m = this.state;
    if (m.phase === 'setPiece') {
      this.sinceKick = 0;
      return;
    }
    if (m.phase === 'play') {
      this.sinceKick += dt;
      if (kickIsDead(m, this.sinceKick)) recordKick(m, false);
      return;
    }
    m.phaseTimer -= dt;
    if (m.phaseTimer > 0) return;
    if (m.phase === 'foul') {
      beginSetPiece(m);
    } else if (shootoutDecided(m)) {
      m.decidedBy = 'penalties';
      this.finish();
    } else {
      nextKick(m);
    }
  }

  // ───────────────────────── Мяч ─────────────────────────

  private updateBall(dt: number, input: InputManager): void {
    const m = this.state;
    const ball = m.ball;
    ball.beginStep();

    if (m.owner >= 0) {
      const p = m.players[m.owner];
      if (p.action === 'hold') {
        ball.lastX = ball.x;
        ball.x = p.x + p.faceX * 5;
        ball.y = p.y;
        ball.z = 9;
        return;
      }
      this.dribble(p, dt);
      keeperContact(m, m.players[0]);
      if (m.phase === 'play') keeperContact(m, m.players[11]);
      this.checkBounds();
      return;
    }

    if (m.phase === 'play' && m.players[m.lastTouch].team === m.humanTeam) {
      ball.applyAftertouch(input.dirX, input.dirY, dt);
    }
    const steps = ball.substeps(dt);
    const subDt = dt / steps;
    for (let i = 0; i < steps && m.owner < 0; i++) {
      ball.step(subDt);
      this.bounceOffBoards();
      if (m.phase === 'play') {
        keeperContact(m, m.players[0]);
        keeperContact(m, m.players[11]);
      }
      if (m.owner < 0) this.checkBounds();
    }
    if (ball.thud > 45) m.cues.push(CUE_BOUNCE, ball.x, ball.thud / 220);
    ball.thud = 0;
    if (m.phase === 'play' && !m.shootout) resolveTouches(m);
  }

  private dribble(p: Footballer, dt: number): void {
    const ball = this.state.ball;
    const dist = p.sprinting ? DRIBBLE_SPRINT_DIST : DRIBBLE_DIST;
    // Техничный игрок держит мяч ближе к ноге на разворотах.
    const stiffness = 0.16 + 0.2 * p.n.dri;
    ball.lastX = ball.x;
    const moveX = p.x - p.prevX;
    const moveY = p.y - p.prevY;
    const dx = p.x + p.faceX * dist - ball.x - moveX;
    const dy = p.y + p.faceY * dist - ball.y - moveY;
    ball.x += moveX + dx * stiffness;
    ball.y += moveY + dy * stiffness;
    ball.z *= 0.6;
    if (ball.z < 0.1) ball.z = 0;
    ball.vx = p.vx;
    ball.vy = p.vy;
    ball.vz = 0;
    ball.rolled += p.speed * dt;
  }

  private bounceOffBoards(): void {
    const b = this.state.ball;
    const limit = BOARD_DIST - BALL_R;
    if (b.x < -limit || b.x > PITCH_W + limit) {
      b.x = b.x < 0 ? -limit : PITCH_W + limit;
      b.vx *= -0.35;
    }
    if (b.y < -limit || b.y > PITCH_H + limit) {
      b.y = b.y < 0 ? -limit : PITCH_H + limit;
      b.vy *= -0.35;
    }
  }

  // ───────────────────────── Гол и выход за линии ─────────────────────────

  private checkBounds(): void {
    const m = this.state;
    const ball = m.ball;
    const inLeft = m.leftGoal.collide(ball);
    const inRight = m.rightGoal.collide(ball);
    this.soundGoal(m.leftGoal);
    this.soundGoal(m.rightGoal);
    if (m.phase !== 'play') return;

    if (inLeft || inRight) {
      this.scoreGoal(inRight === (m.teams[0].dir === 1) ? 0 : 1);
      return;
    }
    const overTouch = ball.y < -BALL_R || ball.y > PITCH_H + BALL_R;
    const overGoal = ball.x < -BALL_R || ball.x > PITCH_W + BALL_R;
    if (!overTouch && !overGoal) return;
    if (m.leftGoal.ballInside || m.rightGoal.ballInside) return;
    if (overGoal && m.shotTimer > 0 && Math.abs(ball.y - PITCH_CY) < CHANCE_HALF_W && ball.z < CHANCE_HEIGHT) {
      m.cues.push(CUE_CHANCE, ball.x, 1);
    }
    if (m.shootout) {
      recordKick(m, false);
      return;
    }

    const last = m.players[m.lastTouch].team;
    const other: 0 | 1 = last === 0 ? 1 : 0;
    if (!overGoal) {
      m.award('throwIn', other, ball.x, ball.y, 'out', OUT_PAUSE, '');
      return;
    }
    const defending: 0 | 1 = ball.x < PITCH_CX === (m.teams[0].dir === 1) ? 0 : 1;
    if (last === defending) {
      m.award('corner', other, ball.x, ball.y, 'out', OUT_PAUSE, '');
    } else {
      m.award('goalKick', defending, ball.x, PITCH_CY + Math.sign(ball.y - PITCH_CY) * GOAL_AREA_HALF_W, 'out', OUT_PAUSE, '');
    }
  }

  private soundGoal(goal: GoalFrame): void {
    const m = this.state;
    if (goal.woodwork > 30) {
      m.cues.push(CUE_POST, m.ball.x, goal.woodwork / 300);
      if (m.shotTimer > 0) m.cues.push(CUE_CHANCE, m.ball.x, 1);
    }
    if (goal.netting > 30) m.cues.push(CUE_NET, m.ball.x, goal.netting / 300);
    goal.woodwork = goal.netting = 0;
  }

  private scoreGoal(side: 0 | 1): void {
    const m = this.state;
    if (m.shootout) {
      m.cues.push(CUE_GOAL, m.ball.x, 1);
      recordKick(m, true);
      return;
    }
    if (side === 0) m.homeScore++;
    else m.awayScore++;

    // Рикошет от защитника после удара в створ — гол нападающего, а не автогол.
    let scorer = m.lastTouch;
    let kind = SHOT_OPEN;
    const shot = m.shotTimer > 0 && m.shooter >= 0 && m.players[m.shooter].team === side;
    if (shot) {
      scorer = m.shooter;
      kind = m.shotKind;
    } else if (m.players[scorer].team !== side) {
      kind = SHOT_OWN_GOAL;
    }
    const assisted = kind !== SHOT_OWN_GOAL && m.assist >= 0 && m.assist !== scorer && m.players[m.assist].team === side;
    const assist = assisted ? m.players[m.assist].squadIndex : -1;
    m.lastScorer = scorer;
    m.ownGoal = kind === SHOT_OWN_GOAL;
    m.cues.push(CUE_GOAL, m.ball.x, 1);
    m.log.add(EVENT_GOAL, logMinute(m), side, m.players[scorer].squadIndex, assist, kind);
    this.restartSide = side === 0 ? 1 : 0;

    if (m.rules.knockout && m.rules.goldenGoal && m.period >= 3) {
      m.decidedBy = 'goldenGoal';
      this.finish();
      m.notice = 'GOLDEN GOAL';
      return;
    }
    m.stopPlay('goal', GOAL_PAUSE, 'GOAL!');
    m.noticePlayer = m.players[scorer].squadIndex;
  }

  private kickOff(side: 0 | 1): void {
    const m = this.state;
    for (let s = 0; s < 2; s++) {
      const team = m.teams[s];
      for (let i = 0; i < 11; i++) {
        const slot = team.slots[i];
        // Обе команды на своей половине; у соперников — отступ от центрального круга.
        const u = Math.min(slot.u * 0.72, s === side ? 0.48 : 0.4);
        const x = team.dir > 0 ? u * PITCH_W : (1 - u) * PITCH_W;
        const y = (team.dir > 0 ? slot.v : 1 - slot.v) * PITCH_H;
        m.players[team.first + i].place(x, y, team.dir);
      }
    }
    m.resumePlay();
    m.cues.push(CUE_WHISTLE, PITCH_CX, 1);
    m.owner = m.receiver = -1;
    m.noRetouch = m.assist = m.passer = -1;
    this.lastPossession = -1;

    const team = m.teams[side];
    let slot = 10;
    while (m.players[team.first + slot].sentOff) slot--;
    const taker = m.players[team.first + slot];
    taker.place(PITCH_CX - team.dir * 8, PITCH_CY, team.dir);
    m.players[team.first + slot - 1].place(PITCH_CX - team.dir * 14, PITCH_CY + 60, team.dir);
    m.ball.place(PITCH_CX, PITCH_CY);
    m.gain(taker);
    m.protectTimer = PROTECT_TIME;
    if (m.humanTeam >= 0 && m.humanTeam !== side) m.controlled = bestDefender(m, -1);
  }
}
