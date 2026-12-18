import { audioConfig } from '../config/audio';
import { surfaces } from '../config/surfaces';
import { clamp01 } from '../core/math';
import type { VehiclePhysics } from '../vehicle/VehiclePhysics';
import { loop } from './noise';

/** Rolling and sliding noise that changes with the ground under the wheels. */
export class TyreSound {
  private readonly tone: BiquadFilterNode;
  private readonly roll: GainNode;
  private readonly crunch: GainNode;
  private readonly crunchTone: BiquadFilterNode;
  private readonly grains: AudioBufferSourceNode;

  constructor(private readonly ctx: AudioContext, destination: AudioNode, noise: AudioBuffer, crackle: AudioBuffer) {
    this.tone = new BiquadFilterNode(ctx, { type: 'bandpass', frequency: 800, Q: 0.7 });
    this.roll = new GainNode(ctx, { gain: 0 });
    loop(ctx, noise).connect(this.tone).connect(this.roll).connect(destination);

    this.crunchTone = new BiquadFilterNode(ctx, { type: 'bandpass', frequency: 1600, Q: 0.5 });
    this.crunch = new GainNode(ctx, { gain: 0 });
    this.grains = loop(ctx, crackle);
    this.grains.connect(this.crunchTone).connect(this.crunch).connect(destination);
  }

  update(physics: VehiclePhysics): void {
    let tone = 0;
    let level = 0;
    let crunch = 0;
    let slip = 0;
    for (const w of physics.wheels) {
      const { sound } = surfaces[w.surface];
      tone += sound.tone / 4;
      if (!w.grounded) continue;
      level += sound.level / 4;
      crunch += sound.crunch / 4;
      slip += Math.abs(w.slip) / 4;
    }
    const pace = clamp01(physics.velocity.length() / 26);
    const slide = clamp01((slip - 0.6) / 5);
    const now = this.ctx.currentTime;
    const { level: volume } = audioConfig.tyres;
    this.tone.frequency.setTargetAtTime(tone * (0.7 + 0.6 * pace), now, 0.08);
    this.roll.gain.setTargetAtTime(volume * level * (pace * 0.8 + slide * 0.9), now, 0.06);
    this.crunchTone.frequency.setTargetAtTime(tone * 1.9, now, 0.08);
    this.grains.playbackRate.setTargetAtTime(0.55 + pace * 0.9, now, 0.1);
    this.crunch.gain.setTargetAtTime(volume * 1.5 * crunch * (Math.sqrt(pace) * 0.8 + slide * 0.7), now, 0.05);
  }
}
