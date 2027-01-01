/**
 * Голоса трибун: много людей = много источников «связок» с формантами гласной, каждый со своей
 * высотой, вступлением и вибрато, в общей реверберации чаши.
 */
import {
  type Random, chain, envelope, filter, level, noise, reverb, tone, wander,
} from '../../../console/synth';

/** Частоты первых двух формант. */
export const VOWEL_A = [730, 1150] as const;
export const VOWEL_O = [480, 850] as const;
export const VOWEL_U = [320, 720] as const;
export type Vowel = readonly [number, number];

export interface Choir {
  voices: number;
  vowel: Vowel;
  /** Начало и конец, с. */
  from: number;
  until: number;
  attack: number;
  release: number;
  /** Множитель высоты к концу: <1 — разочарованное «ооох», >1 — взлёт. */
  glide: number;
}

export function choir(ctx: OfflineAudioContext, out: AudioNode, random: Random, c: Choir): void {
  // Общие форманты на группы голосов: дешевле и слитнее, как у толпы.
  const groups: AudioNode[] = [];
  for (let g = 0; g < 6; g++) {
    const input = ctx.createGain();
    const shift = 0.85 + 0.3 * random();
    const pan = ctx.createStereoPanner();
    pan.pan.value = (g / 5) * 1.6 - 0.8;
    pan.connect(out);
    chain(input, filter(ctx, 'bandpass', c.vowel[0] * shift, 4), pan);
    chain(input, filter(ctx, 'bandpass', c.vowel[1] * shift, 6), level(ctx, 0.6), pan);
    groups.push(input);
  }
  for (let i = 0; i < c.voices; i++) {
    const at = c.from + random() * c.attack * 0.6;
    const end = c.until - random() * c.release * 0.4;
    // Мужские голоса чаще женских и детских.
    const pitch = random() < 0.7 ? 100 + 90 * random() : 200 + 140 * random();
    const osc = tone(ctx, 'sawtooth', pitch, at, end);
    osc.frequency.setValueAtTime(pitch * (0.94 + 0.08 * random()), at);
    osc.frequency.linearRampToValueAtTime(pitch * (1 + 0.04 * random()), at + c.attack);
    osc.frequency.linearRampToValueAtTime(pitch * c.glide * (0.95 + 0.1 * random()), end);
    const vibrato = tone(ctx, 'sine', 4 + 3 * random(), at, end);
    chain(vibrato, level(ctx, pitch * 0.02)).connect(osc.frequency);
    const shape = envelope(ctx, [
      [at, 0], [at + c.attack * (0.5 + random()), 1], [Math.max(at + c.attack * 1.5, end - c.release), 0.8], [end, 0],
    ]);
    chain(osc, shape, level(ctx, 0.5 + 0.5 * random()), groups[i % groups.length]);
  }
}

/** Придыхание толпы: шум с той же гласной, чтобы хор не звучал «синтезатором». */
export function breath(
  ctx: OfflineAudioContext, out: AudioNode, random: Random, vowel: Vowel,
  points: readonly (readonly [number, number])[],
): void {
  const end = points[points.length - 1][0];
  const source = noise(ctx, 'pink', end, random);
  const shape = envelope(ctx, points);
  chain(source, filter(ctx, 'bandpass', vowel[0], 1.4), shape, out);
  chain(source, filter(ctx, 'bandpass', vowel[1], 2), level(ctx, 0.7), shape);
}

/** Аплодисменты: сотни отдельных хлопков. */
export function applause(
  ctx: OfflineAudioContext, out: AudioNode, random: Random, from: number, until: number, claps: number,
): void {
  const rate = ctx.sampleRate;
  const buffer = ctx.createBuffer(2, Math.ceil((until - from) * rate), rate);
  for (let n = 0; n < claps; n++) {
    const at = Math.floor(random() * random() * (buffer.length - 600));
    const pan = random();
    const amp = 0.2 + 0.8 * random();
    const length = 120 + Math.floor(random() * 420);
    for (let i = 0; i < length; i++) {
      const v = (random() * 2 - 1) * amp * Math.exp((-6 * i) / length);
      buffer.getChannelData(0)[at + i] += v * (1 - pan);
      buffer.getChannelData(1)[at + i] += v * pan;
    }
  }
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.start(from);
  chain(source, filter(ctx, 'bandpass', 2200, 0.8), out);
}

/** Выход в реверберацию стадиона: `dry` — прямой звук, `wet` — отражения. */
export function stadium(ctx: OfflineAudioContext, random: Random, dry: number, wet: number, tail: number, cut = 12000): AudioNode {
  const input = filter(ctx, 'lowpass', cut);
  chain(input, level(ctx, dry), ctx.destination);
  chain(input, reverb(ctx, tail, random), level(ctx, wet), ctx.destination);
  return input;
}

/** Постоянный гул: низкий рокот, «разговоры», редкие выкрики и далёкое пение. */
export function murmur(ctx: OfflineAudioContext, seconds: number, random: Random): void {
  const out = stadium(ctx, random, 0.75, 0.8, 1.8, 2600);
  chain(noise(ctx, 'brown', seconds, random), filter(ctx, 'lowpass', 260), level(ctx, 0.5), out);
  chain(noise(ctx, 'pink', seconds, random), filter(ctx, 'bandpass', 500, 0.9), wander(ctx, seconds, 0.7, 0.18, 0.32, random), out);
  // Болтовня: узкие полосы с частой слоговой модуляцией.
  for (let i = 0; i < 44; i++) {
    const pan = ctx.createStereoPanner();
    pan.pan.value = random() * 2 - 1;
    pan.connect(out);
    chain(
      noise(ctx, 'pink', seconds, random),
      filter(ctx, 'bandpass', 280 + 1500 * random() * random(), 7 + 6 * random()),
      wander(ctx, seconds, 3 + 3 * random(), 0, 0.75, random),
      wander(ctx, seconds, 0.5, 0.1, 1, random),
      pan,
    );
  }
  // Выкрики и пение секторов.
  for (let i = 0; i < 12; i++) {
    const from = random() * (seconds - 1.6);
    const quiet = level(ctx, 0.12 + 0.1 * random());
    quiet.connect(out);
    choir(ctx, quiet, random, {
      voices: 7, vowel: [VOWEL_A, VOWEL_O, VOWEL_U][i % 3], from, until: from + 0.7 + random() * 0.9,
      attack: 0.2, release: 0.4, glide: 0.9 + 0.2 * random(),
    });
  }
}
