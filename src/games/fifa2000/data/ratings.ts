import type { PlayerData } from '../types/contracts';

/** Общая оценка игрока по позиции; та же формула, что в `tools/import-season.mjs`. */
export function playerOverall({ position, stats: s }: PlayerData): number {
  const value = position === 'GK' ? (s.ref * 2 + s.hnd * 2 + s.awr) / 5
    : position === 'DF' ? (s.tac * 2 + s.awr + s.hea + s.str + s.spd) / 6
      : position === 'MF' ? (s.pas * 2 + s.dri + s.awr + s.sta + (s.tac + s.sho) / 2) / 6
        : (s.sho * 2 + s.spd + s.dri + s.awr + (s.hea + s.acc) / 2) / 6;
  return Math.round(value);
}
