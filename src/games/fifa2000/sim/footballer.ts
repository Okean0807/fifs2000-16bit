import type { PlayerData, PlayerStats, PlayerTrait, Position } from '../types/contracts';
import { BOARD_DIST, PITCH_H, PITCH_W } from '../core/constants';

/**
 * Тело футболиста: движение, стамина и действия с таймером. Кто им управляет —
 * человек или ИИ, — он не знает: оба только заполняют `moveX/moveY/wantsSprint`.
 */

export type Action =
  | 'run'
  | 'kick' //    замах после удара
  | 'skill' //   финт-рывок
  | 'tackle' //  выпад при отборе стоя
  | 'slide' //   подкат
  | 'recover' // подъём с газона
  | 'stumble' // потеря равновесия стоя
  | 'down' //    сбит с ног
  | 'dive' //    бросок вратаря
  | 'hold' //    вратарь держит мяч в руках
  | 'throw' //   вбрасывание
  | 'off'; //    удалён: уходит с поля и больше не участвует

/** Чем был последний приём или удар. Только для анимации: на физику не влияет. */
export type Gesture = 'none' | 'pass' | 'shot' | 'chest' | 'header';

/** Состояние конечного автомата ИИ. */
export type Task =
  | 'anchor' | 'support' | 'runForward' | 'overlap' | 'cover'
  | 'setPiece' | 'press' | 'contain' | 'mark' | 'chase' | 'receive' | 'carry' | 'keeper';

const BOARD_GAP = 5;
/** За этой чертой удалённый считается ушедшим. */
const LEFT_PITCH = BOARD_DIST - BOARD_GAP - 1;

/** Общие для всех условия: стиль игры и правила. */
export interface BodyEnv {
  speed: number;
  accel: number;
  drain: number;
  fatigueRate: number;
  fatigue: boolean;
}

const SPEED_BASE = 90;
const SPEED_STAT = 40;
const SPRINT_MULT = 1.36;
const CHARGE_SLOWDOWN = 0.85;
const ACCEL_BASE = 340;
const ACCEL_STAT = 480;
/** Ниже этого запаса сил футболист начинает терять скорость. */
const TIRED_BELOW = 0.35;
const TIRED_SLOWDOWN = 0.14;

const SPRINT_DRAIN = 0.15;
const SPRINT_DRAIN_STAT = 0.1;
const STAMINA_REGEN = 0.055;
/** После полного истощения спринт недоступен, пока не восстановится этот запас. */
const SPRINT_UNLOCK = 0.15;

const SKILL_TIME = 0.24;
const SKILL_COOLDOWN = 0.8;
const SKILL_COST = 0.07;
const SKILL_SPEED = 265;

/** Потери к концу матча при полной усталости. */
const FATIGUE_SPEED = 0.16;
const FATIGUE_ACCEL = 0.28;
const FATIGUE_STAMINA = 0.4;
/** Усталость за игровую минуту: база и добавка за интенсивность. */
const FATIGUE_BASE = 0.002;
const FATIGUE_EFFORT = 0.009;
const INJURED_SPEED = 0.78;
const WALK_OFF_SPEED = 130;

const KICK_TIME = 0.22;
const GESTURE_TIME = 0.3;
const THROW_TIME = 0.3;
const TACKLE_TIME = 0.2;
const TACKLE_SPEED = 175;
const TACKLE_COOLDOWN = 0.45;
const SLIDE_TIME = 0.5;
const SLIDE_SPEED = 255;
const SLIDE_RECOVER = 0.55;
const SLIDE_COST = 0.05;
const DIVE_RECOVER = 0.45;
const DIVE_JUMP = 10;

export class Footballer {
  x = 0;
  y = 0;
  /** Высота — только для броска вратаря. */
  z = 0;
  vx = 0;
  vy = 0;
  prevX = 0;
  prevY = 0;
  /** Единичный вектор взгляда в координатах поля. */
  faceX = 1;
  faceY = 0;

  /** Намерение на текущий шаг: направление (длина 0..1) и спринт. */
  moveX = 0;
  moveY = 0;
  wantsSprint = false;

  action: Action = 'run';
  actionTimer = 0;
  gesture: Gesture = 'none';
  /** Остаток показа приёма грудью или прыжка за головой, с. */
  gestureTimer = 0;
  private actionTime = 1;
  /** Подкат уже задел мяч или игрока — второй раз не срабатывает. */
  slideSpent = false;

