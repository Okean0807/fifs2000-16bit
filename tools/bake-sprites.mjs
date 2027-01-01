/**
 * Build-time генератор спрайтшита футболиста: 3D-модель → ортокамера → суперсэмплинг →
 * cel-shading → обводка → PNG + JSON.
 * Только Node (zlib), без зависимостей. В бандл игры не попадает.
 *
 *   npm run bake-sprites
 *
 * Мастер-лист: верхняя половина — «зона × тон» (каждая зона своим цветом, тон — ступень cel-shading),
 * нижняя — развёртка майки для узоров: R — угол вокруг торса (128 — грудь), G — высота от воротника.
 * Игра перекрашивает зоны в цвета формы (`src/games/fifa2000/render/sprites.ts`).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const CELL_W = 40;
const CELL_H = 48;
const ANCHOR_X = 20;
const ANCHOR_Y = 40;
const SUPER = 4;
const ELEVATION = (26 * Math.PI) / 180;
/** Доля закрашенных подпикселей, с которой пиксель считается непрозрачным. */
const COVERAGE = 0.45;
/** Пикселей на единицу модели; растянутые позы мельче, чтобы не выйти за ячейку. */
const SCALE = 0.94;
/** Стоя все позы одного роста; меньше только распластанные. */
const SCALE_BY_ANIMATION = { slide: 0.92, down: 0.88, gk_dive: 0.88 };
/** Порог toon-шейдинга: темнее — тень. Блик — только там, где свет почти в лоб. */
const SHADOW_LIGHT = 0.36;
const FACE_SHADOW_LIGHT = 0.16;
const SHINE_LIGHT = 0.9;
const SHINE_ZONES = new Set(['shirt', 'sleeve', 'hair', 'boots']);

const OUT = new URL('../public/assets/fifa2000/', import.meta.url);

// ───────────────────────── Зоны и тона ─────────────────────────

const ZONES = {
  skin: [230, 170, 130],
  hair: [128, 76, 34],
  shirt: [44, 92, 222],
  sleeve: [56, 196, 220],
  shorts: [212, 44, 64],
  socks: [238, 196, 40],
  trim: [244, 120, 200],
  boots: [96, 96, 112],
  forearm: [196, 140, 104],
  hand: [156, 104, 80],
  elbow: [150, 84, 200],
  /** Внешний контур: в игре не перекрашивается. */
  ink: [24, 20, 26],
};
const ZONE_NAMES = Object.keys(ZONES);
/** 0 — разделитель (на 60% темнее базы), 1 — тень, 2 — база, 3 — блик. */
const TONES = [-0.6, -0.27, 0, 0.24];
const LINE = 0;
const SHADE = 1;
const BASE = 2;
const SHINE = 3;

function toned([r, g, b], k) {
  const f = (c) => Math.round(k > 0 ? c + (255 - c) * k : c * (1 + k));
  return [f(r), f(g), f(b)];
}

// ───────────────────────── Векторы ─────────────────────────

const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => mul(a, 1 / (len(a) || 1));
const rotX = ([x, y, z], a) => [x, y * Math.cos(a) - z * Math.sin(a), y * Math.sin(a) + z * Math.cos(a)];
const rotY = ([x, y, z], a) => [x * Math.cos(a) + z * Math.sin(a), y, -x * Math.sin(a) + z * Math.cos(a)];
const rotZ = ([x, y, z], a) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a), z];

// ───────────────────────── Позы ─────────────────────────

/**
 * Углы в радианах. Нога: [сгиб бедра вперёд, сгиб колена, отведение].
 * Рука: [вынос вперёд, отведение, сгиб локтя].
 */
const STAND = {
  hip: 19.2, lean: 0.1, twist: 0, head: 0,
  legL: [0.28, 0.3, 0.12], legR: [-0.2, 0.16, 0.12],
  armL: [0.08, 0.32, 0.45], armR: [0.08, 0.32, 0.45],
  pitch: 0, roll: 0, lift: 0, shift: 0,
};
const pose = (over) => ({ ...STAND, ...over });

