export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
export const clamp01 = (v: number) => clamp(v, 0, 1);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export const smoothstep = (edge0: number, edge1: number, v: number) => {
  const t = clamp01((v - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
};

/** Move toward target by at most maxStep. */
export const approach = (v: number, target: number, maxStep: number) =>
  v < target ? Math.min(target, v + maxStep) : Math.max(target, v - maxStep);

/** Frame-rate independent exponential smoothing. */
export const damp = (v: number, target: number, rate: number, dt: number) =>
  lerp(v, target, 1 - Math.exp(-rate * dt));

/** Wrap an angle to -PI..PI. */
export const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export const dampAngle = (v: number, target: number, rate: number, dt: number) =>
  v + wrapAngle(target - v) * (1 - Math.exp(-rate * dt));
