import {
  type ConsoleAudio, type SoundBank, type SoundSpec, VOLUME_AMBIENCE, VOLUME_MASTER, VOLUME_SFX, VOLUME_STEPS,
  type VolumeChannel,
} from './audio';
import type { CartridgeStorage } from './storage';
import { UI_SOUNDS } from './uiSounds';

/**
 * Три шины: фон арены (цикл + слой погоды), пул эффектов и очередь событий публики.
 * Граф: фон и события → `crowd` → `master`; эффекты и интерфейс → `sfx` → `master`.
 *
 * `AudioContext` создаётся только после жеста пользователя. В игровом цикле единственный новый
 * объект — одноразовый `AudioBufferSourceNode` на каждое срабатывание звука: так устроен Web Audio.
 */

const SAMPLE_RATE = 44100;
const POOL = 16;
const QUEUE = 4;
/** Событие, прождавшее в очереди дольше, уже не к месту, с. */
const QUEUE_LIFE = 1.5;
/** Один и тот же эффект не чаще, с. */
const REPEAT_GAP = 0.06;
const LOOP_FADE = 0.75;
const STORAGE_KEY = 'audio';
const DUCK = 0.35;

interface Voice {
  readonly gain: GainNode;
  readonly panner: StereoPannerNode;
  source: AudioBufferSourceNode | null;
  until: number;
}

/** Зацикленный слой: источник → фильтр → уровень. */
interface Layer {
  sound: number;
  source: AudioBufferSourceNode | null;
  readonly filter: BiquadFilterNode;
  readonly gain: GainNode;
}

interface Graph {
  readonly ctx: AudioContext;
  readonly master: GainNode;
  readonly crowd: GainNode;
  readonly sfx: GainNode;
  readonly voices: Voice[];
  readonly event: Voice;
  readonly ambience: Layer;
  readonly bed: Layer;
}

export class AudioMixer implements ConsoleAudio {
  private graph: Graph | null = null;
  private bank: SoundBank | null = null;
  private uiBank: SoundBank | null = null;
  private readonly volumes = [8, 8, 8];
  muted = false;

  // Желаемое состояние фона: применяется и после позднего появления контекста.
  private wantAmbience = -1;
  private wantBed = -1;
  private heat = 0.3;
  private paused = false;

  private eventPriority = 0;
  private readonly queueSound = new Int16Array(QUEUE).fill(-1);
  private readonly queuePriority = new Uint8Array(QUEUE);
  private readonly queueGain = new Float32Array(QUEUE);
  private readonly queueUntil = new Float64Array(QUEUE);
  private readonly lastPlayed = new Float64Array(128);
  /** Сколько одноразовых источников создано за жизнь страницы — для проверки утечек. */
  private started = 0;

  constructor(private readonly storage: CartridgeStorage) {
    this.restore();
    void this.loadBank(UI_SOUNDS, null, new AbortController().signal).then((bank) => {
      this.uiBank = bank;
    });
  }

  /** Подписки на жесты и видимость вкладки. Вызывает оболочка один раз. */
  attach(target: Window): void {
    const unlock = (): void => this.unlock();
    for (const type of ['pointerdown', 'pointerup', 'touchend', 'keydown']) {
      target.addEventListener(type, unlock, { capture: true, passive: true });
    }
    target.document.addEventListener('visibilitychange', () => {
      const ctx = this.graph?.ctx;
      if (!ctx) return;
      if (target.document.hidden) void ctx.suspend().catch(ignore);
      else this.unlock();
    });
  }

  /** Создать или разбудить контекст. Без жеста не делает ничего — и не шумит в консоли. */
  unlock(): void {
    const ctx = this.graph?.ctx;
    if (ctx?.state === 'running') return;
    const activation = (navigator as { userActivation?: { hasBeenActive: boolean } }).userActivation;
    if (activation && !activation.hasBeenActive) return;
    if (ctx) {
      void ctx.resume().catch(ignore);
      return;
    }
    try {
      this.graph = build(new AudioContext());
    } catch {
      return;
    }
    this.applyVolumes();
    this.startLayer(this.graph.ambience, this.wantAmbience);
    this.startLayer(this.graph.bed, this.wantBed);
    this.applyHeat();
    void this.graph.ctx.resume().catch(ignore);
  }

