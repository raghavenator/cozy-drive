import { audioConfig } from '../config/audio';
import { settings } from '../core/settings';
import type { AmbienceConfig } from '../environments/types';
import type { VehiclePhysics } from '../vehicle/VehiclePhysics';
import { EngineSound } from './EngineSound';
import { Music } from './Music';
import { NatureSound, type Weather } from './NatureSound';
import { createCrackle, createNoise } from './noise';
import { TyreSound } from './TyreSound';
import { WindSound } from './WindSound';

/** Owns the audio context and mixer. Browsers only allow sound after a key press or click. */
export class AudioSystem {
  private context: AudioContext | null = null;
  private master!: GainNode;
  private buses!: Record<'music' | 'effects' | 'ambience', GainNode>;
  private engine!: EngineSound;
  private tyres!: TyreSound;
  private wind!: WindSound;
  private nature!: NatureSound;
  private music!: Music;
  private quiet = false;

  constructor(private ambience: AmbienceConfig) {
    const start = () => this.start();
    // Phones only count the end of a touch as permission to play sound.
    for (const event of ['keydown', 'pointerdown', 'pointerup', 'touchend']) window.addEventListener(event, start);
    document.addEventListener('visibilitychange', () => {
      if (!this.context) return;
      void (document.hidden ? this.context.suspend() : this.context.resume());
    });
  }

  setAmbience(ambience: AmbienceConfig): void {
    this.ambience = ambience;
  }

  /** Fade out the car while a menu or photo mode is open. */
  setQuiet(quiet: boolean): void {
    this.quiet = quiet;
    this.applySettings();
  }

  applySettings(): void {
    if (!this.context) return;
    const now = this.context.currentTime;
    const set = (node: GainNode, value: number) => node.gain.setTargetAtTime(value, now, 0.12);
    set(this.master, settings.muted ? 0 : settings.master);
    set(this.buses.music, settings.music);
    set(this.buses.effects, this.quiet ? 0 : settings.effects);
    set(this.buses.ambience, settings.ambience);
  }

  arrive(): void {
    if (this.context) this.music.swell();
  }

  leave(): void {
    if (this.context) this.music.settle();
  }

  update(physics: VehiclePhysics, pedal: number, weather: Weather, dt: number): void {
    if (!this.context || this.context.state !== 'running') return;
    this.engine.update(physics, pedal, dt);
    this.tyres.update(physics);
    this.wind.update(this.ambience, Math.abs(physics.forwardSpeed), dt);
    this.nature.update(this.ambience, weather, dt);
    this.music.update();
  }

  private start(): void {
    if (this.context) {
      if (!document.hidden) void this.context.resume();
      return;
    }
    const ctx = (this.context = new AudioContext());
    const limiter = new DynamicsCompressorNode(ctx, { threshold: -10, ratio: 6, attack: 0.01, release: 0.25 });
    limiter.connect(ctx.destination);
    this.master = new GainNode(ctx, { gain: 0 });
    this.master.connect(limiter);
    const bus = () => {
      const node = new GainNode(ctx, { gain: 0 });
      node.connect(this.master);
      return node;
    };
    this.buses = { music: bus(), effects: bus(), ambience: bus() };

    const noise = createNoise(ctx);
    this.engine = new EngineSound(ctx, this.buses.effects);
    this.tyres = new TyreSound(ctx, this.buses.effects, noise, createCrackle(ctx));
    this.wind = new WindSound(ctx, this.buses.ambience, noise, audioConfig.files.ambience);
    this.nature = new NatureSound(ctx, this.buses.ambience, noise);
    this.music = new Music(ctx, this.buses.music, audioConfig.files.music);
    this.applySettings();
  }
}
