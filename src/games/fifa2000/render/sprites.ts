import type { KitColors } from '../types/contracts';
import { type BufferPool, createBuffer, releaseBuffer } from '../../../console/buffer';

/**
 * Спрайты футболистов из пререндера `tools/bake-sprites.mjs`. В мастер-листе цветом закодированы
 * зона тела и ступень cel-shading; при старте матча зоны перекрашиваются в форму и внешность.
 * Всё здесь выполняется при загрузке картриджа, не в игровом цикле.
 *
 * Строки листа: 0 S, 1 SE, 2 E, 3 NE, 4 N, 5 NW, 6 W, 7 SW (S — лицом к зрителю).
 */

const ASSETS = `${import.meta.env.BASE_URL}assets/fifa2000/`;

const ZONES = [
  'skin', 'hair', 'shirt', 'sleeve', 'shorts', 'socks', 'trim', 'boots', 'forearm', 'hand', 'elbow', 'ink',
] as const;
type Zone = (typeof ZONES)[number];

interface Animation {
  from: number;
  count: number;
}

interface MasterMeta {
  cell: { w: number; h: number };
  anchor: { x: number; y: number };
  columns: number;
  tones: number[];
  uvOffsetY: number;
  animations: Record<string, Animation>;
  palette: Record<Zone, [number, number, number][]>;
  numbers: number[];
}

/** Номера кадров (столбцов) нужных анимаций. */
export interface Frames {
  idle: number;
  run: number;
  runCount: number;
  /** Замах; дальше удар и проводка. */
  kick: number;
  pass: number;
  tackle: number;
  slide: number;
  chest: number;
  header: number;
  throw: number;
  celebrate: number;
  down: number;
  /** Толчок; дальше растяжка. */
  dive: number;
  hold: number;
  ready: number;
}

export interface PlayerMaster {
  readonly cellW: number;
  readonly cellH: number;
  readonly anchorX: number;
  readonly anchorY: number;
  readonly columns: number;
  readonly frames: Frames;
  readonly tones: readonly number[];
  /** 0 — пусто, иначе 1 + зона × число тонов + тон. */
  readonly texels: Uint8Array;
  /** Развёртка майки: угол вокруг торса (128 — грудь) и высота от воротника × 16. */
  readonly u: Uint8Array;
  readonly v: Uint8Array;
  /** [(row * columns + col) * 2] → x, y центра номера или −1. */
  readonly numbers: Int8Array;
}

export async function loadPlayerMaster(signal: AbortSignal): Promise<PlayerMaster> {
  const [meta, blob] = await Promise.all([
    fetchOk(`${ASSETS}player_master.json`, signal).then((r) => r.json() as Promise<MasterMeta>),
    fetchOk(`${ASSETS}player_master.png`, signal).then((r) => r.blob()),
  ]);
  // Цвета — это данные: никаких преобразований при декодировании.
  const bitmap = await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const width = meta.columns * meta.cell.w;
  const height = meta.uvOffsetY;
  const { canvas, ctx } = createBuffer(width, height * 2);
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  const data = ctx.getImageData(0, 0, width, height * 2).data;
  releaseBuffer(canvas);

  const codes = new Map<number, number>();
  ZONES.forEach((zone, z) => {
    meta.palette[zone].forEach(([r, g, b], t) => codes.set((r << 16) | (g << 8) | b, 1 + z * meta.tones.length + t));
  });
  const texels = new Uint8Array(width * height);
  const u = new Uint8Array(width * height);
  const v = new Uint8Array(width * height);
  for (let i = 0; i < width * height; i++) {
    const at = i * 4;
    if (data[at + 3] === 0) continue;
    const code = codes.get((data[at] << 16) | (data[at + 1] << 8) | data[at + 2]);
    if (code === undefined) throw new Error('player_master.png не соответствует палитре JSON');
    texels[i] = code;
    const uv = at + width * height * 4;
    u[i] = data[uv];
    v[i] = data[uv + 1];
  }

  const a = meta.animations;
  return {
    cellW: meta.cell.w,
    cellH: meta.cell.h,
    anchorX: meta.anchor.x,
    anchorY: meta.anchor.y,
    columns: meta.columns,
    tones: meta.tones,
    frames: {
      idle: a.idle.from, run: a.run.from, runCount: a.run.count, kick: a.kick.from, pass: a.pass.from,
      tackle: a.tackle.from, slide: a.slide.from, chest: a.chest.from, header: a.header.from,
      throw: a.throw.from, celebrate: a.celebrate.from, down: a.down.from, dive: a.gk_dive.from,
      hold: a.hold.from, ready: a.ready.from,
    },
    texels,
    u,
    v,
    numbers: Int8Array.from(meta.numbers),
  };
}

async function fetchOk(url: string, signal: AbortSignal): Promise<Response> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  return response;
}

const TAN_22 = 0.41421356;

/** Строка спрайт-листа по направлению на экране. */
export function directionRow(screenX: number, screenY: number): number {
  const ax = Math.abs(screenX);
  const ay = Math.abs(screenY);
  if (ay < ax * TAN_22) return screenX > 0 ? 2 : 6;
  if (ax < ay * TAN_22) return screenY > 0 ? 0 : 4;
  if (screenY > 0) return screenX > 0 ? 1 : 7;
  return screenX > 0 ? 3 : 5;
}

