import type { PlayerStats, TeamData, TeamSummary, WorldIndex } from '../types/contracts';

/**
 * Двухуровневая база: лёгкий `world_index.json` и файлы лиг, которые грузятся по первому обращению.
 * Данным из файлов не доверяем: команда с неполным или испорченным составом — ошибка.
 */

export { resolveMatchKits } from './kits';

const STAT_KEYS: readonly (keyof PlayerStats)[] = [
  'spd', 'acc', 'sta', 'str', 'dri', 'pas', 'sho', 'pow', 'cur', 'hea', 'tac', 'awr', 'agg', 'ref', 'hnd',
];

export class TeamRepository {
  private index: Promise<WorldIndex> | null = null;
  /** Файлы составов по пути: лиги и сборные конфедераций. */
  private readonly files = new Map<string, Promise<TeamData[]>>();

  constructor(private readonly base: string, private readonly signal?: AbortSignal) {}

  loadIndex(): Promise<WorldIndex> {
    this.index ??= this.fetchJson('world_index.json').then((raw) => {
      const index = raw as WorldIndex;
      if (!Array.isArray(index?.teams) || !Array.isArray(index?.leagues)) throw new Error('world_index.json: нет списков');
      return index;
    }).catch((error: unknown) => {
      this.index = null;
      throw error;
    });
    return this.index;
  }

  /** Команды лиги с составами; повторный вызов берёт из кэша. */
  loadLeague(leagueId: string): Promise<TeamData[]> {
    return this.loadTeams(`leagues/${encodeURIComponent(leagueId)}.json`);
  }

  private loadTeams(path: string): Promise<TeamData[]> {
    let file = this.files.get(path);
    if (!file) {
      file = this.fetchJson(path).then((raw) => {
        const teams = (raw as { teams?: unknown })?.teams;
        if (!Array.isArray(teams)) throw new Error(`${path}: нет списка команд`);
        return (teams as TeamData[]).filter((team) => team.rosterStatus !== 'pending_import').map(check);
      }).catch((error: unknown) => {
        this.files.delete(path);
        throw error;
      });
      this.files.set(path, file);
    }
    return file;
  }

  async summary(teamId: string): Promise<TeamSummary> {
    const found = (await this.loadIndex()).teams.find((team) => team.id === teamId);
    if (!found) throw new Error(`Нет команды ${teamId}`);
    return found;
  }

  /** Команда с составом. Бросает, если её нет или состав ещё не импортирован. */
  async loadTeam(teamId: string): Promise<TeamData> {
    const { leagueId } = await this.summary(teamId);
    const teams = leagueId === null ? await this.loadNational(teamId) : await this.loadLeague(leagueId);
    const team = teams.find((t) => t.id === teamId);
    if (!team) throw new Error(`Состав ${teamId} ещё не импортирован`);
    return team;
  }

  /** Сборные лежат по файлу на конфедерацию. */
  private async loadNational(teamId: string): Promise<TeamData[]> {
    const found = (await this.loadIndex()).nationalTeams.find((team) => team.id === teamId);
    if (!found) throw new Error(`Нет сборной ${teamId}`);
    return this.loadTeams(`national/${found.confederation.toLowerCase()}.json`);
  }

  private async fetchJson(path: string): Promise<unknown> {
    const response = await fetch(`${this.base}${path}`, { signal: this.signal });
    if (!response.ok) throw new Error(`${path}: ${response.status}`);
    return response.json();
  }
}

function check(team: TeamData): TeamData {
  const { players } = team;
  const valid = Array.isArray(players) && players.length >= 16 && players[0].position === 'GK'
    && players.every((p) => STAT_KEYS.every((key) => p.stats[key] >= 1 && p.stats[key] <= 99));
  if (!valid) throw new Error(`Состав ${team.id} испорчен`);
  return team;
}
