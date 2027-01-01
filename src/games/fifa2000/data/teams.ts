import type { PlayerData, PlayerStats, PlayerTrait, Position, TeamData } from '../types/contracts';

/**
 * Тестовые составы сезона 1999/2000. Характеристики — игровая оценка, номера и стоимость
 * приблизительны: сверить при сборке полной базы клубов.
 */

const SKIN_LIGHT = '#ecbc94';
const SKIN_TAN = '#d49c6c';
const SKIN_DARK = '#8a5634';
const HAIR_DARK = '#2c1c14';
const HAIR_BROWN = '#5c3a20';
const HAIR_FAIR = '#c89848';
const HAIR_NONE = '#c08c60';

/** spd acc sta str dri pas sho pow cur hea tac awr agg ref hnd */
type StatRow = readonly [
  number, number, number, number, number, number, number, number,
  number, number, number, number, number, number, number,
];

function stats(r: StatRow): PlayerStats {
  return {
    spd: r[0], acc: r[1], sta: r[2], str: r[3], dri: r[4], pas: r[5], sho: r[6], pow: r[7],
    cur: r[8], hea: r[9], tac: r[10], awr: r[11], agg: r[12], ref: r[13], hnd: r[14],
  };
}

function player(
  team: string, shirtNumber: number, name: string, shortName: string, position: Position,
  age: number, nationality: string, skinColor: string, hairColor: string,
  row: StatRow, traits: PlayerTrait[] = [],
): PlayerData {
  const s = stats(row);
  const rating = position === 'GK'
    ? (s.ref + s.hnd + s.awr) / 3
    : (s.spd + s.dri + s.pas + s.awr + Math.max(s.sho, s.tac)) / 5;
  const value = Math.round(Math.max(1, (rating - 60) ** 2 / 20)) * 1_000_000;
  return {
    id: `${team}-${shirtNumber}`, name, shortName, shirtNumber, age, nationality, position,
    stats: s, traits, value, wage: Math.round(value / 500), skinColor, hairColor,
  };
}

const RMA = 'real-madrid';
const JUV = 'juventus';

