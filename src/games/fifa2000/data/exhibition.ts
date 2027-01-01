import type { MatchRequest, TeamData, TeamSide } from '../types/contracts';
import { resolveMatchKits } from './kits';

/** Пара быстрого матча, пока нет экрана выбора команд. */
export const DEFAULT_HOME = 'es_real_madrid';
export const DEFAULT_AWAY = 'it_juventus';

/** Запасных в заявке. */
const BENCH = 7;

/** Товарищеский матч: первые 11 игроков состава — старт, следующие семь — запас. */
export function createExhibition(
  seed: number, home: TeamData, away: TeamData, humanSide: TeamSide | null = 'home',
): MatchRequest {
  const ids = (team: TeamData, from: number, to: number): string[] =>
    team.players.slice(from, to).map((p) => p.id);
  return {
    matchId: `exhibition-${seed}`,
    seed,
    home,
    away,
    kits: resolveMatchKits(home, away),
    homeLineup: ids(home, 0, 11),
    awayLineup: ids(away, 0, 11),
    homeBench: ids(home, 11, 11 + BENCH),
    awayBench: ids(away, 11, 11 + BENCH),
    humanSide,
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
