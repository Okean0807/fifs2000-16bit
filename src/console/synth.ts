/**
 * Кирпичики процедурного синтеза для звуковых банков: шум, фильтры, огибающие, реверберация.
 * Только для `OfflineAudioContext` при загрузке картриджа, не в игровом цикле.
 */

export type Random = () => number;

/** Детерминированный генератор: один банк звучит одинаково при каждом запуске. */
export function seeded(seed: number): Random {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

export type NoiseColor = 'white' | 'pink' | 'brown';

export function noiseBuffer(ctx: BaseAudioContext, color: NoiseColor, seconds: number, random: Random): AudioBuffer {
  const length = Math.max(1, Math.ceil(seconds * ctx.sampleRate));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let last = 0;
  for (let i = 0; i < length; i++) {
    const white = random() * 2 - 1;
    if (color === 'white') data[i] = white;
    else if (color === 'pink') {
      // Фильтр Пола Келлета: −3 дБ на октаву.
      b0 = 0.99765 * b0 + white * 0.099046;
      b1 = 0.963 * b1 + white * 0.2965164;
      b2 = 0.57 * b2 + white * 1.0526913;
      data[i] = (b0 + b1 + b2 + white * 0.1848) * 0.2;
    } else {
      last = (last + 0.02 * white) / 1.02;
      data[i] = last * 3.5;
    }
  }
  return buffer;
}

export function noise(
  ctx: BaseAudioContext, color: NoiseColor, seconds: number, random: Random, at = 0,
): AudioBufferSourceNode {
  const source = ctx.createBufferSource();
  source.buffer = noiseBuffer(ctx, color, seconds, random);
  source.start(at);
  return source;
}

export function tone(
  ctx: BaseAudioContext, type: OscillatorType, frequency: number, at: number, until: number,
): OscillatorNode {
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.value = frequency;
  osc.start(at);
  osc.stop(until);
  return osc;
}

export function filter(ctx: BaseAudioContext, type: BiquadFilterType, frequency: number, q = 0.7): BiquadFilterNode {
  const node = ctx.createBiquadFilter();
  node.type = type;
  node.frequency.value = frequency;
  node.Q.value = q;
  return node;
}

export function level(ctx: BaseAudioContext, value: number): GainNode {
  const node = ctx.createGain();
  node.gain.value = value;
  return node;
}

/** Огибающая по точкам [время, уровень] с линейными отрезками. */
export function envelope(ctx: BaseAudioContext, points: readonly (readonly [number, number])[]): GainNode {
  const node = ctx.createGain();
  node.gain.setValueAtTime(points[0][1], points[0][0]);
  for (let i = 1; i < points.length; i++) node.gain.linearRampToValueAtTime(points[i][1], points[i][0]);
  return node;
}

/** Удар: мгновенная атака и экспоненциальное затухание с постоянной времени `decay`. */
export function strikeEnvelope(ctx: BaseAudioContext, at: number, peak: number, decay: number): GainNode {
  const node = ctx.createGain();
  node.gain.setValueAtTime(0, 0);
  node.gain.setValueAtTime(0, at);
  node.gain.linearRampToValueAtTime(peak, at + 0.002);
  node.gain.setTargetAtTime(0, at + 0.002, decay);
  return node;
}

/** Случайное «дыхание» громкости: точки `rate` раз в секунду в диапазоне [low, high]. */
export function wander(
  ctx: BaseAudioContext, seconds: number, rate: number, low: number, high: number, random: Random,
): GainNode {
  const node = ctx.createGain();
  node.gain.setValueAtTime(low + (high - low) * random(), 0);
  for (let t = 1 / rate; t < seconds; t += (0.6 + 0.8 * random()) / rate) {
    node.gain.linearRampToValueAtTime(low + (high - low) * random(), t);
  }
  return node;
}

/** Соединяет узлы по порядку и возвращает первый. */
export function chain(...nodes: AudioNode[]): AudioNode {
  for (let i = 0; i < nodes.length - 1; i++) nodes[i].connect(nodes[i + 1]);
  return nodes[0];
}

/** Реверберация большой чаши: затухающий стерео-шум с редкими ранними отражениями. */
export function reverb(ctx: BaseAudioContext, seconds: number, random: Random): ConvolverNode {
  const length = Math.ceil(seconds * ctx.sampleRate);
  const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let channel = 0; channel < 2; channel++) {
    const data = impulse.getChannelData(channel);
    let smooth = 0;
    for (let i = 0; i < length; i++) {
      const t = i / length;
      // Хвост темнеет: воздух и трибуны съедают верха.
      smooth += ((random() * 2 - 1) - smooth) * (0.6 - 0.45 * t);
      data[i] = smooth * Math.pow(1 - t, 3);
    }
    for (let k = 0; k < 6; k++) {
      const at = Math.floor((0.02 + random() * 0.16) * ctx.sampleRate);
      if (at < length) data[at] += (random() - 0.5) * 1.6;
    }
  }
  const node = ctx.createConvolver();
  node.buffer = impulse;
  return node;
}
