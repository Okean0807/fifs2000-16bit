import type { Difficulty, Formation, MatchRequest, PlayerData, TeamData } from '../types/contracts';
import { PITCH_CX, PITCH_W } from '../core/constants';
import { Ball } from './ball';
import { Footballer } from './footballer';
import { FORMATIONS, type Slot } from './formations';
import { GoalFrame } from './goal';
import { Rng } from './rng';

/** Общее состояние матча. Модули `sim/` — функции, которые читают и мутируют его на месте. */

export type MatchPhase = 'play' | 'goal' | 'out';
export type ChargeKind = 'none' | 'lob' | 'shot';

/** До этой высоты мяч берётся ногами. */
export const CONTROL_HEIGHT = 14;
const GRAVITY = 300;
// Трение качения из ball.ts: dv/dt = −(48 + 0.45·v), поэтому x(t) имеет точное решение.
const ROLL_K = 0.45;
const ROLL_V = 48 / ROLL_K;

const SKILL_BY_DIFFICULTY: Readonly<Record<Difficulty, number>> = {
  amateur: 0.5, semiPro: 0.68, professional: 0.84, worldClass: 1,
};

export class TeamState {
  slots: readonly Slot[];
  readonly anchorX = new Float32Array(11);
  readonly anchorY = new Float32Array(11);
  /** Мастерство ИИ 0..1: частота решений и агрессия. Для партнёров человека тоже действует. */
  skill = 1;

  /** Роли фазы, индексы футболистов или −1. */
  chaser = -1;
  second = -1;
  contain = -1;
  supportA = -1;
  supportB = -1;
  /** x последнего полевого защитника СОПЕРНИКА — линия, вдоль которой открываются нападающие. */
  offsideX = PITCH_CX;

  constructor(
    readonly data: TeamData,
    readonly side: 0 | 1,
    /** Направление атаки по x. */
    readonly dir: 1 | -1,
    public formation: Formation,
  ) {
    this.slots = FORMATIONS[formation];
  }

  get first(): number {
    return this.side * 11;
  }
  get ownGoalX(): number {
    return this.dir > 0 ? 0 : PITCH_W;
  }
  get targetGoalX(): number {
    return this.dir > 0 ? PITCH_W : 0;
  }
}

function findPlayer(team: TeamData, id: string): PlayerData {
  const found = team.players.find((p) => p.id === id);
  if (!found) throw new Error(`Игрок ${id} не найден в составе ${team.id}`);
  return found;
}

export class MatchState {
  readonly ball = new Ball();
  readonly players: Footballer[] = [];
  readonly teams: readonly [TeamState, TeamState];
  readonly rng: Rng;
  readonly leftGoal = new GoalFrame(-1);
  readonly rightGoal = new GoalFrame(1);

  /** Индекс владельца мяча или −1. */
  owner = -1;
  lastTouch = 0;
  /** Адресат паса в полёте или −1. */
  receiver = -1;
  receiveTimer = 0;
  /** Пас вразрез: адресат бежит в эту точку, а не навстречу мячу. */
  leadRun = false;
  leadX = 0;
  leadY = 0;
  /** Мяч нельзя отбирать: только что введён в игру. */
  protectTimer = 0;

  /** 0/1 — команда человека, −1 — матч ИИ. */
  readonly humanTeam: 0 | 1 | -1;
  controlled = -1;
  charge: ChargeKind = 'none';
  /** Заряд удара или навеса, 0..1. */
  power = 0;
  /** Крестовина в момент последнего паса: пока её держат, приём автоматический. */
  passDirX = 0;
  passDirY = 0;
  /** Удержание `X` без мяча: прессинг вторым. */
  callSecondPress = false;
  /** Удержание `Y` без мяча: выход вратаря. */
  callKeeper = false;
  /** Удержание `C`: удар головой при верховом мяче. */
  wantsHeader = false;

  homeScore = 0;
  awayScore = 0;
  /** Секунды реального времени, пока мяч в игре. */
  clock = 0;
  phase: MatchPhase = 'play';
  phaseTimer = 0;
  /** Автор последнего гола или −1. */
  lastScorer = -1;
  ownGoal = false;

  /** Счётчик шагов: разносит решения ИИ по кадрам. */
  tick = 0;
  /** Результат `predictBall`. */
  predX = 0;
  predY = 0;
  /** Через сколько секунд мяч опустится до высоты приёма. */
  ballLandTime = 0;

  constructor(readonly request: MatchRequest) {
    const { home, away } = request;
    this.rng = new Rng(request.seed);
    this.teams = [
      new TeamState(home, 0, 1, home.formation),
      new TeamState(away, 1, -1, away.formation),
    ];
    this.humanTeam = request.humanSide === 'home' ? 0 : request.humanSide === 'away' ? 1 : -1;
    const skill = SKILL_BY_DIFFICULTY[request.difficulty];
    this.teams[0].skill = this.humanTeam === 0 ? SKILL_BY_DIFFICULTY.professional : skill;
    this.teams[1].skill = this.humanTeam === 1 ? SKILL_BY_DIFFICULTY.professional : skill;

    for (const id of request.homeLineup) this.addPlayer(home, id, 0);
    for (const id of request.awayLineup) this.addPlayer(away, id, 1);
    if (this.players.length !== 22) throw new Error('В стартовом составе должно быть по 11 игроков');
    this.setFormation(0, home.formation);
    this.setFormation(1, away.formation);
  }