  /** Запас на рывки, 0..1. */
  stamina = 1;
  /** Накопленная за матч усталость, 0..1. */
  fatigue = 0;
  /** Остался на поле с травмой: замен нет. */
  injured = false;
  /** Ушёл за бровку после удаления. */
  hidden = false;
  /** Ускоренный шаг при расстановке на стандарт. */
  hustle = 1;
  sprinting = false;
  private exhausted = false;
  private skillCooldown = 0;
  tackleCooldown = 0;
  /** Пока > 0, футболист не может коснуться мяча. */
  touchCooldown = 0;
  /** Множитель скорости от корпусной борьбы, сбрасывается каждый шаг. */
  contactSlow = 1;
  /** Активно работает корпусом (удержание `C` или прессинг ИИ). */
  shoulder = false;

  // Память ИИ.
  role: Position = 'MF';
  task: Task = 'anchor';
  targetX = 0;
  targetY = 0;
  thinkTimer = 0;
  /** Остаток забегания за спину. */
  runTimer = 0;
  /** Кого опекает (индекс) или −1. */
  markIndex = -1;
  /** Время с начала опасного удара — задержка реакции вратаря. */
  reactTimer = 0;
  /** Сколько владеет мячом. */
  carryTime = 0;

  /** Пройденный путь — фаза анимации бега. */
  runDistance = 0;
  /** Характеристики, приведённые к 0..1. */
  readonly n: PlayerStats;
  /** Скорость бега без спринта и со спринтом, u/с. */
  runSpeed = 0;
  sprintSpeed = 0;

  constructor(
    public data: PlayerData,
    /** Номер в общем списке заявленных `MatchState.squad`. */
    public squadIndex: number,
    readonly index: number,
    /** 0 — хозяева, 1 — гости. */
    readonly team: 0 | 1,
  ) {
    const n: PlayerStats = { ...data.stats };
    this.n = n;
    this.assign(data, squadIndex);
  }

  /** Вышел другой футболист (замена): тело то же, характеристики и силы — новые. */
  assign(data: PlayerData, squadIndex: number): void {
    this.data = data;
    this.squadIndex = squadIndex;
    const s = data.stats;
    const n = this.n;
    for (const key in n) n[key as keyof PlayerStats] = s[key as keyof PlayerStats] / 99;
    this.runSpeed = SPEED_BASE + SPEED_STAT * n.spd;
    this.sprintSpeed = this.runSpeed * SPRINT_MULT;
    this.stamina = 1;
    this.fatigue = 0;
    this.injured = false;
  }

  /**
   * Перестановка на поле: игроки меняются местами, тела остаются. Силы, усталость и травма уходят
   * вместе с человеком.
   */
  swapPersona(other: Footballer): void {
    const { data, squadIndex, stamina, fatigue, injured, exhausted } = this;
    this.take(other.data, other.squadIndex, other.stamina, other.fatigue, other.injured, other.exhausted);
    other.take(data, squadIndex, stamina, fatigue, injured, exhausted);
  }

  private take(
    data: PlayerData, squadIndex: number, stamina: number, fatigue: number, injured: boolean, exhausted: boolean,
  ): void {
    this.assign(data, squadIndex);
    this.stamina = stamina;
    this.fatigue = fatigue;
    this.injured = injured;
    this.exhausted = exhausted;
  }

  /** Вышедший на замену начинает с чистого листа, а не с чужого подката. */
  freshBody(): void {
    this.action = 'run';
    this.actionTimer = 0;
    this.gesture = 'none';
    this.gestureTimer = 0;
    this.z = 0;
    this.exhausted = false;
    this.tackleCooldown = this.touchCooldown = this.carryTime = 0;
  }

  sendOff(): void {
    this.action = 'off';
    this.actionTimer = 0;
    this.moveX = this.moveY = 0;
  }

  get sentOff(): boolean {
    return this.action === 'off';
  }

  has(trait: PlayerTrait): boolean {
    return this.data.traits.includes(trait);
  }

