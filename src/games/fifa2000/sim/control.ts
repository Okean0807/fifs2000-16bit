import { CUE_SLIDE } from './cues';
import type { InputManager } from '../../../console/input';
import type { Footballer } from './footballer';
import type { MatchState } from './matchState';
import {
  chargedLob, findPass, humanShot, kickForward, shortPass, throughPass,
} from './kicking';
import { longKick } from './keeper';
import { standTackle } from './duel';

/** Перевод шести кнопок в действия управляемого футболиста. */

const CHARGE_TIME = 0.75;
const PASS_COS = 0.7;
const THROUGH_COS = 0.55;

export function controlHuman(m: MatchState, input: InputManager): void {
  if (m.humanTeam < 0) return;
  if (m.controlled >= 0 && m.players[m.controlled].sentOff) m.controlled = -1;
  if (m.owner >= 0 && m.players[m.owner].team === m.humanTeam) m.controlled = m.owner;
  if (m.controlled < 0) m.controlled = bestDefender(m, -1);
  const p = m.players[m.controlled];

  const theirs = m.possession() !== m.humanTeam;
  m.callSecondPress = theirs && input.X.down;
  m.callKeeper = theirs && input.Y.down;
  m.wantsHeader = input.C.down;

  p.shoulder = false;
  p.moveX = input.dirX;
  p.moveY = input.dirY;
  p.wantsSprint = input.Z.down;

  if (m.phase !== 'play') {
    cancelCharge(m);
    return;
  }
  if (m.owner === p.index) {
    attack(m, p, input);
  } else {
    cancelCharge(m);
    if (theirs) defend(m, p, input);
    else if (m.receiver === p.index) receive(m, p, input);
  }
}

function cancelCharge(m: MatchState): void {
  m.charge = 'none';
  m.power = 0;
}

// ── С мячом ──

function attack(m: MatchState, p: Footballer, input: InputManager): void {
  const steering = input.dirX * input.dirX + input.dirY * input.dirY > 0.04;
  const dx = steering ? input.dirX : p.faceX;
  const dy = steering ? input.dirY : p.faceY;
  m.passDirX = input.dirX;
  m.passDirY = input.dirY;

  if (p.action === 'hold') {
    if (input.B.justPressed) {
      const to = findPass(m, p, dx, dy, steering ? PASS_COS : -1);
      if (to >= 0) shortPass(m, p, to);
      else longKick(m, p, m.teams[p.team]);
    } else if (input.A.justPressed || input.C.justPressed || input.Y.justPressed) {
      longKick(m, p, m.teams[p.team]);
    }
    return;
  }
  if (!p.ready && p.action !== 'skill') return;

  if (m.charge === 'none') {
    if (input.X.justPressed) {
      p.trySkill(dx, dy);
      return;
    }
    if (input.B.justPressed) {
      const to = findPass(m, p, dx, dy, PASS_COS);
      p.turnTo(dx, dy);
      if (to >= 0) shortPass(m, p, to);
      else kickForward(m, p, 290, 0);
      return;
    }
    if (input.Y.justPressed) {
      const to = findPass(m, p, dx, dy, THROUGH_COS);
      p.turnTo(dx, dy);
      if (to >= 0) throughPass(m, p, to);
      else kickForward(m, p, 390, 34);
      return;
    }
    if (input.C.justPressed) m.charge = 'shot';
    else if (input.A.justPressed) m.charge = 'lob';
    else return;
  }

  const button = m.charge === 'shot' ? input.C : input.A;
  m.power = Math.min(1, button.holdTime / CHARGE_TIME);
  if (button.down) return;
  p.turnTo(dx, dy);
  if (m.charge === 'shot') humanShot(m, p, input.dirY, m.power);
  else chargedLob(m, p, p.faceX, p.faceY, m.power);
}

/** Адресат сам идёт на мяч, пока игрок не отклонит крестовину от направления паса. */
function receive(m: MatchState, p: Footballer, input: InputManager): void {
  const held = input.dirX * input.dirX + input.dirY * input.dirY > 0.04;
  const agree = input.dirX * m.passDirX + input.dirY * m.passDirY;
  const passHeld = m.passDirX * m.passDirX + m.passDirY * m.passDirY > 0.04;
  if (held && (!passHeld || agree < 0.5)) {
    m.passDirX = m.passDirY = 0;
    return;
  }
  m.receivePoint(p);
  const dx = m.predX - p.x;
  const dy = m.predY - p.y;
  const d = Math.sqrt(dx * dx + dy * dy);
  const k = d < 4 ? 0 : 1 / d;
  p.moveX = dx * k;
  p.moveY = dy * k;
  p.wantsSprint = d > 30;
}

// ── Без мяча ──

function defend(m: MatchState, p: Footballer, input: InputManager): void {
  if (input.B.justPressed) {
    const next = bestDefender(m, m.controlled);
    if (next >= 0) m.controlled = next;
    return;
  }
  if (input.A.justPressed) {
    const held = input.dirX * input.dirX + input.dirY * input.dirY > 0.04;
    if (p.trySlide(held ? input.dirX : p.faceX, held ? input.dirY : p.faceY)) m.cues.push(CUE_SLIDE, p.x, 1);
    return;
  }
  if (input.C.justPressed) standTackle(m, p);
  // Удержание C — борьба корпусом.
  p.shoulder = input.C.down;
}

/**
 * Кому передать управление: кто раньше встретит мяч, с предпочтением тем,
 * кто находится между мячом и своими воротами.
 */
export function bestDefender(m: MatchState, except: number): number {
  const team = m.teams[m.humanTeam as 0 | 1];
  const ball = m.ball;
  let best = -1;
  let bestScore = 1e9;
  for (let i = team.first + 1; i < team.first + 11; i++) {
    if (i === except || m.players[i].sentOff) continue;
    const p = m.players[i];
    let score: number;
    if (m.owner >= 0) {
      const dx = p.x - ball.x;
      const dy = p.y - ball.y;
      score = Math.sqrt(dx * dx + dy * dy) / p.sprintSpeed;
    } else {
      score = m.interceptTime(p);
    }
    if ((p.x - ball.x) * team.dir > 15) score += 0.4;
    if (p.grounded) score += 1;
    if (score < bestScore) {
      bestScore = score;
      best = i;
    }
  }
  return best;
}
