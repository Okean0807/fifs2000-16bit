/** Звуковой банк FIFA 2000. Номер звука — его место в списке `FIFA_SOUNDS`. */
import type { SoundSpec } from '../../../console/audio';
import {
  type Random, chain, envelope, filter, level, noise, seeded, strikeEnvelope, tone, wander,
} from '../../../console/synth';
import { VOWEL_A, VOWEL_O, VOWEL_U, applause, breath, choir, murmur, stadium } from './crowd';

// ───────────────────────── Мяч ─────────────────────────

/** Тупой удар «тела» мяча: синус с быстро падающей высотой. */
function thump(ctx: OfflineAudioContext, from: number, to: number, peak: number, decay: number): void {
  const osc = tone(ctx, 'sine', from, 0, decay * 8);
  osc.frequency.setValueAtTime(from, 0);
  osc.frequency.exponentialRampToValueAtTime(to, decay * 2.5);
  chain(osc, strikeEnvelope(ctx, 0, peak, decay), ctx.destination);
}

/** Шлепок кожи: короткий шум в узкой полосе. */
function slap(ctx: OfflineAudioContext, random: Random, frequency: number, q: number, peak: number, decay: number): void {
  chain(noise(ctx, 'white', decay * 8, random), filter(ctx, 'bandpass', frequency, q), strikeEnvelope(ctx, 0, peak, decay), ctx.destination);
}

function kick(
  id: string, seed: number, peak: number,
  body: [number, number, number, number], skin: [number, number, number, number],
): SoundSpec {
  return {
    id,
    seconds: 0.35,
    channels: 1,
    peak,
    render(ctx) {
      const random = seeded(seed);
      const detune = 0.92 + 0.16 * random();
      thump(ctx, body[0] * detune, body[1] * detune, body[2], body[3]);
      slap(ctx, random, skin[0] * detune, skin[1], skin[2], skin[3]);
      // Низкий «выдох» воздуха внутри мяча.
      chain(noise(ctx, 'brown', 0.2, random), filter(ctx, 'lowpass', 420), strikeEnvelope(ctx, 0, body[2] * 0.6, body[3] * 1.4), ctx.destination);
    },
  };
}

const pass = (id: string, seed: number): SoundSpec => kick(id, seed, 0.5, [190, 95, 1, 0.022], [900, 1.2, 0.8, 0.008]);
const shot = (id: string, seed: number): SoundSpec => kick(id, seed, 0.95, [165, 52, 1.6, 0.045], [2100, 1.1, 2.2, 0.011]);
const lob = (id: string, seed: number): SoundSpec => kick(id, seed, 0.7, [175, 72, 1.3, 0.034], [1400, 1, 1.3, 0.01]);
const bounce = (id: string, seed: number): SoundSpec => kick(id, seed, 0.32, [130, 70, 1, 0.03], [600, 0.8, 0.5, 0.012]);

/** Каркас ворот: негармонические моды трубы, глухая атака и долгий звон. */
const post: SoundSpec = {
  id: 'post',
  seconds: 1.4,
  channels: 2,
  peak: 0.8,
  render(ctx) {
    const random = seeded(71);
    const out = stadium(ctx, random, 0.9, 0.25, 1);
    const modes = [[318, 1, 0.22], [452, 0.7, 0.3], [1187, 0.55, 0.2], [1743, 0.35, 0.14], [2636, 0.25, 0.08], [3910, 0.12, 0.05]];
    for (const [frequency, amp, decay] of modes) {
      // Две близкие частоты дают биения, как у настоящей трубы.
      chain(tone(ctx, 'sine', frequency, 0, 1.4), strikeEnvelope(ctx, 0, amp, decay), out);
      chain(tone(ctx, 'sine', frequency * 1.006, 0, 1.4), strikeEnvelope(ctx, 0, amp * 0.6, decay * 0.8), out);
    }
    chain(noise(ctx, 'white', 0.05, random), filter(ctx, 'bandpass', 900, 0.8), strikeEnvelope(ctx, 0, 1.4, 0.007), out);
    thump(ctx, 150, 90, 0.9, 0.035);
  },
};

const net: SoundSpec = {
  id: 'net',
  seconds: 0.7,
  channels: 1,
  peak: 0.6,
  render(ctx) {
    const random = seeded(72);
    const shape = envelope(ctx, [[0, 0], [0.04, 1], [0.18, 0.5], [0.34, 0.25], [0.68, 0]]);
    shape.connect(ctx.destination);
    // Шнуры шуршат частыми неровными всплесками.
    chain(noise(ctx, 'white', 0.7, random), filter(ctx, 'highpass', 1800), filter(ctx, 'lowpass', 7000), wander(ctx, 0.7, 45, 0.15, 1, random), shape);
    chain(noise(ctx, 'pink', 0.7, random), filter(ctx, 'bandpass', 600, 1), level(ctx, 0.7), shape);
  },
};