  place(x: number, y: number, faceX: number): void {
    if (this.action === 'off') return;
    this.x = this.prevX = x;
    this.y = this.prevY = y;
    this.z = 0;
    this.vx = this.vy = 0;
    this.faceX = faceX;
    this.faceY = 0;
    this.moveX = this.moveY = 0;
    this.wantsSprint = false;
    this.action = 'run';
    this.actionTimer = 0;
    this.gesture = 'none';
    this.gestureTimer = 0;
    this.touchCooldown = this.tackleCooldown = 0;
    this.thinkTimer = this.runTimer = this.reactTimer = this.carryTime = 0;
    this.targetX = x;
    this.targetY = y;
    this.markIndex = -1;
  }

  get speed(): number {
    return Math.sqrt(this.vx * this.vx + this.vy * this.vy);
  }

  /** Стоит на ногах и может начать новое действие. */
  get ready(): boolean {
    return this.action === 'run';
  }

  /** Лежит или удалён: в эпизоде не участвует. */
  get grounded(): boolean {
    return this.action === 'off' || this.action === 'slide' || this.action === 'recover' || this.action === 'down';
  }

  private begin(action: Action, time: number): void {
    if (this.action === 'off') return;
    this.action = action;
    this.actionTimer = this.actionTime = time;
  }

  startKick(): void {
    this.begin('kick', KICK_TIME);
    this.gesture = 'pass';
    this.gestureTimer = 0;
  }

  show(gesture: 'chest' | 'header'): void {
    this.gesture = gesture;
    this.gestureTimer = GESTURE_TIME;
  }

  /** Доля текущего действия 0..1. */
  get progress(): number {
    return 1 - this.actionTimer / this.actionTime;
  }

  startThrow(): void {
    this.begin('throw', THROW_TIME);
  }

  startHold(): void {
    this.begin('hold', 1);
    this.vx = this.vy = this.z = 0;
  }

  knockDown(time: number): void {
    this.begin('down', time);
  }

  stumble(time: number): void {
    this.begin('stumble', time);
  }

  trySkill(dirX: number, dirY: number): boolean {
    if (!this.ready || this.skillCooldown > 0 || this.stamina < SKILL_COST) return false;
    this.turnTo(dirX, dirY);
    this.begin('skill', SKILL_TIME);
    this.skillCooldown = SKILL_COOLDOWN;
    this.stamina -= SKILL_COST;
    return true;
  }

  tryTackle(dirX: number, dirY: number): boolean {
    if (!this.ready || this.tackleCooldown > 0) return false;
    this.turnTo(dirX, dirY);
    this.begin('tackle', TACKLE_TIME);
    this.tackleCooldown = TACKLE_COOLDOWN;
    return true;
  }

  trySlide(dirX: number, dirY: number): boolean {
    if (!this.ready || this.tackleCooldown > 0) return false;
    this.turnTo(dirX, dirY);
    this.begin('slide', SLIDE_TIME);
    this.tackleCooldown = SLIDE_TIME + TACKLE_COOLDOWN;
    this.slideSpent = false;
    this.stamina = Math.max(0, this.stamina - SLIDE_COST);
    return true;
  }

  /** Бросок вратаря с постоянной скоростью. */
  startDive(vx: number, vy: number, time: number): void {
    this.begin('dive', time);
    this.vx = vx;
    this.vy = vy;
    this.turnTo(vx, vy);
  }

  /** Мгновенно повернуться; нулевой вектор игнорируется. */
  turnTo(dirX: number, dirY: number): void {
    const len = Math.sqrt(dirX * dirX + dirY * dirY);
    if (len < 0.1) return;
    this.faceX = dirX / len;
    this.faceY = dirY / len;
  }