function runPose(i, n) {
  const t = (i / n) * Math.PI * 2;
  const leg = (phase) => {
    const s = Math.sin(t + phase);
    const c = Math.cos(t + phase);
    // Маховая нога (c > 0) высоко складывается, опорная пружинит.
    return [0.24 + 0.82 * s, 0.5 + 1.35 * Math.max(0, c), 0.05];
  };
  const arm = (phase) => {
    const s = Math.sin(t + phase);
    return [0.95 * s, 0.3, 1.45 + 0.25 * s];
  };
  return pose({
    hip: 17.9 + 1.4 * Math.abs(Math.cos(t)), lean: 0.38, head: -0.18, twist: 0.18 * Math.sin(t),
    legL: leg(0), legR: leg(Math.PI), armL: arm(Math.PI), armR: arm(0),
  });
}

const ANIMATIONS = {
  idle: [pose({}), pose({ hip: 18.8, lean: 0.13, legL: [0.31, 0.4, 0.12], legR: [-0.17, 0.26, 0.12], armL: [0.08, 0.38, 0.5], armR: [0.08, 0.38, 0.5] })],
  run: Array.from({ length: 8 }, (_, i) => runPose(i, 8)),
  kick: [
    // Замах, удар, проводка: бьющая нога — правая.
    pose({ hip: 18.4, lean: 0.3, twist: -0.4, legR: [-1.1, 1.9, 0.06], legL: [0.4, 0.45, 0.14], armL: [0.9, 1.0, 0.5], armR: [-0.9, 0.7, 0.6] }),
    pose({ hip: 18.6, lean: -0.1, twist: 0.2, legR: [0.85, 0.2, 0.02], legL: [-0.1, 0.35, 0.14], armL: [-0.4, 1.35, 0.35], armR: [0.4, 0.9, 0.5] }),
    pose({ hip: 19.6, lean: -0.26, twist: 0.5, legR: [1.75, 0.3, -0.08], legL: [-0.3, 0.2, 0.1], armL: [-0.8, 1.35, 0.3], armR: [1.0, 0.6, 0.6] }),
  ],
  pass: [pose({ hip: 19, lean: 0.12, twist: 0.2, legR: [0.55, 0.3, 0.22], legL: [-0.15, 0.3, 0.08], armL: [0.2, 0.75, 0.5], armR: [-0.4, 0.5, 0.5] })],
  tackle: [pose({ hip: 14, lean: 0.5, head: -0.25, legR: [1.3, 0.12, 0.12], legL: [-0.6, 1.4, 0.2], armL: [0.3, 1.1, 0.5], armR: [-0.5, 0.9, 0.5] })],
  slide: [pose({ hip: 5, pitch: -1.12, lean: 0.35, head: 0.5, legR: [0.7, 0.04, 0.06], legL: [0.1, 1.9, 0.35], armL: [-0.7, 0.9, 0.4], armR: [0.1, 1.2, 0.5], shift: 0 })],
  chest: [pose({ hip: 19, lean: -0.34, head: 0.35, legL: [0.25, 0.4, 0.14], legR: [-0.25, 0.25, 0.14], armL: [-0.25, 1.15, 0.5], armR: [-0.25, 1.15, 0.5] })],
  header: [pose({ hip: 19.5, lift: 2.5, lean: 0.28, head: 0.35, legL: [-0.1, 1.2, 0.08], legR: [-0.45, 1.5, 0.08], armL: [0.5, 1.0, 0.8], armR: [0.5, 1.0, 0.8] })],
  throw: [pose({ hip: 19.4, lean: -0.14, legL: [0.3, 0.2, 0.08], legR: [-0.3, 0.3, 0.08], armL: [2.45, 0.35, 1.35], armR: [2.45, 0.35, 1.35] })],
  celebrate: [
    pose({ lift: 1.5, lean: -0.08, head: -0.15, legL: [0.35, 1.0, 0.1], legR: [-0.15, 0.4, 0.1], armL: [0.6, 1.9, 0.7], armR: [0.6, 1.9, 0.7] }),
    pose({ hip: 18.6, lean: 0.05, legL: [0.4, 0.5, 0.14], legR: [-0.3, 0.4, 0.14], armL: [0.1, 0.35, 0.5], armR: [2.2, 0.55, 1.5] }),
  ],
  down: [pose({ hip: 3.2, pitch: 1.5, lean: 0, head: -0.4, legL: [0.15, 0.5, 0.2], legR: [-0.1, 0.15, 0.15], armL: [1.9, 0.8, 0.6], armR: [1.2, 0.9, 0.9] })],
  gk_dive: [
    pose({ hip: 14, lift: 1, pitch: 0.75, lean: 0.1, head: -0.4, legL: [-0.2, 0.7, 0.1], legR: [0.3, 0.9, 0.1], armL: [2.6, 0.35, 0.2], armR: [2.6, 0.35, 0.2] }),
    pose({ hip: 10, lift: 2, pitch: 1.38, lean: -0.08, head: -0.6, legL: [-0.35, 0.3, 0.12], legR: [0.35, 0.8, 0.14], armL: [2.95, 0.16, 0.05], armR: [2.95, 0.16, 0.05] }),
  ],
  hold: [pose({ lean: 0.12, armL: [0.75, 0.22, 1.35], armR: [0.75, 0.22, 1.35] })],
  ready: [pose({ hip: 15.8, lean: 0.55, head: -0.4, legL: [0.7, 1.3, 0.34], legR: [0.7, 1.3, 0.34], armL: [0.6, 0.95, 0.7], armR: [0.6, 0.95, 0.7] })],
};