/** Порядок состава: GK, защита справа налево, полузащита справа налево, нападение. */
export const REAL_MADRID: TeamData = {
  id: RMA,
  name: 'Real Madrid',
  shortName: 'RMA',
  kind: 'club',
  country: 'ESP',
  leagueId: 'esp-1',
  formation: '4-4-2',
  kitHome: { pattern: 'plain', shirt: '#f6f6fa', shirtAlt: '#f6f6fa', shorts: '#e4e6f0', socks: '#f6f6fa' },
  kitAway: { pattern: 'plain', shirt: '#20242c', shirtAlt: '#20242c', shorts: '#20242c', socks: '#20242c' },
  kitKeeper: { pattern: 'plain', shirt: '#38b0a0', shirtAlt: '#38b0a0', shorts: '#1c2430', socks: '#38b0a0' },
  budget: 60_000_000,
  players: [
    player(RMA, 27, 'Iker Casillas', 'CASILLAS', 'GK', 18, 'ESP', SKIN_LIGHT, HAIR_DARK,
      [55, 62, 65, 62, 40, 58, 20, 66, 40, 30, 20, 76, 40, 88, 80]),
    player(RMA, 2, 'Michel Salgado', 'SALGADO', 'DF', 24, 'ESP', SKIN_LIGHT, HAIR_DARK,
      [82, 80, 88, 74, 72, 72, 48, 68, 60, 62, 80, 76, 88, 15, 12], ['engine']),
    player(RMA, 4, 'Fernando Hierro', 'HIERRO', 'DF', 31, 'ESP', SKIN_LIGHT, HAIR_BROWN,
      [66, 62, 74, 86, 68, 84, 78, 90, 76, 88, 88, 90, 80, 15, 12], ['captain', 'penaltyTaker', 'power_shot']),
    player(RMA, 15, 'Ivan Campo', 'I. CAMPO', 'DF', 25, 'ESP', SKIN_LIGHT, HAIR_BROWN,
      [68, 66, 74, 80, 56, 66, 40, 70, 42, 80, 78, 72, 78, 15, 12]),
    player(RMA, 3, 'Roberto Carlos', 'R. CARLOS', 'DF', 26, 'BRA', SKIN_DARK, HAIR_DARK,
      [94, 93, 92, 78, 82, 80, 76, 98, 92, 58, 80, 78, 76, 15, 12], ['speedster', 'freeKick', 'power_shot', 'leftFooted']),
    player(RMA, 8, 'Steve McManaman', 'MCMANAMAN', 'MF', 27, 'ENG', SKIN_LIGHT, HAIR_FAIR,
      [82, 80, 86, 62, 88, 80, 72, 70, 74, 54, 52, 78, 48, 15, 12], ['dribbler']),
    player(RMA, 6, 'Fernando Redondo', 'REDONDO', 'MF', 30, 'ARG', SKIN_LIGHT, HAIR_BROWN,
      [68, 70, 80, 80, 86, 90, 62, 72, 74, 68, 84, 92, 74, 15, 12], ['playmaker']),
    player(RMA, 24, 'Ivan Helguera', 'HELGUERA', 'MF', 24, 'ESP', SKIN_LIGHT, HAIR_DARK,
      [72, 70, 82, 80, 68, 76, 66, 74, 60, 82, 80, 78, 74, 15, 12]),
    player(RMA, 11, 'Savio', 'SAVIO', 'MF', 25, 'BRA', SKIN_TAN, HAIR_DARK,
      [86, 88, 78, 56, 88, 78, 74, 74, 80, 44, 40, 74, 42, 15, 12], ['dribbler', 'crosser', 'leftFooted']),
    player(RMA, 7, 'Raul', 'RAUL', 'FW', 22, 'ESP', SKIN_LIGHT, HAIR_DARK,
      [84, 88, 84, 66, 90, 84, 93, 80, 86, 78, 42, 95, 50, 15, 12], ['poacher', 'curve_shot', 'leftFooted']),
    player(RMA, 9, 'Fernando Morientes', 'MORIENTES', 'FW', 23, 'ESP', SKIN_LIGHT, HAIR_DARK,
      [76, 76, 80, 80, 76, 72, 86, 84, 72, 93, 40, 86, 56, 15, 12], ['aerial', 'poacher']),
    player(RMA, 1, 'Bodo Illgner', 'ILLGNER', 'GK', 32, 'GER', SKIN_LIGHT, HAIR_FAIR,
      [48, 52, 60, 78, 35, 56, 18, 70, 36, 32, 20, 80, 44, 80, 80]),
    player(RMA, 14, 'Guti', 'GUTI', 'MF', 23, 'ESP', SKIN_LIGHT, HAIR_FAIR,
      [72, 74, 74, 62, 82, 86, 76, 72, 82, 56, 52, 78, 60, 15, 12], ['playmaker', 'leftFooted']),
    player(RMA, 19, 'Nicolas Anelka', 'ANELKA', 'FW', 20, 'FRA', SKIN_DARK, HAIR_NONE,
      [93, 92, 76, 72, 86, 70, 84, 82, 74, 66, 30, 78, 46, 15, 12], ['speedster']),
  ],
};

