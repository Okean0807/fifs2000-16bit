/**
 * Единственный мост между ядрами `src/sim/` (матч) и `src/season/` (турниры, экономика).
 * Здесь только типы: никакой логики и никаких импортов.
 */

// ───────────────────────── Игроки ─────────────────────────

export type Position = 'GK' | 'DF' | 'MF' | 'FW';

export type PlayerTrait =
  | 'captain'
  | 'playmaker'
  | 'poacher'
  | 'speedster'
  | 'dribbler'
  | 'power_shot'
  | 'curve_shot'
  | 'freeKick'
  | 'penaltyTaker'
  | 'aerial'
  | 'crosser'
  | 'ballWinner'
  | 'engine'
  | 'leftFooted'
  | 'injuryProne'
  | 'penaltyStopper';

/** Все характеристики — целые 1..99. */
export interface PlayerStats {
  /** Максимальная скорость. */
  spd: number;
  /** Ускорение. */
  acc: number;
  /** Выносливость. */
  sta: number;
  /** Физическая сила. */
  str: number;
  /** Дриблинг. */
  dri: number;
  /** Пас. */
  pas: number;
  /** Точность удара. */
  sho: number;
  /** Сила удара. */
  pow: number;
  /** Подкрутка. */
  cur: number;
  /** Игра головой. */
  hea: number;
  /** Отбор. */
  tac: number;
  /** Выбор позиции. */
  awr: number;
  /** Агрессия. */
  agg: number;
  /** Реакция (вратарь). */
  ref: number;
  /** Игра руками (вратарь). */
  hnd: number;
}

/** Оттенки кожи и волос спрайта: игровая условность, в исторических источниках их нет. */
export type SkinTone = 'light' | 'tan' | 'dark';
export type HairColor = 'black' | 'brown' | 'fair' | 'ginger' | 'shaved';

export interface PlayerData {
  id: string;
  name: string;
  /** Имя для HUD: латиница в верхнем регистре, до 12 символов. */
  shortName: string;
  number: number;
  position: Position;
  /** `null` — в источнике года рождения нет. */
  birthYear: number | null;
  /** Трёхбуквенный код страны; пустая строка — неизвестно. */
  nationality: string;
  /** Оценка конвейера импорта, а не исторические данные. */
  stats: PlayerStats;
  traits: PlayerTrait[];
  skinTone: SkinTone;
  hairColor: HairColor;
  /** Сгенерированный игрок низшей лиги; у исторических игроков поля нет. */
  fictional?: boolean;
}

// ───────────────────────── Мир: конфедерации, страны, лиги ─────────────────────────

export type ConfederationId = 'UEFA' | 'CONMEBOL' | 'CONCACAF' | 'AFC' | 'CAF' | 'OFC';

/**
 * `verified` — полный состав из страницы клуба за сезон; `partial` — собран по биографиям игроков
 * (может быть неполным, номера условные) или дополнен сгенерированными игроками; `pending_import` — состава нет, ждёт импорта.
 */
export type RosterStatus = 'verified' | 'partial' | 'pending_import';

export type Tier = 1 | 2 | 3;

export type ContinentalCompetition =
  | 'championsLeague' | 'uefaCup' | 'intertoto'
  | 'libertadores' | 'mercosur' | 'merconorte' | 'concacafChampions'
  | 'asianClub' | 'cafChampions' | 'cafCup' | 'oceaniaClub';

export interface ContinentalSlot {
  competition: ContinentalCompetition;
  places: number;
}

/** Переходы между дивизионами по итогам сезона. */
export interface PromotionRule {
  /** Мест без стыков. */
  direct: number;
  /** Мест в стыковых матчах. */
  playoff: number;
  /** `null` — лига выше (ниже) не описана или их несколько. */
  targetLeagueId: string | null;
  /** Если принимающая лига зависит от региона клуба. */
  regionalTargets?: string[];
}

export interface LeagueData {
  id: string;
  countryId: string;
  name: string;
  tier: Tier;
  regionalGroup?: string;
  /**
   * `continental_rep` — не полный чемпионат, а клубы-представители страны в еврокубках 1999/2000.
   * Их составы могут быть целиком сгенерированы.
   */
  kind?: 'continental_rep';
  teamCount: number;
  promotion: PromotionRule;
  relegation: PromotionRule;
  continentalSlots: ContinentalSlot[];
  rosterStatus: RosterStatus;
}

export interface CountryData {
  /** ISO 3166-1 alpha-3; у британских сборных — `ENG`, `SCO`, `WAL`, `NIR`. */
  id: string;
  name: string;
  confederation: ConfederationId;
  leagueIds: string[];
  cupId: string | null;
  nationalTeamId: string | null;
}

export interface NationalTeamData {
  id: string;
  countryId: string;
  name: string;
  confederation: ConfederationId;
  rosterStatus: RosterStatus;
}

// ───────────────────────── Команды ─────────────────────────

/** `plain` — однотонная, `sash` — диагональная лента. */
export type KitPattern = 'plain' | 'stripes' | 'hoops' | 'sash' | 'halves';

/** Цвета — строго `#rrggbb`. */
export interface KitColors {
  pattern: KitPattern;
  shirt: string;
  shirtAlt: string;
  shorts: string;
  socks: string;
}

