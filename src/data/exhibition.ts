import type { MatchRequest, TeamData, TeamSide } from '../types/contracts';
import { JUVENTUS, REAL_MADRID } from './teams';

/** Товарищеский матч: первые 11 игроков состава — старт, остальные — запас. */
export function createExhibition(
  seed: number,
  humanSide: TeamSide | null = 'home',
  home: TeamData = REAL_MADRID,
  away: TeamData = JUVENTUS,
): MatchRequest {
  const ids = (team: TeamData, from: number, to?: number): string[] =>
    team.players.slice(from, to).map((p) => p.id);
  return {
    matchId: `exhibition-${seed}`,
    seed,
    home,
    away,
    homeLineup: ids(home, 0, 11),
    awayLineup: ids(away, 0, 11),
    homeBench: ids(home, 11),
    awayBench: ids(away, 11),
    humanSide,
    rules: {
      halfMinutes: 4, offsides: false, fouls: false, cards: false, injuries: false,
      fatigue: true, knockout: false, goldenGoal: false,
    },
    style: 'arcade',
    difficulty: 'professional',
    weather: 'clear',
    camera: 'iso',
  };
}