export interface Look {
  kit: KitColors;
  skin: string;
  hair: string;
  keeper: boolean;
}

/** 0xAABBGGRR с осветлением (`k > 0`) или затемнением. */
function tone(hex: string, k: number): number {
  const n = parseInt(hex.slice(1), 16);
  let out = 255 << 24;
  for (let i = 0; i < 3; i++) {
    const c = (n >> (16 - i * 8)) & 255;
    const v = Math.round(k > 0 ? c + (255 - c) * k : c * (1 + k));
    out |= v << (i * 8);
  }
  return out >>> 0;
}

/** Полос вокруг торса: анфас и в профиль видны оба цвета, каждая около 2 px. */
const STRIPES = 10;
const HOOP_H = 2.4;

/** Берётся ли в этой точке майки второй цвет. */
function usesAlt(kit: KitColors, u: number, v: number): boolean {
  const angle = ((u - 128) / 127) * Math.PI;
  const down = v / 16;
  switch (kit.pattern) {
    case 'stripes':
      return (Math.floor((angle / (2 * Math.PI)) * STRIPES + 0.5) & 1) === 1;
    case 'hoops':
      return (Math.floor(down / HOOP_H) & 1) === 1;
    case 'halves':
      return angle > 0;
    case 'sash':
      // Лента с левого плеча к правому бедру, спереди и сзади.
      return Math.abs(Math.sin(angle) * 3.7 - (down - 5.5) * 0.75) < 1.25;
    default:
      return false;
  }
}

/** Перекраска мастер-листа с сохранением тонов. */
export function paintSheet(pool: BufferPool, master: PlayerMaster, look: Look): HTMLCanvasElement {
  const { kit, keeper, skin, hair } = look;
  const trim = kit.pattern !== 'plain' ? kit.shirtAlt : kit.socks === '#f6f6fa' ? '#c9a227' : '#f0f0f4';
  const colors: Record<Zone, string> = {
    skin, hair, shirt: kit.shirt, sleeve: kit.shirt, shorts: kit.shorts, socks: kit.socks, trim,
    boots: '#34364a',
    ink: '#18141a',
    // У вратаря рукава длинные.
    elbow: keeper ? kit.shirt : skin,
    forearm: keeper ? kit.shirt : skin,
    hand: keeper ? '#e8ece0' : skin,
  };
  const count = master.tones.length;
  const ramp = (hex: string): number[] => master.tones.map((k) => tone(hex, k));
  const flat = ZONES.flatMap((zone) => ramp(colors[zone]));
  const alt = ramp(kit.shirtAlt);
  const shirtZone = ZONES.indexOf('shirt');
  const sleeveZone = ZONES.indexOf('sleeve');

  const width = master.columns * master.cellW;
  const { canvas, ctx } = pool.create(width, master.cellH * 8);
  const image = ctx.createImageData(width, master.cellH * 8);
  const pixels = new Uint32Array(image.data.buffer);
  for (let i = 0; i < pixels.length; i++) {
    const code = master.texels[i] - 1;
    if (code < 0) continue;
    const zone = (code / count) | 0;
    const second =
      (zone === shirtZone && usesAlt(kit, master.u[i], master.v[i])) ||
      // У «половинок» рукава разные; в развёртке рукава записана сторона тела.
      (zone === sleeveZone && kit.pattern === 'halves' && master.u[i] > 128);
    pixels[i] = second ? alt[code % count] : flat[code];
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

/** Цифры 3×5, по 15 бит построчно сверху. */
const DIGITS = [0x7b6f, 0x2c97, 0x73e7, 0x73cf, 0x5bc9, 0x79cf, 0x79ef, 0x7249, 0x7bef, 0x7bcf];
export const NUMBER_W = 9;
export const NUMBER_H = 7;

/** Номер на спину. На узорной форме под цифрами однотонный прямоугольник, как на настоящей. */
export function buildNumber(pool: BufferPool, value: number, kit: KitColors): HTMLCanvasElement {
  const { canvas, ctx } = pool.create(NUMBER_W, NUMBER_H);
  const n = parseInt(kit.shirt.slice(1), 16);
  const bright = ((n >> 16) * 3 + ((n >> 8) & 255) * 6 + (n & 255)) / 10 > 140;
  const text = String(value);
  const width = text.length * 4 - 1;
  const from = (NUMBER_W - width) >> 1;
  if (kit.pattern !== 'plain') {
    ctx.fillStyle = kit.shirt;
    ctx.fillRect(Math.max(0, from - 1), 0, Math.min(NUMBER_W, width + 2), NUMBER_H);
  }
  ctx.fillStyle = bright ? '#101428' : '#ffffff';
  for (let c = 0; c < text.length; c++) {
    const bits = DIGITS[Number(text[c])];
    for (let i = 0; i < 15; i++) {
      if ((bits >> (14 - i)) & 1) ctx.fillRect(from + c * 4 + (i % 3), 1 + ((i / 3) | 0), 1, 1);
    }
  }
  return canvas;
}
