import { FIXED_DT } from './config';

/**
 * Единый слой ввода: клавиатура + мультитач + Gamepad API.
 * События DOM только меняют битовые маски; `poll()` раз в шаг симуляции сводит их
 * в предвыделенное состояние и ничего не аллоцирует.
 */

export interface Vec2 {
  x: number;
  y: number;
}

/** Реализуется камерой картриджа: переводит экранное направление ввода в координаты мира. */
export interface ViewTransform {
  screenDirToWorld(sx: number, sy: number, out: Vec2): void;
}

export class ButtonState {
  down = false;
  justPressed = false;
  justReleased = false;
  /** Секунды удержания. На шаге `justReleased` ещё хранит итоговое значение. */
  holdTime = 0;

  /** @internal */
  clear(): void {
    this.down = this.justPressed = this.justReleased = false;
    this.holdTime = 0;
  }

  /** @internal Вызывается только из `InputManager.poll()`. */
  step(isDown: boolean): void {
    this.justPressed = isDown && !this.down;
    this.justReleased = !isDown && this.down;
    if (isDown) this.holdTime = this.justPressed ? 0 : this.holdTime + FIXED_DT;
    else if (!this.justReleased) this.holdTime = 0;
    this.down = isDown;
  }
}

// Биты действий.
const A = 1 << 0;
const B = 1 << 1;
const C = 1 << 2;
const X = 1 << 3;
const Y = 1 << 4;
const Z = 1 << 5;
const START = 1 << 6;
const CAM = 1 << 7;
const LEFT = 1 << 8;
const RIGHT = 1 << 9;
const UP = 1 << 10;
const DOWN = 1 << 11;
const DIR_MASK = LEFT | RIGHT | UP | DOWN;

/** У каждой клавиши свой индекс, чтобы дубли (W и ↑, Enter и Esc) не отпускали друг друга. */
const KEY_CODES = [
  'KeyA', 'ArrowLeft', 'KeyD', 'ArrowRight', 'KeyW', 'ArrowUp', 'KeyS', 'ArrowDown',
  'KeyJ', 'KeyK', 'KeyL', 'KeyU', 'KeyI', 'KeyO',
  'Enter', 'Escape', 'KeyV',
];
const KEY_ACTIONS = [
  LEFT, LEFT, RIGHT, RIGHT, UP, UP, DOWN, DOWN,
  A, B, C, X, Y, Z,
  START, START, CAM,
];

/** Индекс кнопки Standard Gamepad → действие (раскладка PlayStation FIFA). */
const PAD_ACTIONS = [
  B, //      0  ✕ / A   — пас
  C, //      1  ○ / B   — удар
  A, //      2  □ / X   — навес
  Y, //      3  △ / Y   — пас вразрез
  X, //      4  L1      — финт
  Z, //      5  R1      — спринт
  X, //      6  L2
  Z, //      7  R2
  CAM, //    8  Select
  START, //  9  Start
  0, //      10 L3
  0, //      11 R3
  UP, DOWN, LEFT, RIGHT, // 12..15 крестовина
];

const TOUCH_ACTIONS: Record<string, number> = { A, B, C, X, Y, Z, START, CAM };

const STICK_DEADZONE = 0.25;
/** tan(22.5°): граница восьми секторов крестовины. */
const OCTANT = 0.41421356;
const DIAGONAL = Math.SQRT1_2;

export class InputManager {
  /**
   * Камера картриджа. Ставится в `init()`; `null` — направление остаётся экранным.
   * Сбрасывается в `reset()`.
   */
  view: ViewTransform | null = null;

  /** Направление движения в координатах МИРА (через `view`), длина 0..1. */
  dirX = 0;
  dirY = 0;
  /** То же направление в координатах ЭКРАНА (для меню). */
  screenDirX = 0;
  screenDirY = 0;

  readonly A = new ButtonState();
  readonly B = new ButtonState();
  readonly C = new ButtonState();
  readonly X = new ButtonState();
  readonly Y = new ButtonState();
  readonly Z = new ButtonState();
  readonly start = new ButtonState();
  readonly toggleCamera = new ButtonState();