  /** Раз в шаг оболочки: продвигает очередь событий. */
  update(): void {
    const g = this.graph;
    if (!g || g.ctx.currentTime < g.event.until) return;
    this.eventPriority = 0;
    const now = g.ctx.currentTime;
    let best = -1;
    for (let i = 0; i < QUEUE; i++) {
      if (this.queueSound[i] < 0) continue;
      if (this.queueUntil[i] < now) this.queueSound[i] = -1;
      else if (best < 0 || this.queuePriority[i] > this.queuePriority[best]) best = i;
    }
    if (best < 0) return;
    const sound = this.queueSound[best];
    this.queueSound[best] = -1;
    this.startEvent(g, sound, this.queuePriority[best], this.queueGain[best]);
  }

  async loadBank(specs: readonly SoundSpec[], manifestUrl: string | null, signal: AbortSignal): Promise<SoundBank> {
    const manifest = manifestUrl === null ? {} : await fetchManifest(manifestUrl, signal);
    const base = manifestUrl?.slice(0, manifestUrl.lastIndexOf('/') + 1) ?? '';
    let external = 0;
    const buffers = await Promise.all(specs.map(async (spec) => {
      const file = manifest[spec.id];
      if (typeof file === 'string') {
        const sample = await decodeFile(base + file, signal);
        if (sample) {
          external++;
          return sample;
        }
      }
      return render(spec);
    }));
    return { buffers, external };
  }

  use(bank: SoundBank): void {
    this.unload();
    this.bank = bank;
    this.lastPlayed.fill(0);
  }

  unload(): void {
    this.wantAmbience = this.wantBed = -1;
    this.paused = false;
    this.heat = 0.3;
    this.queueSound.fill(-1);
    const g = this.graph;
    if (g) {
      this.stopLayer(g.ambience);
      this.stopLayer(g.bed);
      for (const voice of g.voices) stopVoice(voice);
      stopVoice(g.event);
      this.applyVolumes();
    }
    this.eventPriority = 0;
    this.bank = null;
  }

  ambience(sound: number): void {
    this.wantAmbience = sound;
    if (this.graph && this.graph.ambience.sound !== sound) {
      this.startLayer(this.graph.ambience, sound);
      this.applyHeat();
    }
  }

  bed(sound: number): void {
    this.wantBed = sound;
    if (this.graph && this.graph.bed.sound !== sound) this.startLayer(this.graph.bed, sound);
  }

  intensity(value: number): void {
    const next = value < 0 ? 0 : value > 1 ? 1 : value;
    // Мелкие колебания не планируем: каждое изменение — событие автоматизации.
    if (Math.abs(next - this.heat) < 0.03) return;
    this.heat = next;
    this.applyHeat();
  }

  play(sound: number, pan: number, gain: number): void {
    const g = this.graph;
    const buffer = this.bank?.buffers[sound];
    if (!g || !buffer || g.ctx.state !== 'running') return;
    const now = g.ctx.currentTime;
    if (now - this.lastPlayed[sound] < REPEAT_GAP) return;
    this.lastPlayed[sound] = now;
    this.start(pick(g.voices, now), buffer, pan, gain, 0.94 + Math.random() * 0.12);
  }

  ui(sound: number): void {
    const g = this.graph;
    const buffer = this.uiBank?.buffers[sound];
    if (!g || !buffer || g.ctx.state !== 'running') return;
    this.start(pick(g.voices, g.ctx.currentTime), buffer, 0, 1, 1);
  }

  say(sound: number, priority: number, gain: number): void {
    const g = this.graph;
    if (!g || !this.bank?.buffers[sound] || g.ctx.state !== 'running' || this.paused) return;
    if (g.ctx.currentTime >= g.event.until || priority > this.eventPriority) {
      this.startEvent(g, sound, priority, gain);
      return;
    }
    let slot = -1;
    for (let i = 0; i < QUEUE; i++) {
      if (this.queueSound[i] === sound) return;
      if (this.queueSound[i] < 0) slot = i;
    }
    if (slot < 0) return;
    this.queueSound[slot] = sound;
    this.queuePriority[slot] = priority;
    this.queueGain[slot] = gain;
    this.queueUntil[slot] = g.ctx.currentTime + QUEUE_LIFE;
  }

