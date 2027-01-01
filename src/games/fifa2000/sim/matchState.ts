import type {
  Difficulty, Formation, GameplayStyle, MatchRequest, MatchRules, PlayerData, TeamData, WeatherType,
} from '../types/contracts';
import { PITCH_CX, PITCH_W } from '../core/constants';
import { Ball } from './ball';
import { CUE_TOUCH, CUE_WHISTLE, CUE_WHISTLE_FULL, CUE_WHISTLE_HALF, CueQueue } from './cues';
import { EventLog } from './eventLog';
import { type BodyEnv, Footballer } from './footballer';
import { FORMATIONS, type Slot } from './formations';
import { GoalFrame } from './goal';
import { Rng } from './rng';
import { SURFACES, createPuddles } from './weather';
import { DIFFICULTIES, type DifficultyProfile, STYLES, type StyleProfile } from './tuning';

/** Общее состояние матча. Модули `sim/` — функции, которые читают и мутируют его на месте. */

/**
 * play — мяч в игре; goal/out/foul — пауза после свистка; setPiece — стандарт готовится;
 * break — перерыв; fullTime — матч окончен.
 */
export type MatchPhase = 'play' | 'goal' | 'out' | 'foul' | 'setPiece' | 'break' | 'fullTime';
export type SetPieceKind = 'throwIn' | 'corner' | 'goalKick' | 'freeKick' | 'penalty';
export type ChargeKind = 'none' | 'lob' | 'shot';
/** Коды `EventLog.detail` для голов. */
export const GOAL_KINDS = ['openPlay', 'header', 'freeKick', 'penalty', 'ownGoal'] as const;
export const SHOT_OPEN = 0;
export const SHOT_HEADER = 1;
export const SHOT_FREE_KICK = 2;
export const SHOT_PENALTY = 3;
export const SHOT_OWN_GOAL = 4;

export const MAX_SHOOTOUT_KICKS = 40;
export const MAX_SUBSTITUTIONS = 3;

/** До этой высоты мяч берётся ногами. */
export const CONTROL_HEIGHT = 14;
const GRAVITY = 300;
// Трение качения из ball.ts: dv/dt = −(48 + 0.45·v), поэтому x(t) имеет точное решение.
const ROLL_K = 0.45;
const ROLL_V = 48 / ROLL_K;


export class TeamState {
  slots: readonly Slot[];
  readonly anchorX = new Float32Array(11);
  readonly anchorY = new Float32Array(11);
  /** Мастерство ИИ 0..1: частота решений и агрессия. Партнёры человека всегда `pro`. */
  skill = 1;
  level: DifficultyProfile = DIFFICULTIES.pro;
  readonly env: BodyEnv = { speed: 1, accel: 1, drain: 1, fatigueRate: 1, fatigue: true };
  substitutions = 0;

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
    public dir: 1 | -1,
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
  readonly cues = new CueQueue();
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

  // ── Правила и стиль: меняются на паузе, применяются через `applySettings()` ──
  readonly rules: MatchRules;
  style: GameplayStyle;
  difficulty: Difficulty;
  tune: StyleProfile;
  weather: WeatherType;

  // ── Судейство ──
  /** Бит i — игрок i был вне игры в момент последнего паса своей команды. */
  offsideMask = 0;
  /** Ближайшее касание не создаёт офсайда: аут, угловой, удар от ворот. */
  offsideExempt = false;
  /** Исполнитель стандарта не может коснуться мяча вторым подряд. */
  noRetouch = -1;
  noRetouchTimer = 0;
  /** Отдавший последний пас — кандидат в ассистенты. */
  passer = -1;
  assist = -1;
  /** Автор последнего удара: гол после рикошета засчитывается ему. */
  shooter = -1;
  shotTimer = 0;
  shotKind = SHOT_OPEN;
  /** 0..1 — насколько удар неудобен вратарю (дальность, сила, закрутка). */
  shotSting = 0;
  readonly log = new EventLog();

  // ── Стандарт ──
  setKind: SetPieceKind = 'throwIn';
  setSide: 0 | 1 = 0;
  setX = 0;
  setY = 0;
  setTimer = 0;
  setReady = false;
  taker = -1;
  aimX = 1;
  aimY = 0;
  /** Задержка ИИ перед ударом. */
  aiDelay = 0;
  /** Пока > 0, в воздухе пенальти: исход решает `keeperContact` по угаданному углу. */
  penaltyTimer = 0;
  penaltyHigh = false;
  penaltyGuessHigh = false;
  penaltyPower = 0;

  // ── Часы ──
  /** 1–2 таймы, 3–4 дополнительное время, 5 серия пенальти. */
  period = 1;
  /** Игровые минуты от начала матча. */
  minute = 0;
  /** Игровые минуты простоя в текущем периоде. */
  stoppage = 0;
  /** Добавленные минуты; −1 — табло ещё не показали. */
  added = -1;

