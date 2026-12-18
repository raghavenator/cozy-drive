import { audioConfig } from '../config/audio';
import type { AmbienceConfig } from '../environments/types';
import { loop } from './noise';

export interface Weather { night: number; rain: number }

/** Surf, rain, crickets, songbirds and gulls, mixed by place, hour and weather. */
export class NatureSound {
  private readonly waves: GainNode;
  private readonly waveTone: BiquadFilterNode;
  private readonly rain: GainNode;
  private readonly crickets: GainNode;
  private readonly echo: DelayNode;
  private nextBird = 2;
  private nextGull = 3;
  private time = 0;

  constructor(private readonly ctx: AudioContext, private readonly destination: AudioNode, noise: AudioBuffer) {
    const silent = () => {
      const gain = new GainNode(ctx, { gain: 0 });
      gain.connect(destination);
      return gain;
    };
    this.waves = silent();
    this.waveTone = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 500, Q: 0.3 });
    loop(ctx, noise, 0.8).connect(this.waveTone).connect(this.waves);

    this.rain = silent();
    const patter = new BiquadFilterNode(ctx, { type: 'bandpass', frequency: 3400, Q: 0.35 });
    loop(ctx, noise, 1.35).connect(patter).connect(this.rain);

    // Two crickets: high tones pulsing quickly, inside a slower chirp.
    this.crickets = silent();
    for (const [pitch, pulse, chirp] of [[4150, 34, 1.7], [4620, 29, 1.25]]) {
      const tone = new OscillatorNode(ctx, { frequency: pitch });
      const fast = new GainNode(ctx, { gain: 0.5 });
      const slow = new GainNode(ctx, { gain: 0.35 });
      const fastWave = new OscillatorNode(ctx, { frequency: pulse });
      const slowWave = new OscillatorNode(ctx, { frequency: chirp });
      fastWave.connect(new GainNode(ctx, { gain: 0.5 })).connect(fast.gain);
      slowWave.connect(new GainNode(ctx, { gain: 0.35 })).connect(slow.gain);
      tone.connect(fast).connect(slow).connect(this.crickets);
      for (const node of [tone, fastWave, slowWave]) node.start();
    }

    // A little space around the bird calls.
    this.echo = new DelayNode(ctx, { delayTime: 0.23, maxDelayTime: 1 });
    const feedback = new GainNode(ctx, { gain: 0.3 });
    this.echo.connect(feedback).connect(this.echo);
    this.echo.connect(new GainNode(ctx, { gain: 0.35 })).connect(destination);
  }

  update(ambience: AmbienceConfig, { night, rain }: Weather, dt: number): void {
    const { nature } = audioConfig;
    const now = this.ctx.currentTime;
    this.time += dt;
    // Waves arrive about every eight seconds, never quite evenly.
    const surge = 0.5 + 0.35 * Math.sin(this.time * 0.78) + 0.15 * Math.sin(this.time * 0.47 + 1);
    this.waves.gain.setTargetAtTime(nature.waves * (ambience.waves ?? 0) * (0.25 + 0.75 * surge * surge), now, 0.4);
    this.waveTone.frequency.setTargetAtTime(280 + 900 * surge * surge, now, 0.4);
    this.rain.gain.setTargetAtTime(nature.rain * rain, now, 0.5);
    this.crickets.gain.setTargetAtTime(nature.crickets * (ambience.crickets ?? 0) * night * (1 - rain), now, 1);

    const birds = (ambience.birds ?? 0) * (1 - night) * (1 - rain * 0.7);
    this.nextBird -= dt;
    if (this.nextBird <= 0) {
      this.nextBird = 1.2 + (Math.random() * 5) / Math.max(birds, 0.2);
      if (birds > 0.1) this.sing(birds * nature.birds);
    }
    const gulls = (ambience.gulls ?? 0) * (1 - night * 0.8);
    this.nextGull -= dt;
    if (this.nextGull <= 0) {
      this.nextGull = 5 + Math.random() * 10;
      if (gulls > 0.1) this.cry(gulls * nature.gulls);
    }
  }

  /** A short phrase of whistled notes. */
  private sing(level: number): void {
    const base = 2300 + Math.random() * 1700;
    const out = this.voice(Math.random() * 1.6 - 0.8);
    let at = this.ctx.currentTime + 0.05;
    const loud = level * (0.35 + Math.random() * 0.65);
    for (let i = 2 + Math.floor(Math.random() * 5); i > 0; i--) {
      const length = 0.06 + Math.random() * 0.12;
      const from = base * (0.85 + Math.random() * 0.35);
      this.note(out, 'sine', at, length, loud, from, from * (0.8 + Math.random() * 0.5));
      at += length + 0.03 + Math.random() * 0.12;
    }
  }

  /** Two to four falling gull calls. */
  private cry(level: number): void {
    const out = this.voice(Math.random() * 1.6 - 0.8);
    let at = this.ctx.currentTime + 0.05;
    const base = 900 + Math.random() * 250;
    for (let i = 2 + Math.floor(Math.random() * 3); i > 0; i--) {
      const length = 0.28 + Math.random() * 0.2;
      this.note(out, 'triangle', at, length, level, base * 1.25, base * 0.85);
      this.note(out, 'sine', at, length, level * 0.5, base * 2.5, base * 1.72);
      at += length + 0.1;
    }
  }

  private voice(pan: number): AudioNode {
    const out = new StereoPannerNode(this.ctx, { pan });
    out.connect(this.destination);
    out.connect(this.echo);
    return out;
  }

  private note(out: AudioNode, type: OscillatorType, at: number, length: number, level: number, from: number, to: number): void {
    const osc = new OscillatorNode(this.ctx, { type });
    osc.frequency.setValueAtTime(from, at);
    osc.frequency.exponentialRampToValueAtTime(to, at + length);
    const gain = new GainNode(this.ctx, { gain: 0 });
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(level, at + length * 0.25);
    gain.gain.linearRampToValueAtTime(0, at + length);
    osc.connect(gain).connect(out);
    osc.start(at);
    osc.stop(at + length + 0.02);
  }
}