const slideDry: SoundSpec = {
  id: 'slide_dry',
  seconds: 0.6,
  channels: 1,
  peak: 0.55,
  render(ctx) {
    const random = seeded(73);
    const band = filter(ctx, 'bandpass', 3200, 0.9);
    band.frequency.setValueAtTime(3600, 0);
    band.frequency.exponentialRampToValueAtTime(900, 0.55);
    const shape = envelope(ctx, [[0, 0], [0.025, 1], [0.2, 0.7], [0.58, 0]]);
    // Срез травы — зерно из быстрых перепадов громкости.
    chain(noise(ctx, 'white', 0.6, random), band, wander(ctx, 0.6, 90, 0.2, 1, random), shape, ctx.destination);
    chain(noise(ctx, 'brown', 0.6, random), filter(ctx, 'lowpass', 300), level(ctx, 0.8), shape);
    thump(ctx, 110, 60, 0.5, 0.03);
  },
};

const slideWet: SoundSpec = {
  id: 'slide_wet',
  seconds: 0.75,
  channels: 1,
  peak: 0.65,
  render(ctx) {
    const random = seeded(74);
    const low = filter(ctx, 'lowpass', 5200);
    low.frequency.setValueAtTime(6000, 0);
    low.frequency.exponentialRampToValueAtTime(700, 0.7);
    chain(noise(ctx, 'white', 0.75, random), filter(ctx, 'highpass', 350), low, envelope(ctx, [[0, 0], [0.02, 1], [0.15, 0.5], [0.72, 0]]), ctx.destination);
    // Брызги: короткие восходящие «капли».
    for (let i = 0; i < 26; i++) {
      const at = 0.03 + random() * random() * 0.5;
      const f = 500 + 1600 * random();
      const drop = tone(ctx, 'sine', f, at, at + 0.06);
      drop.frequency.setValueAtTime(f, at);
      drop.frequency.exponentialRampToValueAtTime(f * 1.7, at + 0.04);
      chain(drop, strikeEnvelope(ctx, at, 0.12 + 0.15 * random(), 0.012), ctx.destination);
    }
    thump(ctx, 120, 60, 0.6, 0.035);
  },
};

const save: SoundSpec = {
  id: 'save',
  seconds: 0.35,
  channels: 1,
  peak: 0.8,
  render(ctx) {
    const random = seeded(75);
    slap(ctx, random, 1100, 0.9, 2.4, 0.016);
    slap(ctx, random, 3800, 1.5, 0.8, 0.007);
    thump(ctx, 140, 80, 1.1, 0.03);
  },
};

// ───────────────────────── Судья ─────────────────────────

/**
 * Свисток с горошиной: два близких тона резонатора, которые шарик прерывает десятки раз
 * в секунду, и шум выдуваемого воздуха.
 */
function whistle(id: string, seconds: number, blasts: readonly (readonly [number, number])[]): SoundSpec {
  return {
    id,
    seconds,
    channels: 2,
    peak: 0.6,
    render(ctx) {
      const random = seeded(76);
      const out = stadium(ctx, random, 0.9, 0.22, 1.2);
      for (const [from, length] of blasts) {
        const end = from + length;
        const shape = envelope(ctx, [[from, 0], [from + 0.012, 1], [end - 0.04, 0.95], [end, 0]]);
        shape.connect(out);
        const trill = ctx.createGain();
        trill.gain.value = 0.68;
        trill.connect(shape);
        // Скорость горошины плавает вместе с нажимом.
        const pea = tone(ctx, 'triangle', 34, from, end);
        pea.frequency.setValueAtTime(24, from);
        pea.frequency.linearRampToValueAtTime(38, from + 0.08);
        pea.frequency.linearRampToValueAtTime(31, end);
        chain(pea, level(ctx, 0.34)).connect(trill.gain);
        for (const [f, amp] of [[2850, 1], [3180, 0.55], [5700, 0.12]]) {
          const osc = tone(ctx, 'sine', f, from, end);
          osc.frequency.setValueAtTime(f * 0.955, from);
          osc.frequency.linearRampToValueAtTime(f, from + 0.035);
          chain(pea, level(ctx, f * 0.018)).connect(osc.frequency);
          chain(osc, level(ctx, amp), trill);
        }
        chain(noise(ctx, 'white', end, random, from), filter(ctx, 'bandpass', 3000, 5), level(ctx, 0.9), trill);
      }
    },
  };
}

// ───────────────────────── Трибуны ─────────────────────────

const crowdLoop: SoundSpec = {
  id: 'crowd_loop',
  seconds: 11,
  channels: 2,
  peak: 0.42,
  loop: true,
  render(ctx) {
    murmur(ctx, ctx.length / ctx.sampleRate, seeded(81));
  },
};

const crowdOoh: SoundSpec = {
  id: 'crowd_ooh',
  seconds: 2.4,
  channels: 2,
  peak: 0.75,
  render(ctx) {
    const random = seeded(82);
    const out = stadium(ctx, random, 0.7, 0.8, 1.6, 3000);
    choir(ctx, out, random, { voices: 60, vowel: VOWEL_O, from: 0, until: 1.9, attack: 0.22, release: 0.9, glide: 0.72 });
    breath(ctx, out, random, VOWEL_O, [[0, 0], [0.3, 0.7], [1, 0.4], [2.1, 0]]);
  },
};