  private readonly keyIndex = new Map<string, number>();
  private keyBits = 0;
  private touchBits = 0;
  private padBits = 0;
  /** Кнопки геймпада, зажатые в момент `reset()`: молчат, пока их не отпустят. */
  private padMuted = 0;
  /** Нажатия между двумя `poll()`: короткий тап не теряется. */
  private latch = 0;
  private padX = 0;
  private padY = 0;
  private padConnected = false;
  private readonly worldDir: Vec2 = { x: 0, y: 0 };

  constructor() {
    for (let i = 0; i < KEY_CODES.length; i++) this.keyIndex.set(KEY_CODES[i], i);
  }

  attach(target: Window): void {
    target.addEventListener('keydown', this.onKeyDown);
    target.addEventListener('keyup', this.onKeyUp);
    target.addEventListener('blur', this.releaseAll);
    target.addEventListener('gamepadconnected', this.onPadChange);
    target.addEventListener('gamepaddisconnected', this.onPadChange);
  }

  /** Оверлей: элемент `[data-dpad]` и кнопки `[data-btn="A|B|C|X|Y|Z|START|CAM"]`. */
  attachTouch(root: HTMLElement): void {
    root.addEventListener('contextmenu', preventDefault);
    const dpad = root.querySelector<HTMLElement>('[data-dpad]');
    if (dpad) this.bindDpad(dpad);
    for (const el of root.querySelectorAll<HTMLElement>('[data-btn]')) {
      const action = TOUCH_ACTIONS[el.dataset.btn ?? ''];
      if (action) this.bindTouchButton(el, action);
    }
  }

  /**
   * Смена экрана: забывает камеру и всё зажатое. Кнопка, которой запустили картридж,
   * не сработает в нём, пока её не нажмут заново.
   */
  reset(): void {
    this.view = null;
    this.releaseAll();
    this.padMuted = ~0;
    this.dirX = this.dirY = this.screenDirX = this.screenDirY = 0;
    this.A.clear();
    this.B.clear();
    this.C.clear();
    this.X.clear();
    this.Y.clear();
    this.Z.clear();
    this.start.clear();
    this.toggleCamera.clear();
  }

  /** Вызывает только оболочка, ровно один раз в начале каждого фиксированного шага. */
  poll(): void {
    this.pollGamepad();
    this.padMuted &= this.padBits;
    this.padBits &= ~this.padMuted;

    let bits = this.touchBits | this.padBits | this.latch;
    this.latch = 0;
    for (let i = 0; i < KEY_ACTIONS.length; i++) {
      if (this.keyBits & (1 << i)) bits |= KEY_ACTIONS[i];
    }

    this.A.step((bits & A) !== 0);
    this.B.step((bits & B) !== 0);
    this.C.step((bits & C) !== 0);
    this.X.step((bits & X) !== 0);
    this.Y.step((bits & Y) !== 0);
    this.Z.step((bits & Z) !== 0);
    this.start.step((bits & START) !== 0);
    this.toggleCamera.step((bits & CAM) !== 0);

    let sx = (bits & RIGHT ? 1 : 0) - (bits & LEFT ? 1 : 0);
    let sy = (bits & DOWN ? 1 : 0) - (bits & UP ? 1 : 0);
    if (sx !== 0 && sy !== 0) {
      sx *= DIAGONAL;
      sy *= DIAGONAL;
    } else if (sx === 0 && sy === 0) {
      sx = this.padX;
      sy = this.padY;
    }
    this.screenDirX = sx;
    this.screenDirY = sy;

    if (this.view === null) {
      this.dirX = sx;
      this.dirY = sy;
      return;
    }
    this.view.screenDirToWorld(sx, sy, this.worldDir);
    this.dirX = this.worldDir.x;
    this.dirY = this.worldDir.y;
  }

