import type { Formation, MatchRequest } from '../types/contracts';
import type { InputManager } from '../core/input';
import {
  BOARD_DIST, GOAL_AREA_D, GOAL_AREA_HALF_W, PITCH_CX, PITCH_CY, PITCH_H, PITCH_W,
} from '../core/constants';
import { BALL_R } from './ball';
import { bestDefender, controlHuman } from './control';
import { resolveBodies, resolveSlides, resolveTouches } from './duel';
import type { Footballer } from './footballer';
import { FORMATION_CYCLE } from './formations';
import { hold, keeperContact, thinkKeeper } from './keeper';
import { MatchState, type MatchPhase } from './matchState';
import { thinkPlayer, thinkTeam } from './outfield';

/** Матч 11v11: порядок шага, ведение мяча, гол и упрощённые возобновления. */

const GOAL_PAUSE = 2.6;
const OUT_PAUSE = 0.9;
const PROTECT_TIME = 0.9;
const AUTO_SWITCH_DIST = 260;

const DRIBBLE_DIST = 8;
const DRIBBLE_SPRINT_DIST = 12;

export class MatchSim {
  readonly state: MatchState;
  private switchTimer = 0;
  private lastPossession = -1;
  /** Кому отдать мяч после паузы. */
  private restartSide: 0 | 1 = 0;

  constructor(request: MatchRequest) {
    this.state = new MatchState(request);
    this.kickOff(0);
  }

  update(dt: number, input: InputManager): void {
    const m = this.state;
    m.tick++;
    if (m.phase === 'play') m.clock += dt;
    if (m.protectTimer > 0) m.protectTimer -= dt;
    if (m.receiver >= 0) {
      m.receiveTimer -= dt;
      if (m.receiveTimer <= 0) m.receiver = -1;
    }
    m.updateLandTime();

    thinkTeam(m, 0);
    thinkTeam(m, 1);
    this.autoSwitch(dt);
    controlHuman(m, input);
    for (let i = 0; i < 22; i++) {
      const p = m.players[i];
      const human = i === m.controlled && m.humanTeam >= 0;
      if (i % 11 === 0) {
        if (!human || p.action === 'hold' || m.phase !== 'play') thinkKeeper(m, p, dt);
      } else if (!human) {
        thinkPlayer(m, p, dt);
      }
    }

    for (let i = 0; i < 22; i++) m.players[i].update(dt, i === m.owner, i === m.owner && m.charge !== 'none');
    resolveBodies(m, dt);
    if (m.phase === 'play') resolveSlides(m);
    this.updateBall(dt, input);

    if (m.phase !== 'play') {
      m.phaseTimer -= dt;
      if (m.phaseTimer <= 0) this.restart();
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
    if ((lost && m.ball.aftertouch <= 0) || far || p.role === 'GK') {
      m.controlled = bestDefender(m, -1);
      this.switchTimer = 1.2;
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
      keeperContact(m, m.players[11]);
      this.checkBounds();
      return;
    }

    if (m.players[m.lastTouch].team === m.humanTeam) {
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
    if (m.phase === 'play') resolveTouches(m);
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

  // ───────────────────────── Гол и аут ─────────────────────────

  private checkBounds(): void {
    const m = this.state;
    const ball = m.ball;
    const inLeft = m.leftGoal.collide(ball);
    const inRight = m.rightGoal.collide(ball);
    if (m.phase !== 'play') return;

    if (inLeft || inRight) {
      // Правые ворота защищают гости.
      const scoring: 0 | 1 = inRight ? 0 : 1;
      if (scoring === 0) m.homeScore++;
      else m.awayScore++;
      m.lastScorer = m.lastTouch;
      m.ownGoal = m.players[m.lastTouch].team !== scoring;
      this.restartSide = scoring === 0 ? 1 : 0;
      this.endPlay('goal', GOAL_PAUSE);
      return;
    }
    const out =
      ball.x < -BALL_R || ball.x > PITCH_W + BALL_R || ball.y < -BALL_R || ball.y > PITCH_H + BALL_R;
    if (out && !m.leftGoal.ballInside && !m.rightGoal.ballInside) {
      this.restartSide = m.players[m.lastTouch].team === 0 ? 1 : 0;
      this.endPlay('out', OUT_PAUSE);
    }
  }

  private endPlay(phase: MatchPhase, pause: number): void {
    const m = this.state;
    m.phase = phase;
    m.phaseTimer = pause;
    m.owner = m.receiver = -1;
    m.charge = 'none';
    m.power = 0;
    m.ball.aftertouch = 0;
  }

  /**
   * Упрощённые стандарты: мяч сразу в ногах у ближайшего игрока нужной команды.
   * Полноценные ауты, угловые и удары от ворот — Спринт 1.3.
   */
  private restart(): void {
    const m = this.state;
    if (m.phase === 'goal') {
      this.kickOff(this.restartSide);
      return;
    }
    const b = m.ball;
    const side = this.restartSide;
    const team = m.teams[side];
    let x = b.x < 8 ? 8 : b.x > PITCH_W - 8 ? PITCH_W - 8 : b.x;
    let y = b.y < 8 ? 8 : b.y > PITCH_H - 8 ? PITCH_H - 8 : b.y;
    const overGoalLine = b.x < 0 || b.x > PITCH_W;
    const ownEnd = Math.abs(b.x - team.ownGoalX) < PITCH_CX;
    this.resume();

    if (overGoalLine && ownEnd) {
      const gk = m.players[team.first];
      gk.place(team.ownGoalX + team.dir * (GOAL_AREA_D - 15), PITCH_CY + (y < PITCH_CY ? -0.3 : 0.3) * GOAL_AREA_HALF_W, team.dir);
      b.place(gk.x, gk.y);
      hold(m, gk);
      return;
    }
    if (overGoalLine) {
      x = team.targetGoalX - team.dir * 8;
      y = y < PITCH_CY ? 8 : PITCH_H - 8;
    }
    const taker = this.nearestOf(side, x, y);
    b.place(x, y);
    const p = m.players[taker];
    p.place(x - team.dir * 4, y, team.dir);
    p.turnTo(0, PITCH_CY - y);
    m.gain(p);
    m.protectTimer = PROTECT_TIME;
  }

  private nearestOf(side: 0 | 1, x: number, y: number): number {
    const m = this.state;
    const first = m.teams[side].first;
    let best = first + 1;
    let bestD = 1e9;
    for (let i = first + 1; i < first + 11; i++) {
      const dx = m.players[i].x - x;
      const dy = m.players[i].y - y;
      const d = dx * dx + dy * dy;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return best;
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
    this.resume();
    const team = m.teams[side];
    const taker = m.players[team.first + 10];
    taker.place(PITCH_CX - team.dir * 8, PITCH_CY, team.dir);
    m.players[team.first + 9].place(PITCH_CX - team.dir * 14, PITCH_CY + 60, team.dir);
    m.ball.place(PITCH_CX, PITCH_CY);
    m.gain(taker);
    m.protectTimer = PROTECT_TIME;
    if (m.humanTeam >= 0 && m.humanTeam !== side) m.controlled = bestDefender(m, -1);
  }

  private resume(): void {
    const m = this.state;
    m.leftGoal.reset();
    m.rightGoal.reset();
    m.phase = 'play';
    m.phaseTimer = 0;
    m.owner = m.receiver = -1;
    this.lastPossession = -1;
  }
}