  duck(paused: boolean): void {
    if (paused === this.paused) return;
    this.paused = paused;
    if (paused) this.queueSound.fill(-1);
    this.applyVolumes();
  }

  volume(channel: VolumeChannel): number {
    return this.volumes[channel];
  }

  changeVolume(channel: VolumeChannel, step: number): void {
    const next = Math.min(VOLUME_STEPS, Math.max(0, this.volumes[channel] + step));
    if (next === this.volumes[channel]) return;
    this.volumes[channel] = next;
    this.applyVolumes();
    this.save();
  }

  toggleMute(): void {
    this.muted = !this.muted;
    this.applyVolumes();
    this.save();
  }

  /** Диагностика для автотестов. */
  stats(): { state: string; voices: number; layers: number; started: number; bank: boolean } {
    const g = this.graph;
    const now = g?.ctx.currentTime ?? 0;
    return {
      state: g?.ctx.state ?? 'none',
      voices: g ? [...g.voices, g.event].filter((v) => v.source !== null && v.until > now).length : 0,
      layers: g ? Number(g.ambience.source !== null) + Number(g.bed.source !== null) : 0,
      started: this.started,
      bank: this.bank !== null,
    };
  }

  private start(voice: Voice, buffer: AudioBuffer, pan: number, gain: number, rate: number): void {
    stopVoice(voice);
    const ctx = this.graph!.ctx;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    source.connect(voice.gain);
    voice.gain.gain.value = gain;
    voice.panner.pan.value = pan < -1 ? -1 : pan > 1 ? 1 : pan;
    source.start();
    voice.source = source;
    voice.until = ctx.currentTime + buffer.duration / rate;
    this.started++;
  }

  private startEvent(g: Graph, sound: number, priority: number, gain: number): void {
    const buffer = this.bank?.buffers[sound];
    if (!buffer) return;
    this.eventPriority = priority;
    this.start(g.event, buffer, 0, gain, 0.96 + Math.random() * 0.08);
  }

  private startLayer(layer: Layer, sound: number): void {
    this.stopLayer(layer);
    const g = this.graph;
    const buffer = this.bank?.buffers[sound];
    if (!g || !buffer) return;
    const source = g.ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.connect(layer.filter);
    source.start();
    layer.source = source;
    layer.sound = sound;
    this.started++;
  }

  private stopLayer(layer: Layer): void {
    layer.source?.stop();
    layer.source?.disconnect();
    layer.source = null;
    layer.sound = -1;
  }

  private applyHeat(): void {
    const g = this.graph;
    if (!g) return;
    const now = g.ctx.currentTime;
    g.ambience.gain.gain.setTargetAtTime(0.35 + 0.65 * this.heat, now, 0.5);
    g.ambience.filter.frequency.setTargetAtTime(900 + 6000 * this.heat * this.heat, now, 0.5);
  }

  private applyVolumes(): void {
    const g = this.graph;
    if (!g) return;
    // Квадрат даёт ровную на слух шкалу.
    const curve = (channel: VolumeChannel): number => (this.volumes[channel] / VOLUME_STEPS) ** 2;
    const now = g.ctx.currentTime;
    g.master.gain.setTargetAtTime(this.muted ? 0 : curve(VOLUME_MASTER), now, 0.03);
    g.crowd.gain.setTargetAtTime(curve(VOLUME_AMBIENCE) * (this.paused ? DUCK : 1), now, 0.1);
    g.sfx.gain.setTargetAtTime(curve(VOLUME_SFX), now, 0.03);
  }

  private restore(): void {
    const raw = this.storage.load(STORAGE_KEY) as { volumes?: unknown; muted?: unknown } | null;
    if (typeof raw !== 'object' || raw === null) return;
    if (Array.isArray(raw.volumes)) {
      for (let i = 0; i < this.volumes.length; i++) {
        const v: unknown = raw.volumes[i];
        if (Number.isInteger(v) && (v as number) >= 0 && (v as number) <= VOLUME_STEPS) this.volumes[i] = v as number;
      }
    }
    this.muted = raw.muted === true;
  }

  private save(): void {
    this.storage.save(STORAGE_KEY, { volumes: this.volumes, muted: this.muted });
  }
}

