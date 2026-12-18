import { Color, Vector3 } from 'three';
import { dayNightConfig, type SkyKey } from '../config/dayNight';
import { clamp01, lerp, smoothstep } from '../core/math';
import type { EnvironmentConfig } from '../environments/types';

const COLORS = ['skyTop', 'skyHorizon', 'sun', 'ambientSky', 'ambientGround'] as const;
const LEVELS = ['sunIntensity', 'ambientIntensity', 'night', 'sunDisc'] as const;

/** The light in the scene right now. */
export class LightState {
  readonly sunDirection = new Vector3(0, 1, 0);
  readonly skyTop = new Color();
  readonly skyHorizon = new Color();
  readonly sun = new Color();
  readonly ambientSky = new Color();
  readonly ambientGround = new Color();
  sunIntensity = 1;
  ambientIntensity = 1;
  night = 0;
  sunDisc = 0;
  fogDensity = 0.002;
  clouds = 0;
}

const signed = new Vector3();
const a = new Color();
const b = new Color();
const GREY_SKY = new Color('#8e9aa6');
const GREY_LOW = new Color('#c3cbd0');

/**
 * Works out the light for a place. With `hour` null the signature look is used
 * as is. `rain` runs 0..1 and turns everything soft and grey.
 */
export function resolveLight(env: EnvironmentConfig, hour: number | null, rain: number, out: LightState): LightState {
  const own = env.lighting;
  const share = hour === null ? 1 : signatureShare(env.hour, hour);
  if (hour !== null) {
    const [from, to, t] = keysAround(hour);
    for (const key of COLORS) out[key].copy(a.set(from[key])).lerp(b.set(to[key]), t);
    for (const key of LEVELS) out[key] = lerp(from[key], to[key], t);
    skyArc(hour, out.sunDirection);
  }
  signed.set(...own.sunDirection).normalize();
  if (share === 1) {
    out.sunDirection.copy(signed);
    for (const key of COLORS) out[key].set(own[key]);
    for (const key of LEVELS) out[key] = own[key];
  } else {
    out.sunDirection.lerp(signed, share).normalize();
    for (const key of COLORS) out[key].lerp(a.set(own[key]), share);
    for (const key of LEVELS) out[key] = lerp(out[key], own[key], share);
  }
  out.fogDensity = own.fogDensity * (1 + 0.5 * rain);
  out.clouds = lerp(env.clouds, 1, rain);
  if (rain > 0) {
    const bright = 1 - out.night * 0.85;
    out.skyTop.lerp(a.copy(GREY_SKY).multiplyScalar(bright), rain * 0.7);
    out.skyHorizon.lerp(a.copy(GREY_LOW).multiplyScalar(bright), rain * 0.65);
    out.sunIntensity *= 1 - 0.65 * rain;
    out.ambientIntensity *= 1 - 0.1 * rain;
    out.sunDisc *= 1 - rain;
  }
  return out;
}

const isDay = (hour: number) => hour > dayNightConfig.sunrise && hour < dayNightConfig.sunset;

/** How much of the place's own light applies at this hour. */
function signatureShare(home: number, hour: number): number {
  const { sunrise, sunset, signatureHours } = dayNightConfig;
  // Never carry sunlight past sunset or moonlight past sunrise.
  if (isDay(home) !== isDay(hour)) return 0;
  const gap = Math.abs(hour - home);
  const distance = Math.min(gap, 24 - gap);
  const twilight = Math.min(Math.abs(hour - sunrise), Math.abs(hour - sunset));
  return (1 - smoothstep(0, signatureHours, distance)) * smoothstep(0, 0.8, twilight);
}

function keysAround(hour: number): [SkyKey, SkyKey, number] {
  const { keys } = dayNightConfig;
  let i = keys.findIndex((k) => k.hour > hour);
  if (i < 0) i = 0;
  const to = keys[i];
  const from = keys[(i + keys.length - 1) % keys.length];
  const span = (to.hour - from.hour + 24) % 24;
  return [from, to, smoothstep(0, 1, ((hour - from.hour + 24) % 24) / span)];
}

/** The sun by day, the moon by night. The sun sets ahead of the car, so you drive into it. */
function skyArc(hour: number, out: Vector3): void {
  const { sunrise, sunset } = dayNightConfig;
  if (isDay(hour)) {
    const t = clamp01((hour - sunrise) / (sunset - sunrise));
    out.set(0.45, 0.04 + Math.sin(t * Math.PI) * 0.95, -Math.cos(t * Math.PI));
  } else {
    const t = ((hour - sunset + 24) % 24) / (24 - sunset + sunrise);
    out.set(0.6, 0.12 + Math.sin(t * Math.PI) * 0.6, Math.cos(t * Math.PI) * 0.8);
  }
  out.normalize();
}