  private pollGamepad(): void {
    this.padBits = 0;
    this.padX = 0;
    this.padY = 0;
    if (!this.padConnected) return;

    const pads = navigator.getGamepads();
    for (let p = 0; p < pads.length; p++) {
      const pad = pads[p];
      if (!pad || !pad.connected) continue;

      const count = Math.min(pad.buttons.length, PAD_ACTIONS.length);
      for (let i = 0; i < count; i++) {
        if (pad.buttons[i].pressed) this.padBits |= PAD_ACTIONS[i];
      }
      if (pad.axes.length >= 2) {
        const ax = pad.axes[0];
        const ay = pad.axes[1];
        const len = Math.sqrt(ax * ax + ay * ay);
        if (len > STICK_DEADZONE) {
          // Радиальная мёртвая зона с плавным стартом от нуля.
          const mag = Math.min(1, (len - STICK_DEADZONE) / (1 - STICK_DEADZONE));
          this.padX = (ax / len) * mag;
          this.padY = (ay / len) * mag;
        }
      }
      return; // Первый активный геймпад; второй игрок появится вместе с режимом на двоих.
    }
  }

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    const index = this.keyIndex.get(e.code);
    if (index === undefined || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    if (e.repeat) return;
    this.keyBits |= 1 << index;
    this.latch |= KEY_ACTIONS[index];
  };

  private readonly onKeyUp = (e: KeyboardEvent): void => {
    const index = this.keyIndex.get(e.code);
    if (index !== undefined) this.keyBits &= ~(1 << index);
  };

  /** Потеря фокуса: `keyup` уже не придёт, поэтому отпускаем всё сами. */
  private readonly releaseAll = (): void => {
    this.keyBits = 0;
    this.touchBits = 0;
    this.latch = 0;
  };

  private readonly onPadChange = (): void => {
    this.padConnected = false;
    for (const pad of navigator.getGamepads()) {
      if (pad && pad.connected) this.padConnected = true;
    }
  };

  private bindTouchButton(el: HTMLElement, action: number): void {
    let activeId = -1;
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (activeId !== -1) return;
      activeId = e.pointerId;
      el.setPointerCapture(e.pointerId);
      el.classList.add('pressed');
      this.touchBits |= action;
      this.latch |= action;
    });
    const release = (e: PointerEvent): void => {
      if (e.pointerId !== activeId) return;
      activeId = -1;
      el.classList.remove('pressed');
      this.touchBits &= ~action;
    };
    el.addEventListener('pointerup', release);
    el.addEventListener('pointercancel', release);
    el.addEventListener('lostpointercapture', release);
  }

  private bindDpad(el: HTMLElement): void {
    let activeId = -1;
    let centerX = 0;
    let centerY = 0;
    let deadzone = 0;

    const steer = (e: PointerEvent): void => {
      const dx = e.clientX - centerX;
      const dy = e.clientY - centerY;
      const ax = Math.abs(dx);
      const ay = Math.abs(dy);
      let bits = 0;
      if (ax > deadzone || ay > deadzone) {
        if (ax > ay * OCTANT) bits |= dx < 0 ? LEFT : RIGHT;
        if (ay > ax * OCTANT) bits |= dy < 0 ? UP : DOWN;
      }
      this.touchBits = (this.touchBits & ~DIR_MASK) | bits;
      this.latch |= bits;
    };

    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (activeId !== -1) return;
      activeId = e.pointerId;
      el.setPointerCapture(e.pointerId);
      const rect = el.getBoundingClientRect();
      centerX = rect.left + rect.width / 2;
      centerY = rect.top + rect.height / 2;
      deadzone = rect.width * 0.1;
      steer(e);
    });
    el.addEventListener('pointermove', (e) => {
      if (e.pointerId === activeId) steer(e);
    });
    const release = (e: PointerEvent): void => {
      if (e.pointerId !== activeId) return;
      activeId = -1;
      this.touchBits &= ~DIR_MASK;
    };
    el.addEventListener('pointerup', release);
    el.addEventListener('pointercancel', release);
    el.addEventListener('lostpointercapture', release);
  }
}

function preventDefault(e: Event): void {
  e.preventDefault();
}
