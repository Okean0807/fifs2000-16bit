import type { CartridgeStorage } from '../../console/storage';
import type { MatchSim } from './sim/match';
import type {
  CameraMode, Difficulty, Formation, GameplayStyle, HalfMinutes, MatchRules, WeatherType,
} from './types/contracts';

/** Настройки, переживающие выход в лаунчер и перезагрузку страницы. */
export interface Settings {
  camera: CameraMode;
  style: GameplayStyle;
  difficulty: Difficulty;
  weather: WeatherType;
  formation: Formation;
  rules: MatchRules;
}

const KEY = 'settings';
const CAMERAS: readonly CameraMode[] = ['iso', 'side'];
const STYLE_LIST: readonly GameplayStyle[] = ['arcade', 'simulation'];
export const DIFFICULTY_ORDER: readonly Difficulty[] = ['rookie', 'amateur', 'pro', 'world_class'];
export const WEATHER_ORDER: readonly WeatherType[] = ['clear', 'rain', 'snow'];
export const HALF_MINUTES: readonly HalfMinutes[] = [2, 4, 6, 8, 10, 20, 45];
const FORMATION_LIST: readonly Formation[] = ['4-4-2', '4-3-3', '3-5-2', '4-5-1', '5-3-2'];
export const TOGGLES = [
  'offsides', 'fouls', 'cards', 'injuries', 'fatigue', 'knockout', 'goldenGoal',
] as const;

function pick<T>(list: readonly T[], value: unknown, fallback: T): T {
  return list.includes(value as T) ? (value as T) : fallback;
}

/** Сохранённое поверх значений по умолчанию; чужие и испорченные поля отбрасываются. */
export function loadSettings(storage: CartridgeStorage, defaults: Settings): Settings {
  const raw = storage.load(KEY) as Partial<Settings> | null;
  if (typeof raw !== 'object' || raw === null) return defaults;
  const rules = { ...defaults.rules };
  rules.halfMinutes = pick(HALF_MINUTES, raw.rules?.halfMinutes, rules.halfMinutes);
  for (const key of TOGGLES) {
    const value: unknown = raw.rules?.[key];
    if (typeof value === 'boolean') rules[key] = value;
  }
  return {
    camera: pick(CAMERAS, raw.camera, defaults.camera),
    style: pick(STYLE_LIST, raw.style, defaults.style),
    difficulty: pick(DIFFICULTY_ORDER, raw.difficulty, defaults.difficulty),
    weather: pick(WEATHER_ORDER, raw.weather, defaults.weather),
    formation: pick(FORMATION_LIST, raw.formation, defaults.formation),
    rules,
  };
}

export function saveSettings(storage: CartridgeStorage, sim: MatchSim, camera: CameraMode): void {
  const m = sim.state;
  const team = m.teams[m.humanTeam === 1 ? 1 : 0];
  const settings: Settings = {
    camera,
    style: m.style,
    difficulty: m.difficulty,
    weather: m.weather,
    formation: team.formation,
    rules: m.rules,
  };
  storage.save(KEY, settings);
}
