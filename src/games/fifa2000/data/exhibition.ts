import type { Formation, MatchMode, MatchRequest, TeamData, TeamSide } from '../types/contracts';
import { resolveMatchKits } from './kits';

/** Пара, с которой открывается выбор команд. */
export const DEFAULT_HOME = 'es_real_madrid';
export const DEFAULT_AWAY = 'it_juventus';

/** Запасных в заявке. */
export const BENCH = 7;

export interface ExhibitionOptions {
  mode?: MatchMode;
  humanSide?: TeamSide | null;
  homeAlternate?: boolean;
  awayAlternate?: boolean;
  /** Заявка, собранная игроком; без неё — порядок состава и схема команды. */
  homeSetup?: TeamSetup;
  awaySetup?: TeamSetup;
}

export interface TeamSetup {
  formation: Formation;
  /** Id всех игроков: 11 старта по местам схемы, семь запасных, остальные. */
  order: readonly string[];
}

/** Товарищеский матч: первые 11 игроков состава — старт, следующие семь — запас. */
export function createExhibition(
  seed: number, home: TeamData, away: TeamData, options: ExhibitionOptions = {},
): MatchRequest {
  const order = (team: TeamData, setup?: TeamSetup): readonly string[] =>
    setup?.order ?? team.players.map((p) => p.id);
  const homeOrder = order(home, options.homeSetup);
  const awayOrder = order(away, options.awaySetup);
  return {
    matchId: `exhibition-${seed}`,
    mode: options.mode ?? 'match',
    seed,
    home,
    away,
    kits: resolveMatchKits(home, away, options.homeAlternate, options.awayAlternate),
    homeFormation: options.homeSetup?.formation ?? home.defaultFormation,
    awayFormation: options.awaySetup?.formation ?? away.defaultFormation,
    homeLineup: homeOrder.slice(0, 11),
    awayLineup: awayOrder.slice(0, 11),
    homeBench: homeOrder.slice(11, 11 + BENCH),
    awayBench: awayOrder.slice(11, 11 + BENCH),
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
