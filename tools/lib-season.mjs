/** Общее для импорта и проверки данных сезона. */

export const STAT_KEYS = [
  'spd', 'acc', 'sta', 'str', 'dri', 'pas', 'sho', 'pow', 'cur', 'hea', 'tac', 'awr', 'agg', 'ref', 'hnd',
];
export const FORMATIONS = {
  '4-4-2': [4, 4, 2], '4-3-3': [4, 3, 3], '3-5-2': [3, 5, 2], '4-5-1': [4, 5, 1], '5-3-2': [5, 3, 2],
};
export const PATTERNS = ['plain', 'stripes', 'hoops', 'sash', 'halves'];
export const MIN_SQUAD = 16;
export const MAX_SQUAD = 22;
export const MIN_KEEPERS = 2;
/**
 * Доля сгенерированных игроков в клубе. Высшие лиги топ-5 и сборные (`null`) — только настоящие игроки.
 * Остальные высшие лиги добирают недостающих до четверти заявки, вторые лиги — до половины,
 * третьи лиги и клубы-представители (`continental_rep`) могут быть расчётными целиком.
 */
export const TOP5_LEAGUES = new Set(['en_t1', 'es_t1', 'it_t1', 'de_t1', 'fr_t1']);
export const FICTIONAL_LIMIT = { 1: 0.25, 2: 0.5, 3: 1 };
export const fictionalLimit = (league) => {
  if (!league || TOP5_LEAGUES.has(league.id)) return 0;
  return league.kind === 'continental_rep' ? 1 : FICTIONAL_LIMIT[league.tier] ?? 0;
};
/** Малые страны играют слабее высших лиг своего тира. */
export const strengthTier = (league) => (league?.kind === 'continental_rep' ? 2 : league.tier);
/** Тот же порог, что `KIT_CLASH` в `src/games/fifa2000/data/kits.ts`. */
export const KIT_CLASH = 90;

export function kitDistance(a, b) {
  let sum = 0;
  for (let shift = 0; shift <= 16; shift += 8) {
    const mean = (k) => {
      const main = (parseInt(k.shirt.slice(1), 16) >> shift) & 255;
      const alt = (parseInt(k.shirtAlt.slice(1), 16) >> shift) & 255;
      return k.pattern === 'plain' ? main : (main + alt) / 2;
    };
    sum += (mean(a) - mean(b)) ** 2;
  }
  return Math.sqrt(sum);
}