export const JUVENTUS: TeamData = {
  id: JUV,
  name: 'Juventus',
  shortName: 'JUV',
  kind: 'club',
  country: 'ITA',
  leagueId: 'ita-1',
  formation: '3-5-2',
  kitHome: { pattern: 'stripes', shirt: '#16181e', shirtAlt: '#f4f4f4', shorts: '#16181e', socks: '#16181e' },
  kitAway: { pattern: 'plain', shirt: '#2448b0', shirtAlt: '#2448b0', shorts: '#2448b0', socks: '#f0c830' },
  kitKeeper: { pattern: 'plain', shirt: '#f0a020', shirtAlt: '#f0a020', shorts: '#16181e', socks: '#f0a020' },
  budget: 55_000_000,
  players: [
    player(JUV, 1, 'Edwin van der Sar', 'VAN DER SAR', 'GK', 28, 'NED', SKIN_LIGHT, HAIR_BROWN,
      [54, 56, 64, 72, 46, 74, 20, 72, 44, 34, 20, 84, 36, 86, 84]),
    player(JUV, 2, 'Ciro Ferrara', 'FERRARA', 'DF', 32, 'ITA', SKIN_LIGHT, HAIR_DARK,
      [68, 68, 74, 84, 58, 68, 40, 72, 44, 86, 88, 88, 78, 15, 12]),
    player(JUV, 13, 'Mark Iuliano', 'IULIANO', 'DF', 26, 'ITA', SKIN_TAN, HAIR_DARK,
      [72, 70, 76, 84, 56, 62, 38, 70, 40, 84, 84, 78, 84, 15, 12]),
    player(JUV, 4, 'Paolo Montero', 'MONTERO', 'DF', 28, 'URU', SKIN_TAN, HAIR_DARK,
      [74, 72, 78, 86, 60, 70, 42, 76, 48, 82, 88, 82, 97, 15, 12], ['ballWinner', 'leftFooted']),
    player(JUV, 7, 'Gianluca Pessotto', 'PESSOTTO', 'MF', 29, 'ITA', SKIN_LIGHT, HAIR_BROWN,
      [76, 76, 88, 66, 70, 78, 54, 66, 72, 58, 78, 78, 62, 15, 12], ['crosser']),
    player(JUV, 19, 'Gianluca Zambrotta', 'ZAMBROTTA', 'MF', 22, 'ITA', SKIN_LIGHT, HAIR_DARK,
      [88, 86, 90, 72, 82, 76, 62, 72, 72, 58, 72, 74, 66, 15, 12], ['engine']),
    player(JUV, 8, 'Antonio Conte', 'CONTE', 'MF', 30, 'ITA', SKIN_LIGHT, HAIR_NONE,
      [72, 72, 90, 74, 70, 78, 72, 76, 66, 72, 78, 84, 80, 15, 12], ['captain', 'engine']),
    player(JUV, 26, 'Edgar Davids', 'DAVIDS', 'MF', 26, 'NED', SKIN_DARK, HAIR_DARK,
      [84, 88, 97, 84, 86, 82, 68, 82, 72, 54, 92, 84, 95, 15, 12], ['ballWinner', 'engine', 'leftFooted']),
    player(JUV, 21, 'Zinedine Zidane', 'ZIDANE', 'MF', 27, 'FRA', SKIN_TAN, HAIR_NONE,
      [76, 78, 80, 82, 97, 96, 84, 84, 92, 80, 54, 95, 62, 15, 12], ['playmaker', 'dribbler', 'freeKick', 'curve_shot', 'penaltyTaker']),
    player(JUV, 9, 'Filippo Inzaghi', 'F. INZAGHI', 'FW', 26, 'ITA', SKIN_LIGHT, HAIR_DARK,
      [82, 86, 76, 66, 72, 64, 90, 76, 68, 84, 28, 97, 52, 15, 12], ['poacher']),
    player(JUV, 10, 'Alessandro Del Piero', 'DEL PIERO', 'FW', 24, 'ITA', SKIN_LIGHT, HAIR_DARK,
      [82, 86, 78, 64, 92, 88, 88, 80, 96, 62, 36, 88, 44, 15, 12], ['freeKick', 'dribbler', 'curve_shot', 'penaltyTaker']),
    player(JUV, 12, 'Michelangelo Rampulla', 'RAMPULLA', 'GK', 37, 'ITA', SKIN_LIGHT, HAIR_DARK,
      [44, 46, 54, 74, 32, 54, 16, 66, 32, 30, 18, 76, 40, 74, 76]),
    player(JUV, 20, 'Alessio Tacchinardi', 'TACCHINARDI', 'MF', 24, 'ITA', SKIN_LIGHT, HAIR_DARK,
      [72, 70, 84, 80, 68, 78, 64, 80, 62, 74, 82, 80, 78, 15, 12]),
    player(JUV, 16, 'Darko Kovacevic', 'KOVACEVIC', 'FW', 25, 'YUG', SKIN_LIGHT, HAIR_DARK,
      [74, 74, 78, 88, 68, 62, 84, 86, 64, 90, 36, 80, 74, 15, 12], ['aerial']),
  ],
};