export type Formation = '4-4-2' | '4-3-3' | '3-5-2' | '4-5-1' | '5-3-2';

export interface TeamRatings {
  att: number;
  mid: number;
  def: number;
  ovr: number;
}

/** Строка `world_index.json`: всё о команде, кроме игроков. */
export interface TeamSummary {
  id: string;
  name: string;
  /** Три буквы для табло. */
  shortName: string;
  countryId: string;
  /** Id лиги; `null` у сборных. */
  leagueId: string | null;
  /** `null` у сборных. */
  tier: Tier | null;
  /** 1..5. */
  prestige: number;
  /** Трансферный бюджет, евро; игровая оценка. */
  budget: number;
  defaultFormation: Formation;
  /** `null`, пока состава нет. */
  ratings: TeamRatings | null;
  homeKit: KitColors;
  awayKit: KitColors;
  rosterStatus: RosterStatus;
}

/** Полная команда из файла лиги. Первые 11 игроков — стартовый состав, первый — вратарь. */
export interface TeamData extends TeamSummary {
  kind: 'club' | 'national';
  /** Номера в источнике не указаны и расставлены конвейером. */
  numbersAssigned: boolean;
  /** Откуда взят состав. */
  source: string;
  players: PlayerData[];
}

export interface WorldIndex {
  season: string;
  /** Указание авторства источников: выводить вместе с данными. */
  credits: string[];
  confederations: { id: ConfederationId; name: string }[];
  countries: CountryData[];
  leagues: LeagueData[];
  teams: TeamSummary[];
  nationalTeams: NationalTeamData[];
}

/** Формы на конкретный матч: уже разведены по цветам. */
export interface MatchKits {
  home: KitColors;
  away: KitColors;
  homeKeeper: KitColors;
  awayKeeper: KitColors;
}

// ───────────────────────── Настройки матча ─────────────────────────

export type CameraMode = 'iso' | 'side';
export type GameplayStyle = 'arcade' | 'simulation';
export type Difficulty = 'rookie' | 'amateur' | 'pro' | 'world_class';
export type WeatherType = 'clear' | 'overcast' | 'rain' | 'snow' | 'night';
export type HalfMinutes = 2 | 4 | 6 | 8 | 10 | 20 | 45;
export type TeamSide = 'home' | 'away';
/** `penalties` — только серия пенальти, без игрового времени. */
export type MatchMode = 'match' | 'penalties';

export interface MatchRules {
  /** Реальная длительность одного тайма, минуты. */
  halfMinutes: HalfMinutes;
  offsides: boolean;
  fouls: boolean;
  cards: boolean;
  injuries: boolean;
  fatigue: boolean;
  /** Ничья недопустима: дополнительное время и пенальти. */
  knockout: boolean;
  /** «Золотой гол» в дополнительное время (имеет смысл только при `knockout`). */
  goldenGoal: boolean;
}

// ───────────────────────── season → sim ─────────────────────────

export interface MatchRequest {
  matchId: string;
  mode: MatchMode;
  /** Зерно ГПСЧ: одинаковые запрос и ввод дают одинаковый матч. */
  seed: number;
  home: TeamData;
  away: TeamData;
  kits: MatchKits;
  homeFormation: Formation;
  awayFormation: Formation;
  /** Id 11 игроков старта в порядке мест схемы, первый — вратарь. */
  homeLineup: string[];
  awayLineup: string[];
  homeBench: string[];
  awayBench: string[];
  /** Сторона человека; `null` — матч ИИ против ИИ. */
  humanSide: TeamSide | null;
  rules: MatchRules;
  style: GameplayStyle;
  difficulty: Difficulty;
  weather: WeatherType;
  camera: CameraMode;
}

// ───────────────────────── sim → season ─────────────────────────

export interface MatchSubstitutionEvent {
  minute: number;
  side: TeamSide;
  playerOutId: string;
  playerInId: string;
  reason: 'tactical' | 'injury';
}

export interface MatchGoalEvent {
  /** Игровая минута, 1..120. */
  minute: number;
  /** Команда, которой засчитан гол. */
  side: TeamSide;
  scorerId: string;
  assistId: string | null;
  kind: 'openPlay' | 'header' | 'freeKick' | 'penalty' | 'ownGoal';
}

export interface MatchCardEvent {
  minute: number;
  side: TeamSide;
  playerId: string;
  card: 'yellow' | 'secondYellow' | 'red';
}

export interface MatchInjuryEvent {
  minute: number;
  side: TeamSide;
  playerId: string;
  matchesOut: number;
}

export interface MatchResult {
  matchId: string;
  homeGoals: number;
  awayGoals: number;
  decidedBy: 'regular' | 'extraTime' | 'goldenGoal' | 'penalties';
  /** Счёт серии пенальти; `null`, если её не было. */
  homePenalties: number | null;
  awayPenalties: number | null;
  goals: MatchGoalEvent[];
  cards: MatchCardEvent[];
  injuries: MatchInjuryEvent[];
  substitutions: MatchSubstitutionEvent[];
  /** Накопленная за матч усталость 0..1 по id всех, кто выходил на поле. Пусто без `rules.fatigue`. */
  fatigueDelta: Record<string, number>;
}
