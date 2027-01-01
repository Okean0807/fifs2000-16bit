/** Окна «настройки матча», «правила» и «звук»: одни и те же в главном меню и на паузе. */
import type { AudioPanel } from '../../../console/audioPanel';
import type { UiKit } from '../../../console/uiKit';
import { DIFFICULTY_ORDER, HALF_MINUTES, TOGGLES, WEATHER_ORDER } from '../settings';
import type { Difficulty, GameplayStyle, HalfMinutes, MatchRules, WeatherType } from '../types/contracts';
import type { MenuFrame } from './frame';

/** То, что правят эти окна: настройки из сохранения или состояние идущего матча. */
export interface MatchTuning {
  style: GameplayStyle;
  difficulty: Difficulty;
  weather: WeatherType;
  rules: MatchRules;
}

const DIFFICULTY_LABEL: Readonly<Record<Difficulty, string>> = {
  rookie: 'ROOKIE', amateur: 'AMATEUR', pro: 'PRO', world_class: 'WORLD CLASS',
};
const WEATHER_LABEL: Readonly<Record<WeatherType, string>> = {
  clear: 'CLEAR', overcast: 'OVERCAST', night: 'NIGHT', rain: 'RAIN', snow: 'SNOW',
};
const HALF_LABEL: Readonly<Record<HalfMinutes, string>> = {
  2: '2 MIN', 4: '4 MIN', 6: '6 MIN', 8: '8 MIN', 10: '10 MIN', 20: '20 MIN', 45: '45 MIN',
};

export const OPTIONS = ['STYLE', 'DIFFICULTY', 'WEATHER', 'HALF LENGTH', 'BACK'] as const;
export const RULES = ['OFFSIDES', 'FOULS', 'CARDS', 'INJURIES', 'FATIGUE', 'KNOCKOUT', 'GOLDEN GOAL', 'BACK'] as const;
/** Пояснение к выбранному правилу, по две строки. */
const RULE_HELP: readonly (readonly [string, string])[] = [
  ['THE REFEREE FLAGS', 'OFFSIDE PLAYERS'],
  ['ILLEGAL TACKLES', 'ARE PUNISHED'],
  ['YELLOW AND RED', 'CARDS ARE SHOWN'],
  ['PLAYERS CAN BE', 'HURT AND REPLACED'],
  ['STAMINA DRAINS', 'OVER THE MATCH'],
  ['A DRAW GOES TO', 'EXTRA TIME'],
  ['FIRST GOAL IN EXTRA', 'TIME WINS'],
  ['GO BACK', ''],
];

function cycle<T>(list: readonly T[], value: T, step: 1 | -1): T {
  return list[(list.indexOf(value) + step + list.length) % list.length];
}

export function changeOption(target: MatchTuning, row: number, step: 1 | -1): void {
  if (row === 0) target.style = target.style === 'arcade' ? 'simulation' : 'arcade';
  else if (row === 1) target.difficulty = cycle(DIFFICULTY_ORDER, target.difficulty, step);
  else if (row === 2) target.weather = cycle(WEATHER_ORDER, target.weather, step);
  else target.rules.halfMinutes = cycle(HALF_MINUTES, target.rules.halfMinutes, step);
}

export function toggleRule(target: MatchTuning, row: number): void {
  const key = TOGGLES[row];
  target.rules[key] = !target.rules[key];
}

export function renderOptions(
  ctx: CanvasRenderingContext2D, ui: UiKit, target: MatchTuning, cursor: number,
): void {
  ui.drawInset(ctx, 68, 72, 332, 244);
  for (let i = 0; i < OPTIONS.length; i++) {
    const row = 88 + i * 46;
    const selected = i === cursor;
    ui.drawMenuItem(ctx, 76, row, 316, OPTIONS[i], selected);
    if (i === OPTIONS.length - 1) continue;
    const value = i === 0 ? (target.style === 'arcade' ? 'ARCADE' : 'SIMULATION')
      : i === 1 ? DIFFICULTY_LABEL[target.difficulty]
        : i === 2 ? WEATHER_LABEL[target.weather] : HALF_LABEL[target.rules.halfMinutes];
    ui.drawSelector(ctx, 310, row, 74, value, selected);
  }
}

export function renderRules(
  ctx: CanvasRenderingContext2D, ui: UiKit, frame: MenuFrame, target: MatchTuning, cursor: number,
): void {
  ui.drawInset(ctx, 68, 68, 332, 254);
  for (let i = 0; i < RULES.length; i++) {
    const row = 74 + i * 30;
    ui.drawMenuItem(ctx, 76, row, 316, RULES[i], i === cursor);
    if (i < TOGGLES.length) ui.drawBadge(ctx, 336, row, target.rules[TOGGLES[i]]);
  }
  ui.drawInset(ctx, 414, 68, 200, 254);
  frame.drawCup(ctx, 490, 100);
  ui.gold.drawCentered(ctx, RULES[cursor], 514, 180);
  ui.small.drawCentered(ctx, RULE_HELP[cursor][0], 514, 210);
  ui.small.drawCentered(ctx, RULE_HELP[cursor][1], 514, 228);
}

export function renderAudio(
  ctx: CanvasRenderingContext2D, ui: UiKit, frame: MenuFrame, panel: AudioPanel,
): void {
  ui.drawInset(ctx, 68, 72, 332, 244);
  panel.render(ctx, 76, 88, 316, 46);
  ui.drawInset(ctx, 414, 72, 200, 244);
  frame.drawCup(ctx, 490, 116);
  ui.gold.drawCentered(ctx, 'STADIUM SOUND', 514, 196);
  ui.small.drawCentered(ctx, 'CROWD, BALL AND', 514, 226);
  ui.small.drawCentered(ctx, 'REFEREE WHISTLE', 514, 244);
}
