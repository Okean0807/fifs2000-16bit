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

export interface PlayerData {
  id: string;
  name: string;
  /** Имя для HUD: латиница в верхнем регистре, до 12 символов. */
  shortName: string;
  shirtNumber: number;
  age: number;
  /** Трёхбуквенный код страны. */
  nationality: string;
  position: Position;
  stats: PlayerStats;
  traits: PlayerTrait[];
  /** Трансферная стоимость, евро. */
  value: number;
  /** Зарплата в неделю, евро. */
  wage: number;
  skinColor: string;
  hairColor: string;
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

export interface TeamData {
  id: string;
  name: string;
  /** Три буквы для табло. */
  shortName: string;
  kind: 'club' | 'national';
  country: string;
  /** Id лиги; `null` у сборных. */
  leagueId: string | null;
  formation: Formation;
  kitHome: KitColors;
  kitAway: KitColors;
  kitKeeper: KitColors;
  /** Трансферный бюджет, евро. */
  budget: number;
  players: PlayerData[];
}

// ───────────────────────── Настройки матча ─────────────────────────

export type CameraMode = 'iso' | 'side';
export type GameplayStyle = 'arcade' | 'simulation';
export type Difficulty = 'rookie' | 'amateur' | 'pro' | 'world_class';
export type WeatherType = 'clear' | 'overcast' | 'rain' | 'snow' | 'night';
export type HalfMinutes = 2 | 4 | 6 | 8 | 10 | 20 | 45;
export type TeamSide = 'home' | 'away';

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
  /** Зерно ГПСЧ: одинаковые запрос и ввод дают одинаковый матч. */
  seed: number;
  home: TeamData;
  away: TeamData;
  /** Id 11 игроков старта, первый — вратарь. */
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
  /** Накопленная за матч усталость 0..1 по id всех, кто выходил на поле. Пусто без `rules.fatigue`. */
  fatigueDelta: Record<string, number>;
}
