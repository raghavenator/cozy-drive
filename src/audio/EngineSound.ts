import { audioConfig } from '../config/audio';
import { clamp01, damp, lerp } from '../core/math';
import type { VehiclePhysics } from '../vehicle/VehiclePhysics';

/** A soft, rounded little engine. Pitch climbs with speed and drops at each gear change. */
export class EngineSound {
  private readonly voices: { osc: OscillatorNode; ratio: number }[];
  private readonly filter: BiquadFilterNode;
  private readonly output: GainNode;
  private pitch = audioConfig.engine.idle;
  private load = 0;

  constructor(private readonly ctx: AudioContext, destination: AudioNode) {
    this.output = new GainNode(ctx, { gain: 0 });
    this.filter = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 200, Q: 0.6 });
    this.filter.connect(this.output).connect(destination);
    this.voices = ([
      ['sawtooth', 1, 0.34], ['triangle', 2.005, 0.5], ['sine', 1, 0.8], ['triangle', 3.01, 0.14],
    ] as const).map(([type, ratio, gain]) => {
      const osc = new OscillatorNode(ctx, { type });
      osc.connect(new GainNode(ctx, { gain })).connect(this.filter);
      osc.start();
      return { osc, ratio };
    });
  }

  update(physics: VehiclePhysics, pedal: number, dt: number): void {
    const { idle, high, gears, level } = audioConfig.engine;
    const ratio = clamp01(Math.abs(physics.forwardSpeed) / physics.config.engine.topSpeed);
    // Short low gears and long high ones.
    const position = ratio ** 0.72 * gears;
    const gear = Math.min(Math.floor(position), gears - 1);
    const within = position - gear;
    const low = gear === 0 ? idle : lerp(idle, high, 0.42);
    const target = lerp(low, high, within) * (1 + gear * 0.07);
    this.pitch = damp(this.pitch, target, 7, dt);
    this.load = damp(this.load, physics.braking ? 0 : Math.abs(pedal), 5, dt);

    const now = this.ctx.currentTime;
    for (const { osc, ratio: r } of this.voices) osc.frequency.setTargetAtTime(this.pitch * r, now, 0.03);
    this.filter.frequency.setTargetAtTime(150 + this.pitch * 2.4 + this.load * 260, now, 0.06);
    this.output.gain.setTargetAtTime(level * (0.45 + 0.55 * this.load + 0.25 * ratio), now, 0.08);
  }
}
