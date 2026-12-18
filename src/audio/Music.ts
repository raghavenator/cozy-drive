import { audioConfig } from '../config/audio';
import { loopFile } from './noise';

/** Slow, warm chords as MIDI notes: a low root, then the voicing. */
const CHORDS = [
  [41, 57, 60, 64, 67],
  [45, 55, 60, 64, 71],
  [38, 57, 60, 65, 69],
  [43, 55, 59, 62, 69],
  [36, 55, 59, 64, 67],
  [41, 56, 60, 63, 67],
];
/** Notes that sit well over every chord above. */
const MELODY = [67, 69, 72, 74, 76, 79, 81];

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

/** Endless generated lo-fi ambience, or a music file if one is set in the audio config. */
export class Music {
  private readonly input: GainNode;
  private readonly tone: BiquadFilterNode;
  private readonly echo: DelayNode;
  private nextChord: number;
  private chord = 0;

  constructor(private readonly ctx: AudioContext, destination: AudioNode, private readonly file: string | null) {
    this.input = new GainNode(ctx, { gain: audioConfig.music.level });
    this.tone = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 1500, Q: 0.3 });
    this.input.connect(this.tone).connect(destination);
    this.nextChord = ctx.currentTime + 1.5;

    this.echo = new DelayNode(ctx, { maxDelayTime: 2, delayTime: 0.56 });
    const feedback = new GainNode(ctx, { gain: 0.46 });
    const soften = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 1300 });
    this.echo.connect(soften).connect(feedback).connect(this.echo);
    this.echo.connect(new GainNode(ctx, { gain: 0.5 })).connect(this.input);

    if (file) loopFile(ctx, file, this.input);
  }

  update(): void {
    if (this.file || this.ctx.currentTime < this.nextChord - 0.3) return;
    const start = Math.max(this.nextChord, this.ctx.currentTime);
    const length = audioConfig.music.chordSeconds;
    this.playChord(CHORDS[this.chord], start, length);
    // Wander through the chords, so it never settles into an obvious loop.
    this.chord = (this.chord + (Math.random() < 0.75 ? 1 : 2)) % CHORDS.length;
    for (let t = 0.6; t < length - 0.5; t += 1.125) {
      if (Math.random() > audioConfig.music.melody * 0.6) continue;
      const note = MELODY[Math.floor(Math.random() * MELODY.length)];
      this.playKey(note, start + t + Math.random() * 0.05, 0.05 + Math.random() * 0.06);
    }
    this.nextChord = start + length;
  }

  /** Open up and rise for the arrival, with a few bells. */
  swell(): void {
    const now = this.ctx.currentTime;
    const { level } = audioConfig.music;
    this.tone.frequency.cancelScheduledValues(now);
    this.input.gain.cancelScheduledValues(now);
    this.tone.frequency.setTargetAtTime(4200, now, 2);
    this.input.gain.setTargetAtTime(level * 1.9, now, 1.8);
    this.tone.frequency.setTargetAtTime(1900, now + 14, 5);
    this.input.gain.setTargetAtTime(level * 1.1, now + 14, 5);
    if (this.file) return;
    this.playChord([41, 53, 60, 64, 67, 72], now, 15);
    [72, 76, 79, 84, 81, 79, 88].forEach((n, i) => this.playKey(n, now + 2 + i * 0.85, 0.16));
    this.nextChord = now + 12;
  }

  settle(): void {
    const now = this.ctx.currentTime;
    this.tone.frequency.cancelScheduledValues(now);
    this.input.gain.cancelScheduledValues(now);
    this.tone.frequency.setTargetAtTime(1500, now, 1);
    this.input.gain.setTargetAtTime(audioConfig.music.level, now, 1);
  }

  private playChord(notes: number[], start: number, length: number): void {
    const end = start + length + 3.5;
    const swell = new GainNode(this.ctx, { gain: 0 });
    swell.gain.setValueAtTime(0, start);
    swell.gain.linearRampToValueAtTime(1, start + 3.2);
    swell.gain.setValueAtTime(1, start + length - 1.5);
    swell.gain.linearRampToValueAtTime(0, end);
    swell.connect(this.input);
    notes.forEach((midi, i) => {
      for (const detune of i ? [-7, 6] : [0]) {
        const osc = new OscillatorNode(this.ctx, { type: i ? 'triangle' : 'sine', frequency: hz(midi), detune });
        // A slow wobble, like an old tape.
        const wobble = new OscillatorNode(this.ctx, { frequency: 0.25 + Math.random() * 0.35 });
        wobble.connect(new GainNode(this.ctx, { gain: 5 })).connect(osc.detune);
        osc.connect(new GainNode(this.ctx, { gain: i ? 0.045 : 0.2 })).connect(swell);
        for (const node of [osc, wobble]) {
          node.start(start);
          node.stop(end);
        }
      }
    });
  }

  /** One soft electric piano note with a long echo. */
  private playKey(midi: number, start: number, loudness: number): void {
    const out = new GainNode(this.ctx, { gain: 0 });
    out.gain.setValueAtTime(0, start);
    out.gain.linearRampToValueAtTime(loudness, start + 0.012);
    out.gain.exponentialRampToValueAtTime(0.0008, start + 2.6);
    out.connect(this.input);
    out.connect(this.echo);
    for (const [ratio, gain] of [[1, 1], [2, 0.22], [4.02, 0.06]]) {
      const osc = new OscillatorNode(this.ctx, { type: 'sine', frequency: hz(midi) * ratio });
      osc.connect(new GainNode(this.ctx, { gain })).connect(out);
      osc.start(start);
      osc.stop(start + 2.8);
    }
  }
}