const crowdGoal: SoundSpec = {
  id: 'crowd_goal',
  seconds: 7,
  channels: 2,
  peak: 0.95,
  render(ctx) {
    const random = seeded(83);
    const out = stadium(ctx, random, 0.7, 0.85, 2.2, 4500);
    choir(ctx, out, random, { voices: 90, vowel: VOWEL_A, from: 0, until: 4.6, attack: 0.25, release: 2, glide: 1.08 });
    // Вторая волна.
    choir(ctx, out, random, { voices: 40, vowel: VOWEL_O, from: 1.2, until: 6.2, attack: 0.8, release: 2.6, glide: 0.95 });
    breath(ctx, out, random, VOWEL_A, [[0, 0], [0.18, 2.6], [1.5, 2], [3.5, 1.1], [6.8, 0]]);
    chain(noise(ctx, 'pink', 7, random), filter(ctx, 'lowpass', 1800), envelope(ctx, [[0, 0], [0.25, 0.5], [3, 0.3], [6.8, 0]]), out);
    applause(ctx, out, random, 0.3, 6.5, 1400);
  },
};

const crowdBoo: SoundSpec = {
  id: 'crowd_boo',
  seconds: 3,
  channels: 2,
  peak: 0.65,
  render(ctx) {
    const random = seeded(84);
    const out = stadium(ctx, random, 0.7, 0.8, 1.7, 4000);
    choir(ctx, out, random, { voices: 50, vowel: VOWEL_U, from: 0, until: 2.6, attack: 0.5, release: 1, glide: 0.88 });
    breath(ctx, out, random, VOWEL_U, [[0, 0], [0.5, 0.6], [2.8, 0]]);
    // Свист с трибун.
    for (let i = 0; i < 9; i++) {
      const from = random() * 1.2;
      const end = from + 0.5 + random();
      const f = 1900 + 1200 * random();
      const osc = tone(ctx, 'sine', f, from, end);
      osc.frequency.setValueAtTime(f, from);
      osc.frequency.linearRampToValueAtTime(f * (0.85 + 0.3 * random()), end);
      chain(osc, envelope(ctx, [[from, 0], [from + 0.08, 0.08], [end, 0]]), out);
    }
  },
};

const rain: SoundSpec = {
  id: 'rain_loop',
  seconds: 4,
  channels: 2,
  peak: 0.16,
  loop: true,
  render(ctx) {
    const random = seeded(85);
    const seconds = ctx.length / ctx.sampleRate;
    for (const side of [-0.8, 0.8]) {
      const pan = ctx.createStereoPanner();
      pan.pan.value = side;
      pan.connect(ctx.destination);
      chain(noise(ctx, 'white', seconds, random), filter(ctx, 'highpass', 1500), filter(ctx, 'lowpass', 8500), wander(ctx, seconds, 11, 0.6, 1, random), pan);
      chain(noise(ctx, 'pink', seconds, random), filter(ctx, 'bandpass', 500, 0.6), level(ctx, 0.5), pan);
    }
  },
};

export const FIFA_SOUNDS: readonly SoundSpec[] = [
  crowdLoop, rain,
  pass('pass_a', 21), pass('pass_b', 22), pass('pass_c', 23),
  shot('shot_a', 31), shot('shot_b', 32), shot('shot_c', 33),
  lob('lob_a', 41), lob('lob_b', 42),
  bounce('bounce_a', 51), bounce('bounce_b', 52),
  post, net, slideDry, slideWet, save,
  whistle('whistle_short', 0.9, [[0, 0.32]]),
  whistle('whistle_half', 1.6, [[0, 0.34], [0.48, 0.55]]),
  whistle('whistle_full', 2.9, [[0, 0.4], [0.55, 0.4], [1.1, 1.15]]),
  crowdOoh, crowdGoal, crowdBoo,
];

const index = (id: string): number => {
  const at = FIFA_SOUNDS.findIndex((s) => s.id === id);
  if (at < 0) throw new Error(`Нет звука ${id}`);
  return at;
};

/** Номера звуков и число вариантов подряд. */
export const SOUND = {
  crowdLoop: index('crowd_loop'),
  rainLoop: index('rain_loop'),
  pass: index('pass_a'), passCount: 3,
  shot: index('shot_a'), shotCount: 3,
  lob: index('lob_a'), lobCount: 2,
  bounce: index('bounce_a'), bounceCount: 2,
  post: index('post'),
  net: index('net'),
  slideDry: index('slide_dry'),
  slideWet: index('slide_wet'),
  save: index('save'),
  whistle: index('whistle_short'),
  whistleHalf: index('whistle_half'),
  whistleFull: index('whistle_full'),
  ooh: index('crowd_ooh'),
  goal: index('crowd_goal'),
  boo: index('crowd_boo'),
} as const;
