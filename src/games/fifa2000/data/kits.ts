import type { KitColors, MatchKits, TeamSummary } from '../types/contracts';

type KitPair = Pick<TeamSummary, 'homeKit' | 'awayKit'>;

/** Разведение форм по цветам перед матчем. */

/** Формы ближе этого считаются сливающимися. */
export const KIT_CLASH = 90;

function solid(shirt: string, shorts: string): KitColors {
  return { pattern: 'plain', shirt, shirtAlt: shirt, shorts, socks: shirt };
}

const KEEPER_KITS: readonly KitColors[] = [
  solid('#38b0a0', '#1c2430'), solid('#f0a020', '#16181e'), solid('#8ad030', '#16181e'),
  solid('#b050c8', '#16181e'), solid('#6c7684', '#16181e'), solid('#16181e', '#16181e'),
];

/** Взвешенное расстояние между средними цветами футболок с учётом узора. */
export function kitDistance(a: KitColors, b: KitColors): number {
  let sum = 0;
  for (let shift = 0; shift <= 16; shift += 8) {
    const mean = (k: KitColors): number => {
      const main = (parseInt(k.shirt.slice(1), 16) >> shift) & 255;
      const alt = (parseInt(k.shirtAlt.slice(1), 16) >> shift) & 255;
      return k.pattern === 'plain' ? main : (main + alt) / 2;
    };
    sum += (mean(a) - mean(b)) ** 2;
  }
  return Math.sqrt(sum);
}

/** Вратарская форма, самая далёкая от всех уже надетых. */
function keeperKit(worn: readonly KitColors[]): KitColors {
  let best = KEEPER_KITS[0];
  let bestGap = -1;
  for (const kit of KEEPER_KITS) {
    const gap = Math.min(...worn.map((other) => kitDistance(kit, other)));
    // Порядок списка — предпочтение: следующую берём, только если она заметно лучше.
    if (gap > bestGap && bestGap < KIT_CLASH) {
      best = kit;
      bestGap = gap;
    }
  }
  return best;
}

/**
 * Каждая сторона выбирает основную или запасную (`*Alternate`). Если выбранная форма гостей сливается
 * с формой хозяев, гости берут другую; если сливаются обе — ту, что дальше, а при полном совпадении —
 * однотонную контрастную.
 */
export function resolveMatchKits(
  home: KitPair, away: KitPair, homeAlternate = false, awayAlternate = false,
): MatchKits {
  const first = homeAlternate ? home.awayKit : home.homeKit;
  let second = awayAlternate ? away.awayKit : away.homeKit;
  const other = awayAlternate ? away.homeKit : away.awayKit;
  if (kitDistance(first, second) < KIT_CLASH) {
    if (kitDistance(first, other) > kitDistance(first, second)) second = other;
    if (kitDistance(first, second) < KIT_CLASH) {
      const light = kitDistance(first, solid('#ffffff', '#ffffff')) > kitDistance(first, solid('#1c2430', '#1c2430'));
      second = light ? solid('#f4f4f4', '#f4f4f4') : solid('#1c2430', '#1c2430');
    }
  }
  const homeKeeper = keeperKit([first, second]);
  const awayKeeper = keeperKit([first, second, homeKeeper]);
  return { home: first, away: second, homeKeeper, awayKeeper };
}