  private addPlayer(team: TeamData, id: string, side: 0 | 1): void {
    this.players.push(
      new Footballer(findPlayer(team, id), this.players.length, side, this.request.rules.fatigue),
    );
  }

  setFormation(side: 0 | 1, formation: Formation): void {
    const team = this.teams[side];
    team.formation = formation;
    team.slots = FORMATIONS[formation];
    for (let i = 0; i < 11; i++) this.players[side * 11 + i].role = team.slots[i].role;
  }

  /** Команда с мячом: владелец или адресат паса. −1 — мяч ничей. */
  possession(): number {
    if (this.owner >= 0) return this.players[this.owner].team;
    if (this.receiver >= 0) return this.players[this.receiver].team;
    return -1;
  }

  keeperHolds(): boolean {
    return this.owner >= 0 && this.players[this.owner].action === 'hold';
  }

  /** Положение свободного мяча через `t` секунд → `predX/predY`. */
  predictBall(t: number): void {
    const b = this.ball;
    const v = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
    if (v < 1) {
      this.predX = b.x;
      this.predY = b.y;
      return;
    }
    const air = Math.min(t, this.ballLandTime);
    let dist = v * air;
    const roll = t - air;
    if (roll > 0) {
      const v0 = air > 0.15 ? v * 0.8 : v;
      const stop = Math.log((v0 + ROLL_V) / ROLL_V) / ROLL_K;
      const r = Math.min(roll, stop);
      dist += ((v0 + ROLL_V) / ROLL_K) * (1 - Math.exp(-ROLL_K * r)) - ROLL_V * r;
    }
    this.predX = b.x + (b.vx / v) * dist;
    this.predY = b.y + (b.vy / v) * dist;
  }

  /** Раз в шаг, после движения мяча. */
  updateLandTime(): void {
    const b = this.ball;
    if (b.z <= CONTROL_HEIGHT && b.vz <= CONTROL_HEIGHT * 4) {
      this.ballLandTime = 0;
      return;
    }
    const h = b.z - CONTROL_HEIGHT;
    this.ballLandTime = (b.vz + Math.sqrt(Math.max(0, b.vz * b.vz + 2 * GRAVITY * h))) / GRAVITY;
  }

  /** Время до перехвата мяча; точка встречи остаётся в `predX/predY`. */
  interceptTime(p: Footballer): number {
    const speed = p.sprintSpeed * 0.92;
    let t = this.ballLandTime;
    for (let i = 0; i < 5; i++) {
      this.predictBall(t);
      const dx = this.predX - p.x;
      const dy = this.predY - p.y;
      const need = Math.max(0, Math.sqrt(dx * dx + dy * dy) - 8) / speed;
      t = Math.max(this.ballLandTime, (t + need) / 2);
    }
    return t;
  }

  /** Куда бежать адресату паса → `predX/predY`. */
  receivePoint(p: Footballer): void {
    const b = this.ball;
    if (this.leadRun) {
      const toLead = Math.abs(this.leadX - p.x) + Math.abs(this.leadY - p.y);
      const slow = b.vx * b.vx + b.vy * b.vy < 130 * 130;
      // Ближе к точке или к остановке мяча — обычный перехват.
      if (toLead < 25 || slow) this.leadRun = false;
      else {
        this.predX = this.leadX;
        this.predY = this.leadY;
        return;
      }
    }
    this.interceptTime(p);
  }

  /** Расстояние до ближайшего соперника. Вратарь не учитывается, если `skipKeeper`. */
  nearestOpponent(team: number, x: number, y: number, skipKeeper: boolean): number {
    const first = (1 - team) * 11;
    let best = 1e9;
    for (let i = first + (skipKeeper ? 1 : 0); i < first + 11; i++) {
      const o = this.players[i];
      if (o.grounded) continue;
      const dx = o.x - x;
      const dy = o.y - y;
      const d = dx * dx + dy * dy;
      if (d < best) best = d;
    }
    return Math.sqrt(best);
  }

  /** Мяч покидает ногу владельца. `receiver` — индекс адресата или −1. */
  release(
    from: Footballer, vx: number, vy: number, vz: number, aftertouch: number, receiver: number,
  ): void {
    this.ball.kick(vx, vy, vz, aftertouch, 0.5 + 0.5 * from.n.cur);
    from.startKick();
    from.touchCooldown = 0.35;
    this.owner = -1;
    this.lastTouch = from.index;
    this.receiver = receiver;
    this.receiveTimer = 3.5;
    this.leadRun = false;
    this.charge = 'none';
    this.power = 0;
    if (from.team === this.humanTeam && receiver >= 0) this.controlled = receiver;
  }

  gain(p: Footballer): void {
    this.owner = p.index;
    this.lastTouch = p.index;
    this.receiver = -1;
    this.charge = 'none';
    this.power = 0;
    this.ball.stop();
    p.thinkTimer = 0.1;
    p.carryTime = 0;
    if (p.team === this.humanTeam) this.controlled = p.index;
  }

  /** Мяч выбит у владельца и свободен. */
  spill(vx: number, vy: number, vz: number, toucher: Footballer): void {
    this.ball.kick(vx, vy, vz, 0, 1);
    this.owner = -1;
    this.receiver = -1;
    this.lastTouch = toucher.index;
    this.charge = 'none';
    this.power = 0;
  }
}
