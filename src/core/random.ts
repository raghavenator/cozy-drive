/** Small seeded random generator: the same seed always gives the same world. */
export function seededRandom(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Mixes a seed and grid cell into a new seed. */
export const cellSeed = (seed: number, x: number, z: number, salt = 0) =>
  (Math.imul(seed ^ (salt * 0x9e3779b1), 0x85ebca6b) ^ Math.imul(x, 0x1f1f1f1f) ^ Math.imul(z, 0x27d4eb2f)) | 0;
