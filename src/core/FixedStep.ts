/** Runs the simulation at a fixed rate and reports how far to interpolate for rendering. */
export class FixedStep {
  private accumulator = 0;

  constructor(readonly dt = 1 / 120, private readonly maxFrame = 0.1) {}

  /** Returns 0..1, the blend between the previous and current sim state. */
  advance(frameTime: number, step: (dt: number) => void): number {
    this.accumulator += Math.min(frameTime, this.maxFrame);
    while (this.accumulator >= this.dt) {
      step(this.dt);
      this.accumulator -= this.dt;
    }
    return this.accumulator / this.dt;
  }
}