  // ── Серия пенальти ──
  shootout = false;
  /** Результаты по порядку ударов: 0 — не бит, 1 — гол, 2 — промах. Чётные — первая команда. */
  readonly shootoutKicks = new Uint8Array(MAX_SHOOTOUT_KICKS);
  shootoutCount = 0;
  shootoutFirst: 0 | 1 = 0;
  homePens = 0;
  awayPens = 0;
  decidedBy: 'regular' | 'extraTime' | 'goldenGoal' | 'penalties' = 'regular';

  // ── Сообщение для HUD ──
  notice = '';
  /** Индекс в `squad` или −1: игрок может уже уйти с поля. */
  noticePlayer = -1;
  /** 0 — нет, 1 — жёлтая, 2 — красная. */
  noticeCard = 0;
  /** Индекс нарушителя на поле — над ним рисуется карточка. */
  cardIndex = -1;

  /** Вынужденная замена для HUD: кто вышел (−1 — замен не осталось) и вместо кого. */
  subOut = -1;
  subIn = -1;
  subTimer = 0;
  subInjury = false;
  /** Сколько плановых замен ИИ уже рассмотрел. */
  readonly aiSubWindows = new Uint8Array(2);

  // ── Заявка ──
  /** Все заявленные: старт и запас хозяев, затем гостей. */
  readonly squad: PlayerData[] = [];
  readonly squadYellow: Uint8Array;
  /** 0 — запасной, 1 — на поле, 2 — заменён, 3 — удалён. */
  readonly squadStatus: Uint8Array;
  readonly squadFatigue: Float32Array;
  private readonly awayBenchStart: number;
  private readonly homeBenchStart: number;
  private readonly awayStart: number;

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
      new TeamState(home, 0, 1, request.homeFormation),
      new TeamState(away, 1, -1, request.awayFormation),
    ];
    this.humanTeam = request.humanSide === 'home' ? 0 : request.humanSide === 'away' ? 1 : -1;
    this.rules = { ...request.rules };
    this.style = request.style;
    this.difficulty = request.difficulty;
    this.tune = STYLES[request.style];
    this.weather = request.weather;
    this.ball.puddles = createPuddles(request.seed);

    for (const id of request.homeLineup) this.addPlayer(home, id, 0);
    this.homeBenchStart = this.squad.length;
    for (const id of request.homeBench) this.squad.push(findPlayer(home, id));
    this.awayStart = this.squad.length;
    for (const id of request.awayLineup) this.addPlayer(away, id, 1);
    this.awayBenchStart = this.squad.length;
    for (const id of request.awayBench) this.squad.push(findPlayer(away, id));
    this.squadYellow = new Uint8Array(this.squad.length);
    this.squadStatus = new Uint8Array(this.squad.length);
    this.squadFatigue = new Float32Array(this.squad.length);
    for (const p of this.players) this.squadStatus[p.squadIndex] = 1;
    this.applySettings();
    if (this.players.length !== 22) throw new Error('В стартовом составе должно быть по 11 игроков');
    this.setFormation(0, request.homeFormation);
    this.setFormation(1, request.awayFormation);
  }

  private addPlayer(team: TeamData, id: string, side: 0 | 1): void {
    const data = findPlayer(team, id);
    this.players.push(new Footballer(data, this.squad.length, this.players.length, side));
    this.squad.push(data);
  }

  /** Вызывать после любого изменения `style`, `difficulty`, `weather` или `rules`. */
  applySettings(): void {
    this.tune = STYLES[this.style];
    this.ball.surface = SURFACES[this.weather];
    for (let i = 0; i < 2; i++) {
      const team = this.teams[i];
      team.level = this.humanTeam === i ? DIFFICULTIES.pro : DIFFICULTIES[this.difficulty];
      team.skill = team.level.skill;
      const env = team.env;
      env.speed = this.tune.speed * team.level.speed;
      env.accel = this.tune.accel * this.ball.surface.accel;
      env.drain = this.tune.drain;
      env.fatigueRate = this.tune.fatigueRate;
      env.fatigue = this.rules.fatigue;
    }
  }

  sideOfSquad(squadIndex: number): 0 | 1 {
    return squadIndex < this.awayStart ? 0 : 1;
  }

  /** Запасной на позицию `data` или −1. Вратаря меняет только вратарь. */
  findSubstitute(side: 0 | 1, data: PlayerData): number {
    if (this.teams[side].substitutions >= MAX_SUBSTITUTIONS) return -1;
    const from = side === 0 ? this.homeBenchStart : this.awayBenchStart;
    const to = side === 0 ? this.awayStart : this.squad.length;
    let fallback = -1;
    for (let i = from; i < to; i++) {
      if (this.squadStatus[i] !== 0) continue;
      const keeper = this.squad[i].position === 'GK';
      if (keeper !== (data.position === 'GK')) continue;
      if (this.squad[i].position === data.position) return i;
      fallback = i;
    }
    return fallback;
  }

  /** Выпускает заявленного `next` на место `p`; `status` — судьба ушедшего (2 или 3). */
  replacePlayer(p: Footballer, next: number, status: number): void {
    this.squadFatigue[p.squadIndex] = p.fatigue;
    this.squadStatus[p.squadIndex] = status;
    this.squadStatus[next] = 1;
    p.assign(this.squad[next], next);
  }

  activeCount(side: 0 | 1): number {
    let n = 0;
    for (let i = side * 11; i < side * 11 + 11; i++) if (!this.players[i].sentOff) n++;
    return n;
  }

  /** Свисток: пауза с сообщением, затем стандарт. */
  award(
    kind: SetPieceKind, side: 0 | 1, x: number, y: number,
    phase: 'out' | 'foul', pause: number, notice: string,
  ): void {
    this.stopPlay(phase, pause, notice);
    this.setKind = kind;
    this.setSide = side;
    this.setX = x;
    this.setY = y;
    this.taker = -1;
    this.setReady = false;
  }

  stopPlay(phase: MatchPhase, pause: number, notice: string): void {
    if (phase === 'out' || phase === 'foul') this.cues.push(CUE_WHISTLE, this.ball.x, 1);
    else if (phase === 'break') this.cues.push(CUE_WHISTLE_HALF, PITCH_CX, 1);
    else if (phase === 'fullTime') this.cues.push(CUE_WHISTLE_FULL, PITCH_CX, 1);
    this.phase = phase;
    this.phaseTimer = pause;
    this.owner = this.receiver = -1;
    this.charge = 'none';
    this.power = 0;
    this.ball.aftertouch = 0;
    this.offsideMask = 0;
    this.notice = notice;
    this.noticePlayer = -1;
    this.noticeCard = 0;
    this.cardIndex = -1;
  }

  /** Мяч снова в игре. */
  resumePlay(): void {
    this.phase = 'play';
    this.phaseTimer = 0;
    this.notice = '';
    this.noticePlayer = -1;
    this.noticeCard = 0;
    this.cardIndex = -1;
    this.leftGoal.reset();
    this.rightGoal.reset();
  }

  /** Дальше от своих ворот, чем предпоследний соперник, мяч и середина поля. */
  isOffside(p: Footballer): boolean {
    const team = this.teams[p.team];
    const u = (p.x - team.ownGoalX) * team.dir;
    if (u <= PITCH_CX || u <= (this.ball.x - team.ownGoalX) * team.dir) return false;
    const first = (1 - p.team) * 11;
    let last = -1e9;
    let second = -1e9;
    for (let i = first; i < first + 11; i++) {
      const o = this.players[i];
      if (o.sentOff) continue;
      const d = (o.x - team.ownGoalX) * team.dir;
      if (d > last) {
        second = last;
        last = d;
      } else if (d > second) {
        second = d;
      }
    }
    // Запас в корпус: «на одной линии» — не офсайд.
    return u > second + 4;
  }

  /** Снимок положений вне игры в момент касания мяча игроком `from`. */
  private snapshotOffside(from: Footballer): void {
    this.offsideMask = 0;
    if (this.offsideExempt || !this.rules.offsides || this.shootout) {
      this.offsideExempt = false;
      return;
    }
    for (let i = from.team * 11; i < from.team * 11 + 11; i++) {
      const p = this.players[i];
      if (i !== from.index && !p.sentOff && this.isOffside(p)) this.offsideMask |= 1 << i;
    }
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
    this.snapshotOffside(from);
    this.ball.kick(vx, vy, vz, aftertouch, (0.5 + 0.5 * from.n.cur) * this.tune.aftertouch);
    from.startKick();
    from.touchCooldown = 0.35;
    this.owner = -1;
    this.lastTouch = from.index;
    this.passer = from.index;
    this.shotSting = 0;
    this.receiver = receiver;
    this.receiveTimer = 3.5;
    this.leadRun = false;
    this.charge = 'none';
    this.power = 0;
    if (from.team === this.humanTeam && receiver >= 0) this.controlled = receiver;
  }

  gain(p: Footballer): void {
    // Ассист — только если мяч дошёл от партнёра без касаний соперника.
    const last = this.players[this.lastTouch];
    if (last.team !== p.team) this.assist = this.passer = -1;
    else if (this.passer >= 0 && this.passer !== p.index) this.assist = this.passer;
    this.offsideMask = 0;
    this.noRetouch = -1;
    this.shotTimer = 0;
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
    // Касание вратаря озвучивает сейв.
    if (toucher.index % 11 !== 0) {
      this.cues.push(CUE_TOUCH, this.ball.x, Math.sqrt(vx * vx + vy * vy) / 320);
    }
    if (this.offsideMask !== 0 && this.players[this.lastTouch].team === toucher.team) this.snapshotOffside(toucher);
    this.noRetouch = -1;
    this.ball.kick(vx, vy, vz, 0, 1);
    this.owner = -1;
    this.receiver = -1;
    this.lastTouch = toucher.index;
    this.charge = 'none';
    this.power = 0;
  }
}
