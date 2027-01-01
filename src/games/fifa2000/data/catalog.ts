/**
 * Обход мировой пирамиды из `world_index.json`: конфедерация → страна → лига → команда.
 * Фильтр «только играбельные» оставляет ветки, где есть хотя бы один состав. Зовётся по нажатию.
 */
import type {
  ConfederationId, CountryData, LeagueData, TeamSummary, WorldIndex,
} from '../types/contracts';

/** Лига или раздел сборных страны. */
export interface Division {
  id: string;
  name: string;
  /** `null` — сборные. */
  league: LeagueData | null;
  teams: TeamSummary[];
}

export interface Country {
  data: CountryData;
  divisions: Division[];
}

export interface Confederation {
  id: ConfederationId;
  countries: Country[];
}

export interface Place {
  confederation: number;
  country: number;
  division: number;
  team: number;
}

export function isPlayable(team: TeamSummary): boolean {
  return team.ratings !== null && team.rosterStatus !== 'pending_import';
}

export class Catalog {
  /** Вся пирамида. */
  readonly world: readonly Confederation[];
  /** Только ветки с составами. */
  readonly playable: readonly Confederation[];

  constructor(index: WorldIndex) {
    const clubs = new Map<string, TeamSummary[]>();
    for (const team of index.teams) {
      if (team.leagueId === null) continue;
      let list = clubs.get(team.leagueId);
      if (!list) clubs.set(team.leagueId, list = []);
      list.push(team);
    }
    const leagues = new Map(index.leagues.map((league) => [league.id, league]));
    this.world = index.confederations.map(({ id }) => ({
      id,
      countries: index.countries
        .filter((country) => country.confederation === id)
        .map((data) => ({ data, divisions: divisions(data, leagues, clubs, index) }))
        .sort((a, b) => a.data.name.localeCompare(b.data.name)),
    })).filter((confederation) => confederation.countries.length > 0);
    this.playable = this.world.map((confederation) => ({
      id: confederation.id,
      countries: confederation.countries.map((country) => ({
        data: country.data,
        divisions: country.divisions
          .map((division) => ({ ...division, teams: division.teams.filter(isPlayable) }))
          .filter((division) => division.teams.length > 0),
      })).filter((country) => country.divisions.length > 0),
    })).filter((confederation) => confederation.countries.length > 0);
  }

  /** Где в дереве стоит команда; `null`, если фильтр её убрал. */
  find(tree: readonly Confederation[], teamId: string): Place | null {
    for (let a = 0; a < tree.length; a++) {
      for (let b = 0; b < tree[a].countries.length; b++) {
        const { divisions: list } = tree[a].countries[b];
        for (let c = 0; c < list.length; c++) {
          const team = list[c].teams.findIndex((t) => t.id === teamId);
          if (team >= 0) return { confederation: a, country: b, division: c, team };
        }
      }
    }
    return null;
  }
}

function divisions(
  country: CountryData, leagues: ReadonlyMap<string, LeagueData>,
  clubs: ReadonlyMap<string, TeamSummary[]>, index: WorldIndex,
): Division[] {
  const list: Division[] = [];
  for (const id of country.leagueIds) {
    const league = leagues.get(id);
    if (league) list.push({ id, name: league.name, league, teams: clubs.get(id) ?? [] });
  }
  list.sort((a, b) => a.league!.tier - b.league!.tier);
  const national = index.nationalTeams.find((team) => team.id === country.nationalTeamId);
  if (national) {
    // Сборная без состава остаётся в мире, но фильтр играбельных её скрывает.
    const summary = index.teams.find((team) => team.id === national.id);
    list.push({
      id: national.id,
      name: 'NATIONAL TEAMS',
      league: null,
      teams: [summary ?? {
        id: national.id, name: national.name, shortName: country.id, countryId: country.id,
        leagueId: null, tier: null, prestige: 0, budget: 0, defaultFormation: '4-4-2', ratings: null,
        homeKit: BLANK_KIT, awayKit: BLANK_KIT, rosterStatus: 'pending_import',
      }],
    });
  }
  return list;
}

const BLANK_KIT = { pattern: 'plain', shirt: '#6c7684', shirtAlt: '#6c7684', shorts: '#3a4450', socks: '#6c7684' } as const;