  /** `gameMinutes` — сколько игровых минут прошло за шаг: усталость не зависит от длины тайма. */
  update(dt: number, gameMinutes: number, hasBall: boolean, charging: boolean, env: BodyEnv): void {
    this.prevX = this.x;
    this.prevY = this.y;
    if (this.skillCooldown > 0) this.skillCooldown -= dt;
    if (this.tackleCooldown > 0) this.tackleCooldown -= dt;
    if (this.touchCooldown > 0) this.touchCooldown -= dt;
    this.carryTime = hasBall ? this.carryTime + dt : 0;
    if (this.gestureTimer > 0) this.gestureTimer -= dt;

    const moving = this.moveX * this.moveX + this.moveY * this.moveY > 0.01;
    if (this.stamina <= 0) this.exhausted = true;
    else if (this.stamina >= SPRINT_UNLOCK) this.exhausted = false;
    this.sprinting = this.action === 'run' && this.wantsSprint && moving && !this.exhausted;

    let targetVx = 0;
    let targetVy = 0;
    const tired = env.fatigue ? this.fatigue : 0;
    let accel = (ACCEL_BASE + ACCEL_STAT * this.n.acc) * env.accel * (1 - FATIGUE_ACCEL * tired);
    switch (this.action) {
      case 'run':
        if (moving) {
          this.turnTo(this.moveX, this.moveY);
          let max = this.sprinting ? this.sprintSpeed : this.runSpeed;
          if (this.stamina < TIRED_BELOW) max *= 1 - TIRED_SLOWDOWN * (1 - this.stamina / TIRED_BELOW);
          // Техничные почти не теряют скорость с мячом.
          if (hasBall) max *= 0.84 + 0.11 * this.n.dri;
          if (charging) max *= CHARGE_SLOWDOWN;
          max *= this.contactSlow * env.speed * this.hustle * (1 - FATIGUE_SPEED * tired);
          if (this.injured) max *= INJURED_SPEED;
          targetVx = this.moveX * max;
          targetVy = this.moveY * max;
        }
        break;
      case 'skill':
        targetVx = this.faceX * SKILL_SPEED;
        targetVy = this.faceY * SKILL_SPEED;
        accel *= 5;
        break;
      case 'tackle':
        targetVx = this.faceX * TACKLE_SPEED;
        targetVy = this.faceY * TACKLE_SPEED;
        accel *= 2;
        break;
      case 'slide': {
        const v = SLIDE_SPEED * (0.25 + (0.75 * this.actionTimer) / this.actionTime);
        targetVx = this.faceX * v;
        targetVy = this.faceY * v;
        accel *= 5;
        break;
      }
      case 'dive': {
        targetVx = this.vx;
        targetVy = this.vy;
        const t = this.actionTimer / this.actionTime;
        this.z = DIVE_JUMP * 4 * t * (1 - t);
        break;
      }
      case 'off':
        targetVy = this.y < PITCH_H / 2 ? -WALK_OFF_SPEED : WALK_OFF_SPEED;
        this.turnTo(0, targetVy);
        break;
      default:
        break; // kick, throw, recover, stumble, down, hold — торможение до нуля
    }
    this.contactSlow = 1;
    this.hustle = 1;

    const dvx = targetVx - this.vx;
    const dvy = targetVy - this.vy;
    const dv = Math.sqrt(dvx * dvx + dvy * dvy);
    const k = dv <= accel * dt ? 1 : (accel * dt) / dv;
    this.vx += dvx * k;
    this.vy += dvy * k;

    if (this.sprinting) {
      if (env.fatigue) this.stamina -= (SPRINT_DRAIN - SPRINT_DRAIN_STAT * this.n.sta) * env.drain * dt;
      if (this.stamina < 0) this.stamina = 0;
    } else {
      this.stamina += STAMINA_REGEN * (0.6 + 0.6 * this.n.sta) * dt;
    }
    if (env.fatigue) {
      const effort = this.speed / this.sprintSpeed;
      this.fatigue += (FATIGUE_BASE + FATIGUE_EFFORT * effort) * (1.35 - 0.85 * this.n.sta) * env.fatigueRate * gameMinutes;
      if (this.fatigue > 1) this.fatigue = 1;
    }
    const cap = 1 - FATIGUE_STAMINA * tired;
    if (this.stamina > cap) this.stamina = cap;

    this.x += this.vx * dt;
    this.y += this.vy * dt;
    const limit = BOARD_DIST - BOARD_GAP;
    if (this.x < -limit) this.x = -limit;
    else if (this.x > PITCH_W + limit) this.x = PITCH_W + limit;
    if (this.y < -limit) this.y = -limit;
    else if (this.y > PITCH_H + limit) this.y = PITCH_H + limit;
    this.runDistance += this.speed * dt;

    this.advanceAction(dt);
  }

  private advanceAction(dt: number): void {
    if (this.action === 'off') {
      if (this.y <= -LEFT_PITCH || this.y >= PITCH_H + LEFT_PITCH) this.hidden = true;
      return;
    }
    if (this.action === 'run' || this.action === 'hold') return;
    this.actionTimer -= dt;
    if (this.actionTimer > 0) return;
    this.z = 0;
    if (this.action === 'slide') this.begin('recover', SLIDE_RECOVER);
    else if (this.action === 'dive') this.begin('recover', DIVE_RECOVER);
    else this.action = 'run';
  }
}
