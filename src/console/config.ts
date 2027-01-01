/** Экран и тайминг оболочки. Картриджи берут эти значения отсюда или из `ConsoleHost`. */

export const FIXED_DT = 1 / 60;
export const MAX_FRAME_TIME = 0.1;

/** Внутренний кадр 16:9. Этап 2 переводит его на 640×360. */
export const SCREEN_W = 480;
export const SCREEN_H = 270;