// ───────────────────────── Скелет и тело ─────────────────────────

/**
 * Рост ≈ 41 единица = 41 px до проекции, голова 6.4 — 1/6.4 роста.
 * Примитивы: «круглый конус» между двумя точками с радиусами; `flat` сплющивает по оси взгляда тела.
 */
function buildBody(p) {
  const parts = [];
  // `group` отделяет конечности друг от друга: по стыкам групп проходит разделительная линия.
  let group = 'torso';
  const cone = (a, b, ra, rb, zone, opts = {}) => parts.push({ a, b, ra, rb, zone, group, ...opts });
  const hip = [0, p.hip, 0];

  // Туловище: таз → талия → грудь, с наклоном и поворотом плеч.
  const up = (h, w = 0, d = 0) => add(hip, rotX(rotY([w, h, d], p.twist * Math.min(1, h / 10)), p.lean));
  const front = norm(sub(up(8, 0, 1), up(8)));
  const side = norm(sub(up(8, 1, 0), up(8)));
  const spine = norm(sub(up(12), up(2)));
  const torso = { front, side, spine, collar: up(13.2) };

  // Таз и ягодицы дают объём в профиль.
  cone(up(0.5), up(2.8), 3.45, 3.15, 'shorts', { axes: torso, flat: 1.15 });
  cone(up(1, -1.3, -1.8), up(1, 1.3, -1.8), 2.3, 2.3, 'shorts');
  cone(up(3.1), up(8.4), 3.0, 4.05, 'shirt', { axes: torso, flat: 1.18, torso });
  cone(up(8.4), up(11.2), 4.05, 3.6, 'shirt', { axes: torso, flat: 1.18, torso });
  // Грудь выдаётся вперёд, плечевой пояс — самая широкая часть силуэта.
  cone(up(9.3, -1.5, 1.7), up(9.3, 1.5, 1.7), 2.6, 2.6, 'shirt', { torso });
  cone(up(11.2, -3.7), up(11.2, 3.7), 2.4, 2.4, 'shirt', { torso });
  cone(up(12.4), up(14.4), 1.55, 1.35, 'skin', { tone: SHADE });
  cone(up(12.6, 0, 1), up(12.6, 0, 1), 0.85, 0.85, 'trim');

  // Голова.
  const neck = up(14.2);
  const tilt = p.lean * 0.3 + p.head;
  const headAt = (x, y, z) => add(neck, rotX(rotY([x, y, z], p.twist * 0.4), tilt));
  const center = headAt(0, 2.7, 0.15);
  const hFront = norm(sub(headAt(0, 2.7, 1.15), center));
  const hUp = norm(sub(headAt(0, 3.7, 0.15), center));
  const head = { center, front: hFront, up: hUp };
  group = 'head';
  cone(headAt(0, 2.1, 0.35), headAt(0, 3.4, 0), 2.45, 2.85, 'skin', { head });
  cone(headAt(0, 2.7, 2.45), headAt(0, 2.4, 2.85), 0.6, 0.5, 'skin', { head });
  // Уши — теневыми пятнами на фоне волос.
  for (const side of [-1, 1]) cone(headAt(side * 2.6, 2.7, 0), headAt(side * 2.6, 2.1, 0), 0.75, 0.6, 'skin', { tone: SHADE });

  // Руки.
  for (const [sx, arm] of [[-1, p.armL], [1, p.armR]]) {
    const [pitch, abduct, elbow] = arm;
    const dir = (bend) => {
      let v = rotZ([0, -1, 0], sx * abduct);
      v = rotX(v, -(pitch + bend));
      return rotX(rotY(v, p.twist), p.lean);
    };
    group = sx < 0 ? 'armL' : 'armR';
    const shoulder = up(11.1, sx * 4.9);
    const mid = add(shoulder, mul(dir(0), 3.6));
    const elbowAt = add(shoulder, mul(dir(0), 6.6));
    const wrist = add(elbowAt, mul(dir(elbow), 6));
    cone(shoulder, mid, 2.15, 1.75, 'sleeve', { side: sx });
    cone(mid, elbowAt, 1.5, 1.25, 'elbow');
    cone(elbowAt, wrist, 1.35, 0.95, 'forearm');
    cone(wrist, add(wrist, mul(dir(elbow), 1.1)), 1.15, 1.05, 'hand');
  }

  // Ноги.
  for (const [sx, leg] of [[-1, p.legL], [1, p.legR]]) {
    const [pitch, knee, abduct] = leg;
    const dir = (angle) => rotX(rotZ([0, -1, 0], sx * abduct), -angle);
    group = sx < 0 ? 'legL' : 'legR';
    const top = add(hip, [sx * 2.05, 0.2, 0]);
    const kneeAt = add(top, mul(dir(pitch), 9.4));
    const cuff = add(top, mul(dir(pitch), 5.4));
    const ankle = add(kneeAt, mul(dir(pitch - knee), 8.9));
    cone(top, cuff, 2.85, 2.5, 'shorts');
    cone(cuff, kneeAt, 2.1, 1.55, 'skin');
    const calf = add(kneeAt, mul(dir(pitch - knee), 2.6));
    cone(kneeAt, calf, 1.5, 1.95, 'socks');
    cone(kneeAt, add(kneeAt, mul(dir(pitch - knee), 1.2)), 1.62, 1.75, 'trim');
    cone(calf, ankle, 1.95, 1.25, 'socks');
    const toe = rotX(rotZ([0, 0, 1], sx * abduct), -(pitch - knee) * 0.85);
    cone(add(ankle, [0, -0.3, -0.2]), add(ankle, add(mul(toe, 3.1), [0, -0.5, 0])), 1.55, 1.15, 'boots');
  }

  // Падения и броски: тело целиком поворачивается вокруг таза.
  const pivot = hip;
  const turn = (v) => rotZ(rotX(v, p.pitch), p.roll);
  const place = (v) => add(add(pivot, turn(sub(v, pivot))), [0, p.lift, p.shift]);
  // Лежащее тело центрируется над точкой опоры, чтобы не выйти за кадр.
  const recenter = Math.abs(p.pitch) > 0.5 ? -turn([0, 9, 0])[2] * 0.85 : 0;
  const move = (v) => add(place(v), [0, 0, recenter]);
  const turnDir = turn;
  for (const part of parts) {
    part.a = move(part.a);
    part.b = move(part.b);
    if (part.axes) {
      part.axes = { ...part.axes, front: turnDir(part.axes.front), side: turnDir(part.axes.side), spine: turnDir(part.axes.spine) };
    }
  }
  const torsoOut = { front: turnDir(front), side: turnDir(side), spine: turnDir(spine), collar: move(torso.collar) };
  for (const part of parts) {
    if (part.torso) part.torso = torsoOut;
    if (part.head) part.head = { center: move(head.center), front: turnDir(hFront), up: turnDir(hUp) };
  }
  return { parts, torso: torsoOut, back: move(up(8.9, 0, -2.6)) };
}

