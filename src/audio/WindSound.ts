import { audioConfig } from '../config/audio';
import { clamp01, damp } from '../core/math';
import type { AmbienceConfig } from '../environments/types';
import { loop, loopFile } from './noise';

/** Wind that rises and falls by itself, plus a little rush of air at speed. */
export class WindSound {
  private readonly low: BiquadFilterNode;
  private readonly whistle: BiquadFilterNode;
  private readonly body: GainNode;
  private readonly high: GainNode;
  private gust = 0.5;
  private target = 0.5;
  private wait = 0;

  constructor(private readonly ctx: AudioContext, destination: AudioNode, noise: AudioBuffer, file: string | null) {
    this.low = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 400, Q: 0.8 });
    this.whistle = new BiquadFilterNode(ctx, { type: 'bandpass', frequency: 900, Q: 5 });
    this.body = new GainNode(ctx, { gain: 0 });
    this.high = new GainNode(ctx, { gain: 0 });
    loop(ctx, noise, 0.7).connect(this.low).connect(this.body).connect(destination);
    loop(ctx, noise, 0.9).connect(this.whistle).connect(this.high).connect(destination);
    if (file) loopFile(ctx, file, destination);
  }

  update(ambience: AmbienceConfig, speed: number, dt: number): void {
    this.wait -= dt;
    if (this.wait <= 0) {
      this.wait = 2 + Math.random() * 5;
      this.target = 0.25 + Math.random() * 0.75;
    }
    this.gust = damp(this.gust, this.target, 0.45, dt);
    const { level } = audioConfig.wind;
    const rush = clamp01(speed / 32);
    const now = this.ctx.currentTime;
    this.low.frequency.setTargetAtTime(ambience.windTone * (0.6 + this.gust * 0.8) + rush * 350, now, 0.3);
    this.body.gain.setTargetAtTime(level * (ambience.wind * (0.35 + 0.65 * this.gust) + rush * rush * 0.4), now, 0.3);
    this.whistle.frequency.setTargetAtTime(ambience.windTone * (1.5 + this.gust), now, 0.4);
    this.high.gain.setTargetAtTime(level * ambience.wind * 0.35 * this.gust * this.gust, now, 0.4);
  }
}
