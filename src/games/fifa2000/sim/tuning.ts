import type { Difficulty, GameplayStyle } from '../types/contracts';

/** Все числа, которыми отличаются стили игры и уровни сложности. */

export interface StyleProfile {
  /** Темп: множитель скорости бега. */
  readonly speed: number;
  /** Ускорение: меньше — больше инерция на разворотах. */
  readonly accel: number;
  /** Расход стамины на спринт и накопление усталости. */
  readonly drain: number;
  readonly fatigueRate: number;
  readonly aftertouch: number;
  /** Доля нарушений, которые судья замечает, и склонность доставать карточку. */
  readonly strictness: number;
  readonly cards: number;
  readonly injuries: number;
  readonly passError: number;
  /** Вероятность тяжёлого первого касания. */
  readonly roughTouch: number;
  /** Разброс удара человека и косинус угла, в котором удар доводится в створ. */
  readonly humanShotError: number;
  readonly aimCos: number;
  /** Насколько труднее вратарю взять сильный дальний удар. */
  readonly longShot: number;
  /** Разброс ударов ИИ и поправка к реакции вратаря, с. */
  readonly aiShotError: number;
  readonly keeperDelay: number;
}

export const STYLES: Readonly<Record<GameplayStyle, StyleProfile>> = {
  arcade: {
    speed: 1, accel: 1, drain: 1, fatigueRate: 0.7, aftertouch: 1.25,
    strictness: 0.65, cards: 0.6, injuries: 0.6,
    passError: 1, roughTouch: 1, humanShotError: 0.6, aimCos: 0.5, longShot: 1, aiShotError: 1.15, keeperDelay: -0.02,
  },
  simulation: {
    speed: 0.88, accel: 0.55, drain: 1.45, fatigueRate: 1.15, aftertouch: 0.5,
    strictness: 1, cards: 1, injuries: 1,
    passError: 1.35, roughTouch: 1.35, humanShotError: 1, aimCos: 0.64, longShot: 0.6, aiShotError: 1.7, keeperDelay: -0.07,
  },
};

export interface DifficultyProfile {
  /** Частота решений и агрессия ИИ, 0..1. */
  readonly skill: number;
  readonly speed: number;
  /** Добавка к задержке реакции вратаря, с. */
  readonly keeperDelay: number;
  /** Множитель разброса ударов и пасов. */
  readonly error: number;
}

export const DIFFICULTIES: Readonly<Record<Difficulty, DifficultyProfile>> = {
  rookie: { skill: 0.42, speed: 0.92, keeperDelay: 0.14, error: 1.7 },
  amateur: { skill: 0.64, speed: 0.96, keeperDelay: 0.06, error: 1.3 },
  pro: { skill: 0.84, speed: 1, keeperDelay: 0, error: 1 },
  world_class: { skill: 1, speed: 1.04, keeperDelay: -0.03, error: 0.8 },
};
