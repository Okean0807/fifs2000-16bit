import type { MatchMode, MatchRequest, TeamData, TeamSide } from '../types/contracts';
import { resolveMatchKits } from './kits';

/** Пара, с которой открывается выбор команд. */
export const DEFAULT_HOME = 'es_real_madrid';
export const DEFAULT_AWAY = 'it_juventus';

/** Запасных в заявке. */
const BENCH = 7;

export interface ExhibitionOptions {
  mode?: MatchMode;
  humanSide?: TeamSide | null;
  homeAlternate?: boolean;
  awayAlternate?: boolean;
}

/** Товарищеский матч: первые 11 игроков состава — старт, следующие семь — запас. */
export function createExhibition(
  seed: number, home: TeamData, away: TeamData, options: ExhibitionOptions = {},
): MatchRequest {
  const ids = (team: TeamData, from: number, to: number): string[] =>
    team.players.slice(from, to).map((p) => p.id);
  return {
    matchId: `exhibition-${seed}`,
    mode: options.mode ?? 'match',
    seed,
    home,
    away,
    kits: resolveMatchKits(home, away, options.homeAlternate, options.awayAlternate),
    homeLineup: ids(home, 0, 11),
    awayLineup: ids(away, 0, 11),
    homeBench: ids(home, 11, 11 + BENCH),
    awayBench: ids(away, 11, 11 + BENCH),
    humanSide: options.humanSide === undefined ? 'home' : options.humanSide,
    rules: {
      halfMinutes: 4, offsides: true, fouls: true, cards: true, injuries: true,
      fatigue: true, knockout: false, goldenGoal: false,
    },
    style: 'arcade',
    difficulty: 'pro',
    weather: 'clear',
    camera: 'iso',
  };
}