// ───────────────────────── Рендер ─────────────────────────

/** Расстояние до круглого конуса (I. Quilez). */
function sdCone(p, a, b, ra, rb) {
  const ba = sub(b, a);
  const l2 = dot(ba, ba);
  if (l2 < 1e-6) return len(sub(p, a)) - ra;
  const rr = ra - rb;
  const a2 = l2 - rr * rr;
  const il2 = 1 / l2;
  const pa = sub(p, a);
  const y = dot(pa, ba);
  const z = y - l2;
  const w = sub(mul(pa, l2), mul(ba, y));
  const x2 = dot(w, w);
  const y2 = y * y * l2;
  const z2 = z * z * l2;
  const k = Math.sign(rr) * rr * rr * x2;
  if (Math.sign(z) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - rb;
  if (Math.sign(y) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - ra;
  return (Math.sqrt(x2 * a2 * il2) + y * rr) * il2 - ra;
}

/** `flat` — глубина относительно ширины: пространство масштабируется вдоль оси «вперёд» тела. */
function distance(part, p) {
  if (!part.flat) return sdCone(p, part.a, part.b, part.ra, part.rb);
  const f = part.axes.front;
  const d = dot(sub(p, part.a), f);
  const q = add(p, mul(f, d * (1 / part.flat - 1)));
  return sdCone(q, part.a, part.b, part.ra, part.rb) * Math.min(1, part.flat);
}

const VIEW_UP = [0, Math.cos(ELEVATION), -Math.sin(ELEVATION)];
const TO_CAM = [0, Math.sin(ELEVATION), Math.cos(ELEVATION)];
const RIGHT = [1, 0, 0];
/** Свет сверху-слева и чуть спереди, в мировых осях камеры. */
const LIGHT = norm(add(add(mul(RIGHT, -0.62), mul(VIEW_UP, 0.66)), mul(TO_CAM, 0.72)));

function intersect(part, origin, dir) {
  const mid = mul(add(part.a, part.b), 0.5);
  const radius = len(sub(part.b, part.a)) / 2 + Math.max(part.ra, part.rb) + 0.1;
  const oc = sub(origin, mid);
  const b = dot(oc, dir);
  const disc = b * b - (dot(oc, oc) - radius * radius);
  if (disc < 0) return Infinity;
  const root = Math.sqrt(disc);
  let t = -b - root;
  const far = -b + root;
  for (let i = 0; i < 48 && t <= far; i++) {
    const d = distance(part, add(origin, mul(dir, t)));
    if (d < 0.02) return t;
    t += Math.max(d * 0.95, 0.02);
  }
  return Infinity;
}

function normal(part, p) {
  const e = 0.05;
  return norm([
    distance(part, [p[0] + e, p[1], p[2]]) - distance(part, [p[0] - e, p[1], p[2]]),
    distance(part, [p[0], p[1] + e, p[2]]) - distance(part, [p[0], p[1] - e, p[2]]),
    distance(part, [p[0], p[1], p[2] + e]) - distance(part, [p[0], p[1], p[2] - e]),
  ]);
}

/** Зона и развёртка в точке попадания. */
function classify(part, hit) {
  if (part.head) {
    const rel = sub(hit, part.head.center);
    const y = dot(rel, part.head.up);
    const z = dot(rel, part.head.front);
    // Причёска: чёлка, макушка, затылок и виски; лицо открыто.
    return y > 1.35 || (z < 0.4 && y > -0.7) || (z < -1 && y > -2) ? { zone: 'hair' } : { zone: part.zone };
  }
  if (!part.torso) return { zone: part.zone, u: part.side ?? 0, tone: part.tone };
  const t = part.torso;
  const rel = sub(hit, t.collar);
  const down = -dot(rel, t.spine);
  const lateral = dot(rel, t.side);
  // Воротник — узкий кант у шеи.
  if (down < 0.5 && Math.abs(lateral) < 1.5) return { zone: 'trim' };
  // Угол вокруг оси торса: полосы огибают корпус и видны и анфас, и в профиль.
  return { zone: 'shirt', u: Math.atan2(lateral, dot(rel, t.front)), v: down };
}

function renderCell(body, yaw, wanted) {
  const parts = body.parts.map((part) => {
    const copy = { ...part, a: rotY(part.a, yaw), b: rotY(part.b, yaw) };
    if (part.axes) copy.axes = { ...part.axes, front: rotY(part.axes.front, yaw) };
    if (part.torso) {
      copy.torso = { front: rotY(part.torso.front, yaw), side: rotY(part.torso.side, yaw), spine: rotY(part.torso.spine, yaw), collar: rotY(part.torso.collar, yaw) };
    }
    if (part.head) {
      copy.head = { center: rotY(part.head.center, yaw), front: rotY(part.head.front, yaw), up: rotY(part.head.up, yaw) };
    }
    return copy;
  });
  // Экранные габариты частей — чтобы не пускать лучи мимо.
  const boxes = parts.map((part) => {
    const r = Math.max(part.ra, part.rb) + 0.1;
    const xs = [part.a, part.b].map((v) => dot(v, RIGHT));
    const ys = [part.a, part.b].map((v) => dot(v, VIEW_UP));
    return [Math.min(...xs) - r, Math.max(...xs) + r, Math.min(...ys) - r, Math.max(...ys) + r];
  });

  // Поза, не влезающая от обычной точки опоры (подкат, падение), сдвигается внутри ячейки,
  // а не мельчает; масштаб уменьшается, только если фигура больше самой ячейки.
  const extent = [0, 1, 2, 3].map((k) => (k % 2 ? Math.max : Math.min)(...boxes.map((box) => box[k])));
  const scale = Math.min(wanted, (CELL_W - 5) / (extent[1] - extent[0]), (CELL_H - 5) / (extent[3] - extent[2]));
  const fit = (low, high) => (low > 0 ? low : high < 0 ? high : 0);
  const dx = Math.round(fit(2 - ANCHOR_X - extent[0] * scale, CELL_W - 3 - ANCHOR_X - extent[1] * scale));
  const dy = Math.round(fit(2 - ANCHOR_Y + extent[3] * scale, CELL_H - 3 - ANCHOR_Y + extent[2] * scale));

  const W = CELL_W * SUPER;
  const H = CELL_H * SUPER;
  const samples = new Array(W * H).fill(null);
  const dir = mul(TO_CAM, -1);
  for (let sy = 0; sy < H; sy++) {
    const upv = (ANCHOR_Y + dy - (sy + 0.5) / SUPER) / scale;
    for (let sx = 0; sx < W; sx++) {
      const x = ((sx + 0.5) / SUPER - ANCHOR_X - dx) / scale;
      const origin = add(add(mul(RIGHT, x), mul(VIEW_UP, upv)), mul(TO_CAM, 100));
      let best = Infinity;
      let which = -1;
      for (let i = 0; i < parts.length; i++) {
        const box = boxes[i];
        if (x < box[0] || x > box[1] || upv < box[2] || upv > box[3]) continue;
        const t = intersect(parts[i], origin, dir);
        if (t < best) {
          best = t;
          which = i;
        }
      }
      if (which < 0) continue;
      const hit = add(origin, mul(dir, best));
      const n = normal(parts[which], hit);
      samples[sy * W + sx] = { ...classify(parts[which], hit), group: parts[which].group, light: Math.max(0, dot(n, LIGHT)), depth: best };
    }
  }

  // Даунскейл: зона — большинством, свет — средним по её подпикселям.
  const cell = new Array(CELL_W * CELL_H).fill(null);
  for (let y = 0; y < CELL_H; y++) {
    for (let x = 0; x < CELL_W; x++) {
      const groups = new Map();
      let total = 0;
      for (let j = 0; j < SUPER; j++) {
        for (let i = 0; i < SUPER; i++) {
          const s = samples[(y * SUPER + j) * W + x * SUPER + i];
          if (!s) continue;
          total++;
          let g = groups.get(s.zone);
          if (!g) groups.set(s.zone, (g = []));
          g.push(s);
        }
      }
      if (total < SUPER * SUPER * COVERAGE) continue;
      let list = [];
      for (const g of groups.values()) if (g.length > list.length) list = g;
      const avg = (key) => list.reduce((sum, s) => sum + (s[key] ?? 0), 0) / list.length;
      const light = avg('light');
      const zone = list[0].zone;
      // Лицо остаётся светлым почти со всех сторон: так голова читается на мелком спрайте.
      const threshold = zone === 'skin' && list[0].group === 'head' ? FACE_SHADOW_LIGHT : SHADOW_LIGHT;
      let tone = list[0].tone ?? (light < threshold ? SHADE : BASE);
      if (light > SHINE_LIGHT && SHINE_ZONES.has(zone)) tone = SHINE;
      // Угол нельзя усреднять (разрыв на спине) — берём средний по порядку подпиксель.
      const mid = list[list.length >> 1];
      cell[y * CELL_W + x] = { zone, tone, group: list[0].group, u: mid.u ?? 0, v: avg('v'), depth: avg('depth') };
    }
  }
  return { cell: outline(despeckle(cell)), scale, dx, dy };
}

const NEIGHBOURS = [[-1, 0], [1, 0], [0, -1], [0, 1]];

function around(cell, x, y) {
  return NEIGHBOURS.map(([ox, oy]) => {
    const nx = x + ox;
    const ny = y + oy;
    return nx < 0 || ny < 0 || nx >= CELL_W || ny >= CELL_H ? null : cell[ny * CELL_W + nx];
  });
}

/** Убирает зерно: одиночный пиксель чужого тона внутри своей зоны берёт тон соседей. */
function despeckle(cell) {
  return cell.map((c, i) => {
    if (!c) return null;
    const same = around(cell, i % CELL_W, (i / CELL_W) | 0).filter((n) => n && n.zone === c.zone);
    if (same.length < 2 || same.some((n) => n.tone === c.tone)) return c;
    return { ...c, tone: same[0].tone };
  });
}

/**
 * Обводка. Внутри — тонкий разделитель на дальнем из двух пикселей, где сходятся разные конечности,
 * и по поясу; снаружи — сплошной 1px тёмный контур вокруг всего силуэта.
 */
function outline(cell) {
  const out = cell.slice();
  for (let i = 0; i < cell.length; i++) {
    const c = cell[i];
    const x = i % CELL_W;
    const y = (i / CELL_W) | 0;
    const near = around(cell, x, y);
    if (c) {
      const behind = near.some((n) => n && n.group !== c.group && c.depth - n.depth > 0.9) ||
        near.some((n) => n && c.depth - n.depth > 3);
      const waist = c.zone === 'shorts' && near[2] && (near[2].zone === 'shirt');
      if (behind || waist) out[i] = { ...c, tone: LINE };
    } else {
      const source = near.find((n) => n);
      if (source) out[i] = { zone: 'ink', tone: BASE, depth: source.depth };
    }
  }
  return out;
}

// ───────────────────────── PNG ─────────────────────────

const CRC = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  let crc = 0xffffffff;
  for (const byte of body) crc = CRC[(crc ^ byte) & 255] ^ (crc >>> 8);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE((crc ^ 0xffffffff) >>> 0, body.length + 4);
  return out;
}

function png(width, height, rgba) {
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, 6, 0, 0, 0], 8);
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', head), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ───────────────────────── Сборка листа ─────────────────────────

