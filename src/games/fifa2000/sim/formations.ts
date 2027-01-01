import type { Formation, Position } from '../types/contracts';
import { PITCH_H, PITCH_W } from '../core/constants';
import type { TeamState } from './matchState';

/**
 * Расстановки в «кадре атаки» команды: u — от своих ворот (0) к чужим (1),
 * v — от левого края (0) к правому (1). Порядок слотов совпадает с порядком состава.
 */

export interface Slot {
  readonly role: Position;
  readonly u: number;
  readonly v: number;
}

const s = (role: Position, u: number, v: number): Slot => ({ role, u, v });
const GK = s('GK', 0.02, 0.5);

export const FORMATIONS: Readonly<Record<Formation, readonly Slot[]>> = {
  '4-4-2': [
    GK,
    s('DF', 0.22, 0.86), s('DF', 0.17, 0.62), s('DF', 0.17, 0.38), s('DF', 0.22, 0.14),
    s('MF', 0.47, 0.87), s('MF', 0.4, 0.6), s('MF', 0.42, 0.4), s('MF', 0.47, 0.13),
    s('FW', 0.69, 0.6), s('FW', 0.69, 0.4),
  ],
  '4-3-3': [
    GK,
    s('DF', 0.22, 0.86), s('DF', 0.17, 0.62), s('DF', 0.17, 0.38), s('DF', 0.22, 0.14),
    s('MF', 0.43, 0.72), s('MF', 0.37, 0.5), s('MF', 0.43, 0.28),
    s('FW', 0.66, 0.14), s('FW', 0.66, 0.86), s('FW', 0.71, 0.5),
  ],
  '3-5-2': [
    GK,
    s('DF', 0.18, 0.74), s('DF', 0.16, 0.5), s('DF', 0.18, 0.26),
    s('MF', 0.42, 0.09), s('MF', 0.42, 0.91), s('MF', 0.38, 0.64), s('MF', 0.38, 0.36), s('MF', 0.53, 0.5),
    s('FW', 0.69, 0.62), s('FW', 0.69, 0.38),
  ],
  '4-5-1': [
    GK,
    s('DF', 0.22, 0.86), s('DF', 0.17, 0.62), s('DF', 0.17, 0.38), s('DF', 0.22, 0.14),
    s('MF', 0.5, 0.88), s('MF', 0.4, 0.66), s('MF', 0.36, 0.5), s('MF', 0.4, 0.34), s('MF', 0.5, 0.12),
    s('FW', 0.7, 0.5),
  ],
  '5-3-2': [
    GK,
    s('DF', 0.26, 0.9), s('DF', 0.17, 0.7), s('DF', 0.15, 0.5), s('DF', 0.17, 0.3), s('DF', 0.26, 0.1),
    s('MF', 0.42, 0.72), s('MF', 0.38, 0.5), s('MF', 0.42, 0.28),
    s('FW', 0.68, 0.6), s('FW', 0.68, 0.4),
  ],
};

/** Порядок переключения в меню паузы. */
export const FORMATION_CYCLE: readonly Formation[] = ['4-4-2', '4-3-3', '3-5-2'];

/** Насколько линия следует за мячом по длине поля и в каких пределах держится. */
function shiftFactor(role: Position): number {
  return role === 'DF' ? 0.52 : role === 'MF' ? 0.6 : 0.5;
}
function minU(role: Position): number {
  return role === 'DF' ? 0.09 : role === 'MF' ? 0.16 : 0.36;
}
function maxU(role: Position): number {
  return role === 'DF' ? 0.56 : role === 'MF' ? 0.8 : 0.92;
}

/** Пересчитывает якоря команды: блок смещается за мячом, в обороне сжимается, в атаке раскрывается. */
export function updateAnchors(team: TeamState, ballX: number, ballY: number, attacking: boolean): void {
  const dir = team.dir;
  const ballU = dir > 0 ? ballX / PITCH_W : 1 - ballX / PITCH_W;
  const ballV = dir > 0 ? ballY / PITCH_H : 1 - ballY / PITCH_H;
  const slots = team.slots;
  const width = attacking ? 1 : 0.76;
  const slide = attacking ? 0.16 : 0.34;
  const push = attacking ? 0.05 : -0.05;

  for (let i = 1; i < 11; i++) {
    const slot = slots[i];
    let u = slot.u + (ballU - 0.5) * shiftFactor(slot.role) + push;
    const lo = minU(slot.role);
    const hi = maxU(slot.role);
    u = u < lo ? lo : u > hi ? hi : u;
    let v = 0.5 + (slot.v - 0.5) * width + (ballV - 0.5) * slide;
    v = v < 0.05 ? 0.05 : v > 0.95 ? 0.95 : v;
    team.anchorX[i] = (dir > 0 ? u : 1 - u) * PITCH_W;
    team.anchorY[i] = (dir > 0 ? v : 1 - v) * PITCH_H;
  }
}