function ignore(): void {
  // Отказ браузера разбудить звук не ошибка: повторим на следующем жесте.
}

function build(ctx: AudioContext): Graph {
  const master = ctx.createGain();
  // Страхует от клиппинга, когда овация накладывается на удары и свисток.
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -6;
  limiter.knee.value = 6;
  limiter.ratio.value = 8;
  master.connect(limiter).connect(ctx.destination);
  const crowd = ctx.createGain();
  const sfx = ctx.createGain();
  crowd.connect(master);
  sfx.connect(master);

  const voice = (output: AudioNode): Voice => {
    const gain = ctx.createGain();
    const panner = ctx.createStereoPanner();
    gain.connect(panner).connect(output);
    return { gain, panner, source: null, until: 0 };
  };
  const layer = (frequency: number, gain: number): Layer => {
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = frequency;
    const node = ctx.createGain();
    node.gain.value = gain;
    filter.connect(node).connect(crowd);
    return { sound: -1, source: null, filter, gain: node };
  };
  const voices: Voice[] = [];
  for (let i = 0; i < POOL; i++) voices.push(voice(sfx));
  return {
    ctx, master, crowd, sfx, voices,
    event: voice(crowd),
    ambience: layer(2000, 0.5),
    bed: layer(9000, 0.6),
  };
}

/** Свободный голос, а если все заняты — тот, что закончится раньше всех. */
function pick(voices: Voice[], now: number): Voice {
  let best = voices[0];
  for (let i = 0; i < voices.length; i++) {
    if (voices[i].until <= now) return voices[i];
    if (voices[i].until < best.until) best = voices[i];
  }
  return best;
}

function stopVoice(voice: Voice): void {
  if (!voice.source) return;
  voice.source.stop();
  voice.source.disconnect();
  voice.source = null;
  voice.until = 0;
}

async function fetchManifest(url: string, signal: AbortSignal): Promise<Record<string, unknown>> {
  try {
    const response = await fetch(url, { signal });
    const data: unknown = response.ok ? await response.json() : null;
    return typeof data === 'object' && data !== null ? (data as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

async function decodeFile(url: string, signal: AbortSignal): Promise<AudioBuffer | null> {
  try {
    const response = await fetch(url, { signal });
    if (!response.ok) return null;
    return await new OfflineAudioContext(1, 1, SAMPLE_RATE).decodeAudioData(await response.arrayBuffer());
  } catch {
    return null;
  }
}

/** Синтез рецепта, склейка цикла и нормализация по пику. */
async function render(spec: SoundSpec): Promise<AudioBuffer | null> {
  try {
    const fade = spec.loop ? LOOP_FADE : 0;
    const ctx = new OfflineAudioContext(spec.channels, Math.ceil((spec.seconds + fade) * SAMPLE_RATE), SAMPLE_RATE);
    spec.render(ctx);
    const rendered = await ctx.startRendering();
    const length = Math.ceil(spec.seconds * SAMPLE_RATE);
    const out = ctx.createBuffer(spec.channels, length, SAMPLE_RATE);
    const blend = Math.floor(fade * SAMPLE_RATE);
    let peak = 0;
    for (let c = 0; c < spec.channels; c++) {
      const from = rendered.getChannelData(c);
      const to = out.getChannelData(c);
      to.set(from.subarray(0, length));
      // Равномощный кроссфейд: конец цикла перетекает в начало.
      for (let i = 0; i < blend; i++) {
        const k = i / blend;
        to[i] = from[i] * Math.sin((k * Math.PI) / 2) + from[length + i] * Math.cos((k * Math.PI) / 2);
      }
      for (let i = 0; i < length; i++) peak = Math.max(peak, Math.abs(to[i]));
    }
    const scale = peak > 0 ? spec.peak / peak : 0;
    // Обрезанный хвост гасится, чтобы конец буфера не щёлкал.
    const tail = spec.loop ? 0 : Math.min(length, 441);
    for (let c = 0; c < spec.channels; c++) {
      const data = out.getChannelData(c);
      for (let i = 0; i < length; i++) data[i] *= scale * (i >= length - tail ? (length - i) / tail : 1);
    }
    return out;
  } catch (error) {
    console.warn(`Звук ${spec.id} не синтезирован`, error);
    return null;
  }
}