const animations = {};
const poses = [];
const scales = [];
for (const [name, list] of Object.entries(ANIMATIONS)) {
  animations[name] = { from: poses.length, count: list.length };
  poses.push(...list);
  for (let i = 0; i < list.length; i++) scales.push(SCALE_BY_ANIMATION[name] ?? SCALE);
}
const columns = poses.length;
const width = columns * CELL_W;
const half = 8 * CELL_H;
const pixels = Buffer.alloc(width * half * 2 * 4);
const numbers = [];
const clipped = [];
const shrunk = [];

const palette = {};
const used = new Set();
for (const name of ZONE_NAMES) {
  palette[name] = TONES.map((k) => toned(ZONES[name], k));
  for (const rgb of palette[name]) {
    if (used.has(rgb.join())) throw new Error(`Цвета зон совпали: ${name} ${rgb}`);
    used.add(rgb.join());
  }
}

const byte = (v) => Math.max(0, Math.min(255, Math.round(v)));
const started = Date.now();
for (let row = 0; row < 8; row++) {
  const yaw = (row * Math.PI) / 4;
  for (let col = 0; col < columns; col++) {
    const body = buildBody(poses[col]);
    const { cell, scale, dx, dy } = renderCell(body, yaw, scales[col]);
    if (scale < scales[col] * 0.999) shrunk.push(`${row}:${col} ×${(scale / scales[col]).toFixed(2)}`);
    for (let y = 0; y < CELL_H; y++) {
      for (let x = 0; x < CELL_W; x++) {
        const c = cell[y * CELL_W + x];
        if (!c) continue;
        if (x === 0 || y === 0 || x === CELL_W - 1 || y === CELL_H - 1) clipped.push(`${row}:${col}`);
        const at = ((row * CELL_H + y) * width + col * CELL_W + x) * 4;
        pixels.set([...palette[c.zone][c.tone], 255], at);
        if (c.zone === 'shirt') pixels.set([byte(128 + (c.u / Math.PI) * 127), byte(c.v * 16), 0, 255], at + half * width * 4);
        if (c.zone === 'sleeve') pixels.set([byte(128 + c.u * 64), 0, 0, 255], at + half * width * 4);
      }
    }
    // Точка номера — на спине, только когда она обращена к зрителю и тело стоит.
    const facing = dot(rotY(mul(body.torso.front, -1), yaw), TO_CAM);
    const upright = body.torso.spine[1] > 0.8;
    if (facing > 0.45 && upright) {
      const p = rotY(body.back, yaw);
      numbers.push(
        Math.round(ANCHOR_X + dx + dot(p, RIGHT) * scale),
        Math.round(ANCHOR_Y + dy - dot(p, VIEW_UP) * scale) - 3,
      );
    } else {
      numbers.push(-1, -1);
    }
  }
}

mkdirSync(OUT, { recursive: true });
writeFileSync(new URL('player_master.png', OUT), png(width, half * 2, pixels));
writeFileSync(new URL('player_master.json', OUT), `${JSON.stringify({
  cell: { w: CELL_W, h: CELL_H },
  anchor: { x: ANCHOR_X, y: ANCHOR_Y },
  columns,
  tones: TONES,
  rows: ['S', 'SE', 'E', 'NE', 'N', 'NW', 'W', 'SW'],
  uvOffsetY: half,
  animations,
  palette,
  /** [row * columns + col] → x, y центра номера в ячейке или −1. */
  numbers,
})}\n`);
console.log(`player_master: ${width}×${half * 2}, ${columns} кадров × 8 направлений, ${((Date.now() - started) / 1000).toFixed(1)} с`);
if (clipped.length) console.warn(`Касаются края ячейки (строка:кадр): ${[...new Set(clipped)].join(' ')}`);
if (shrunk.length) console.log(`Уменьшены, чтобы влезть: ${shrunk.join(', ')}`);
