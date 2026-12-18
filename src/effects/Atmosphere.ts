import { Group, type Vector3 } from 'three';
import type { EnvironmentConfig } from '../environments/types';
import type { LightState } from '../sky/DayNight';
import type { VehicleModel } from '../vehicle/VehicleModel';
import type { Terrain } from '../world/Terrain';
import { DriftingLeaves } from './DriftingLeaves';
import { Fireflies } from './Fireflies';
import { Flock } from './Flock';
import { Rain } from './Rain';
import { Snowfall } from './Snowfall';

export interface AtmosphereFrame {
  time: number;
  camera: Vector3;
  car: VehicleModel;
  pixelHeight: number;
  light: LightState;
  /** Brightness for unlit particles. */
  brightness: number;
  rain: number;
}

/** Everything floating, falling or flying in one environment. */
export class Atmosphere {
  readonly group = new Group();
  private readonly snowfall: Snowfall | null;
  private readonly drift: DriftingLeaves | null;
  private readonly fireflies: Fireflies | null;
  private readonly rain: Rain | null;
  private readonly flocks: Flock[];

  constructor(env: EnvironmentConfig, terrain: Terrain, density: number) {
    this.snowfall = env.snowfall ? new Snowfall(env.snowfall, env.wind, density) : null;
    this.drift = env.drift ? new DriftingLeaves(env.drift, env.wind, density) : null;
    this.fireflies = env.fireflies ? new Fireflies(env.fireflies, density, (x, z) => terrain.heightAt(x, z)) : null;
    this.rain = env.canRain ? new Rain(density) : null;
    this.flocks = (env.flocks ?? []).map((f) => new Flock(f, terrain));
    for (const part of [this.snowfall?.points, this.drift?.points, this.fireflies?.points, this.rain?.lines]) {
      if (part) this.group.add(part);
    }
    for (const flock of this.flocks) this.group.add(flock.mesh);
  }

  update(f: AtmosphereFrame): void {
    const car = f.car.root.position;
    this.snowfall?.update(f.time, f.camera, f.car, f.pixelHeight);
    this.drift?.update(f.time, f.camera, f.pixelHeight, f.brightness);
    this.fireflies?.update(f.time, car, f.pixelHeight, f.light.night * (1 - f.rain));
    this.rain?.update(f.time, f.camera, f.rain, f.brightness);
    for (const flock of this.flocks) flock.update(f.time, car, f.light.night < 0.4 && f.rain < 0.5);
  }

  dispose(): void {
    for (const part of [this.snowfall, this.drift, this.fireflies, this.rain, ...this.flocks]) part?.dispose();
    this.group.removeFromParent();
  }
}
