import { DataTexture, DataUtils, HalfFloatType, LinearFilter, RepeatWrapping, RGBAFormat } from 'three';
import { lerp } from '../core/math';
import { seededRandom } from '../core/random';

let shared: DataTexture | null = null;

/** One noise texture for everything in the sky, made once and kept. */
export const skyNoise = (): DataTexture => (shared ??= createNoiseTexture());

/** Tiling cloud noise (fbm) with four independent channels, averaging 0.5. */
function createNoiseTexture(size = 512, cells = 8, octaves = 5): DataTexture {
  const data = new Uint16Array(size * size * 4);
  for (let channel = 0; channel < 4; channel++) {
    const random = seededRandom(101 + channel * 77);
    const layers = Array.from({ length: octaves }, (_, o) => {
      const n = cells << o;
      return { n, values: Float32Array.from({ length: n * n }, random) };
    });
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        let sum = 0;
        let weight = 0;
        let amplitude = 1;
        for (const { n, values } of layers) {
          sum += latticeNoise(values, n, (x / size) * n, (y / size) * n) * amplitude;
          weight += amplitude;
          amplitude *= 0.5;
        }
        data[(y * size + x) * 4 + channel] = DataUtils.toHalfFloat(sum / weight);
      }
    }
  }
  const texture = new DataTexture(data, size, size, RGBAFormat, HalfFloatType);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

function latticeNoise(values: Float32Array, n: number, x: number, y: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  const u = fade(x - x0);
  const v = fade(y - y0);
  const at = (i: number, j: number) => values[(j % n) * n + (i % n)];
  return lerp(
    lerp(at(x0, y0), at(x0 + 1, y0), u),
    lerp(at(x0, y0 + 1), at(x0 + 1, y0 + 1), u),
    v,
  );
}
