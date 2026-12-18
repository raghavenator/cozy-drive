/**
 * A soft synthesized chord that swells on arrival. A placeholder until the
 * full audio system in Phase 3.
 */
export class ArrivalMusic {
  private context: AudioContext | null = null;
  private output: GainNode | null = null;
  muted = false;

  play(): void {
    if (this.muted) return;
    this.stop(0.3);
    const ctx = (this.context ??= new AudioContext());
    void ctx.resume();
    const now = ctx.currentTime;

    const output = (this.output = ctx.createGain());
    output.gain.value = 0.22;
    output.connect(ctx.destination);
    const echo = ctx.createDelay(1);
    echo.delayTime.value = 0.42;
    const feedback = ctx.createGain();
    feedback.gain.value = 0.42;
    echo.connect(feedback).connect(echo);
    echo.connect(output);

    // Pad: slow swell, opening filter, long fade.
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(260, now);
    filter.frequency.linearRampToValueAtTime(1500, now + 5);
    filter.frequency.linearRampToValueAtTime(400, now + 15);
    const pad = ctx.createGain();
    pad.gain.setValueAtTime(0, now);
    pad.gain.linearRampToValueAtTime(0.5, now + 4.5);
    pad.gain.setValueAtTime(0.5, now + 8);
    pad.gain.linearRampToValueAtTime(0, now + 16);
    filter.connect(pad).connect(output);
    for (const midi of [41, 48, 55, 57, 60, 64]) {
      for (const detune of [-6, 6]) this.note(ctx, filter, midi, now, 16, 0.16, 'triangle', detune);
    }

    // A few bell notes over the top.
    [72, 76, 79, 84, 81, 79].forEach((midi, i) => {
      const start = now + 2.2 + i * 0.95;
      const bell = ctx.createGain();
      bell.gain.setValueAtTime(0, start);
      bell.gain.linearRampToValueAtTime(0.16, start + 0.03);
      bell.gain.exponentialRampToValueAtTime(0.001, start + 2.4);
      bell.connect(output);
      bell.connect(echo);
      this.note(ctx, bell, midi, start, 2.5, 1, 'sine', 0);
    });
  }

  stop(seconds = 1.5): void {
    if (!this.context || !this.output) return;
    const output = this.output;
    const now = this.context.currentTime;
    output.gain.setValueAtTime(output.gain.value, now);
    output.gain.linearRampToValueAtTime(0, now + seconds);
    window.setTimeout(() => output.disconnect(), seconds * 1000 + 100);
    this.output = null;
  }

  private note(
    ctx: AudioContext, target: AudioNode, midi: number, start: number, length: number,
    level: number, type: OscillatorType, detune: number,
  ): void {
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = 440 * 2 ** ((midi - 69) / 12);
    osc.detune.value = detune;
    const gain = ctx.createGain();
    gain.gain.value = level;
    osc.connect(gain).connect(target);
    osc.start(start);
    osc.stop(start + length);
  }
}
