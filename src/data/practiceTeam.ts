import type { KitColors, PlayerData } from '../types/contracts';

/** Вымышленные данные тестовой сцены. Реальная база сезона 1999/2000 — отдельный спринт. */

export const PRACTICE_KIT: KitColors = {
  pattern: 'stripes',
  shirt: '#d42a34',
  shirtAlt: '#f4f4f4',
  shorts: '#20264a',
  socks: '#d42a34',
};

export const PRACTICE_PLAYER: PlayerData = {
  id: 'practice-10',
  name: 'Test Striker',
  shortName: 'STRIKER',
  shirtNumber: 10,
  age: 24,
  nationality: 'INT',
  position: 'FW',
  stats: {
    spd: 85, acc: 84, sta: 78, str: 70, dri: 86, pas: 80, sho: 86, pow: 82,
    cur: 84, hea: 68, tac: 35, awr: 82, agg: 55, ref: 15, hnd: 12,
  },
  traits: ['poacher', 'dribbler'],
  value: 20_000_000,
  wage: 40_000,
  skinColor: '#e0a878',
  hairColor: '#4a2c18',
};
