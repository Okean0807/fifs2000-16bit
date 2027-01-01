/** Общие размеры и тайминги. 1 единица ≈ 1/11.4 метра, в виде `side` она равна 1 пикселю. */

export const FIXED_DT = 1 / 60;
export const MAX_FRAME_TIME = 0.1;

export const VIEW_W = 480;
export const VIEW_H = 270;

export const PITCH_W = 1200;
export const PITCH_H = 760;
export const PITCH_CX = PITCH_W / 2;
export const PITCH_CY = PITCH_H / 2;

/** Ворота: 7.32 × 2.44 м. */
export const GOAL_HALF_W = 42;
export const GOAL_H = 28;
export const GOAL_DEPTH = 26;

export const PENALTY_AREA_D = 189;
export const PENALTY_AREA_HALF_W = 225;
export const GOAL_AREA_D = 63;
export const GOAL_AREA_HALF_W = 102;
export const PENALTY_SPOT_D = 126;
export const CIRCLE_R = 104;
export const CORNER_R = 12;

/** Расстояние от линий поля до рекламных щитов. */
export const BOARD_DIST = 48;
