import {
  BufferAttribute, BufferGeometry, CanvasTexture, Color, Group, Mesh, MeshStandardMaterial,
  RepeatWrapping, Sphere, SRGBColorSpace, Vector3,
} from 'three';
import { clamp, smoothstep } from '../core/math';
import { seededRandom } from '../core/random';
import { auroraLight, auroraMapGlsl } from '../sky/auroraLight';
import { skyLight } from '../sky/skyLight';
import type { RouteSample } from './Route';
import type { Terrain } from './Terrain';

export const CHUNK_SIZE = 96;

/** Finer grid near the car where the trail has rocky obstacles. */
const CLIMB_CELLS = 112;
/** Grid cells per chunk side, finest first, and how many chunks away each reaches. */
const LODS = [
  { cells: 64, reach: 1.6 },
  { cells: 24, reach: 4.2 },
  { cells: 8, reach: 10.5 },
];
const VIEW = LODS[LODS.length - 1].reach;

interface Chunk { mesh: Mesh; lod: number; cx: number; cz: number }

/** Endless terrain meshes around the car, detailed up close and coarse far away. */
export class TerrainChunks {
  readonly group = new Group();
  private readonly chunks = new Map<string, Chunk>();
  private queue: { cx: number; cz: number; lod: number; distance: number }[] = [];
  private readonly cells: number[];
  private readonly indices: BufferAttribute[];
  private readonly material: MeshStandardMaterial;
  private readonly sample: RouteSample = { side: 0, past: 0 };

  constructor(private readonly terrain: Terrain) {
    this.material = groundMaterial(terrain);
    this.cells = LODS.map(({ cells }, i) => (terrain.climb && i === 0 ? CLIMB_CELLS : cells));
    this.indices = this.cells.map((cells) => gridIndex(cells + 2));
  }

  /** Call when the car enters a new chunk. Queues whatever is missing. */
  recenter(cx: number, cz: number): void {
    for (const [key, chunk] of this.chunks) {
      if (Math.hypot(chunk.cx - cx, chunk.cz - cz) > VIEW + 1) {
        this.remove(chunk);
        this.chunks.delete(key);
      }
    }
    this.queue = [];
    const reach = Math.ceil(VIEW);
    for (let dx = -reach; dx <= reach; dx++) {
      for (let dz = -reach; dz <= reach; dz++) {
        const distance = Math.hypot(dx, dz);
        const lod = LODS.findIndex((l) => distance <= l.reach);
        if (lod < 0) continue;
        const existing = this.chunks.get(`${cx + dx},${cz + dz}`);
        if (existing?.lod !== lod) this.queue.push({ cx: cx + dx, cz: cz + dz, lod, distance });
      }
    }
    this.queue.sort((a, b) => b.distance - a.distance);
  }

  /** Build queued chunks, nearest first, until the time budget is spent. */
  work(budgetMs: number): void {
    const end = performance.now() + budgetMs;
    while (this.queue.length && performance.now() < end) {
      const { cx, cz, lod } = this.queue.pop()!;
      const key = `${cx},${cz}`;
      const old = this.chunks.get(key);
      const mesh = new Mesh(this.build(cx, cz, lod), this.material);
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      mesh.position.set(cx * CHUNK_SIZE, 0, cz * CHUNK_SIZE);
      mesh.updateMatrix();
      this.group.add(mesh);
      if (old) this.remove(old);
      this.chunks.set(key, { mesh, lod, cx, cz });
    }
  }

  dispose(): void {
    for (const chunk of this.chunks.values()) this.remove(chunk);
    this.chunks.clear();
    this.material.map?.dispose();
    this.material.dispose();
  }

  private remove(chunk: Chunk): void {
    this.group.remove(chunk.mesh);
    chunk.mesh.geometry.dispose();
  }

  private build(cx: number, cz: number, lod: number): BufferGeometry {
    const { terrain } = this;
    const { colorLow, colorHigh, colorSteep } = terrain.env.terrain;
    const low = new Color(colorLow);
    const high = new Color(colorHigh);
    const steep = new Color(colorSteep);
    const color = new Color();
    const cells = this.cells[lod];
    const cell = CHUNK_SIZE / cells;
    const side = cells + 3;
    const count = side * side;
    const ox = cx * CHUNK_SIZE;
    const oz = cz * CHUNK_SIZE;

    // One extra ring all round: it gives matching normals at the seams, then folds down as a skirt.
    const heights = new Float32Array(count);
    let min = Infinity;
    let max = -Infinity;
    for (let j = 0; j < side; j++) {
      for (let i = 0; i < side; i++) {
        const h = terrain.heightAt(ox + (i - 1) * cell, oz + (j - 1) * cell);
        heights[j * side + i] = h;
        min = Math.min(min, h);
        max = Math.max(max, h);
      }
    }

    const position = new Float32Array(count * 3);
    const normal = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const uv = new Float32Array(count * 2);
    const trail = new Float32Array(count * 4);
    const skirt = cell * 0.8 + 0.5;
    const n = new Vector3();
    for (let j = 0; j < side; j++) {
      for (let i = 0; i < side; i++) {
        const k = j * side + i;
        const ci = clamp(i, 1, cells + 1);
        const cj = clamp(j, 1, cells + 1);
        const c = cj * side + ci;
        const x = (ci - 1) * cell;
        const z = (cj - 1) * cell;
        const h = heights[c];
        position[k * 3] = x;
        position[k * 3 + 1] = ci === i && cj === j ? h : h - skirt;
        position[k * 3 + 2] = z;

        n.set(heights[c - 1] - heights[c + 1], 2 * cell, heights[c - side] - heights[c + side]).normalize();
        n.toArray(normal, k * 3);

        const wx = ox + x;
        const wz = oz + z;
        const patch = 0.5 + 0.35 * terrain.noise(wx / 95, wz / 95) + 0.15 * terrain.noise(wx / 27, wz / 27);
        color.lerpColors(low, high, clamp(patch + (h - terrain.riseAt(wx, wz)) * 0.008, 0, 1));
        color.lerp(steep, smoothstep(0.1, 0.26, 1 - n.y)).toArray(colors, k * 3);

        uv[k * 2] = wx / 20;
        uv[k * 2 + 1] = wz / 20;
        terrain.route.sample(wx, wz, this.sample);
        trail[k * 4] = this.sample.side;
        trail[k * 4 + 1] = this.sample.past;
        trail[k * 4 + 2] = terrain.hasLakes ? terrain.iceDepth(wx, wz) : -10;
        trail[k * 4 + 3] = terrain.rockiness(wx, wz);
      }
    }

    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(position, 3));
    geometry.setAttribute('normal', new BufferAttribute(normal, 3));
    geometry.setAttribute('color', new BufferAttribute(colors, 3));
    geometry.setAttribute('uv', new BufferAttribute(uv, 2));
    geometry.setAttribute('trail', new BufferAttribute(trail, 4));
    geometry.setIndex(this.indices[lod]);
    const half = CHUNK_SIZE / 2;
    geometry.boundingSphere = new Sphere(
      new Vector3(half, (min + max) / 2, half), Math.hypot(half, half, (max - min) / 2 + skirt),
    );
    return geometry;
  }
}

function gridIndex(quads: number): BufferAttribute {
  const side = quads + 1;
  const index = new Uint16Array(quads * quads * 6);
  let o = 0;
  for (let j = 0; j < quads; j++) {
    for (let i = 0; i < quads; i++) {
      const a = j * side + i;
      index.set([a, a + side, a + 1, a + 1, a + side, a + side + 1], o);
      o += 6;
    }
  }
  return new BufferAttribute(index, 1);
}

/** Vertex-coloured ground. The trail and lake ice are drawn per pixel, so they stay crisp on coarse chunks. */
function groundMaterial(terrain: Terrain): MeshStandardMaterial {
  const { trail, snowy } = terrain.env;
  const coast = terrain.seaLevel !== null;
  const material = new MeshStandardMaterial({ vertexColors: true, roughness: 1, map: mottledTexture() });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, auroraLight);
    shader.uniforms.uTrailColor = { value: new Color(trail.color) };
    shader.uniforms.uRutColor = { value: new Color(trail.rutColor) };
    shader.uniforms.uRockColor = { value: new Color(trail.climb?.rockColor ?? trail.color) };
    shader.uniforms.uHalfWidth = { value: trail.halfWidth };
    shader.uniforms.uSea = { value: terrain.seaLevel ?? 0 };
    shader.uniforms.uTime = skyLight.uTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec4 trail;
        varying vec4 vTrail;
        varying vec3 vGround;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vTrail = trail;
        vGround = (modelMatrix * vec4(position, 1.0)).xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform vec3 uTrailColor;
        uniform vec3 uRutColor;
        uniform float uHalfWidth;
        uniform sampler2D uAuroraMap;
        uniform float uSnowGlow;
        uniform float uIceGlow;
        uniform float uSea;
        uniform float uTime;
        varying vec4 vTrail;
        uniform vec3 uRockColor;
        varying vec3 vGround;
        ${auroraMapGlsl}
        float hash(vec2 p) {
          vec3 q = fract(vec3(p.xyx) * 0.1031);
          q += dot(q, q.yzx + 33.33);
          return fract((q.x + q.y) * q.z);
        }
        float smoothNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y);
        }
        /** Thin dark lines where a noise field crosses its middle. */
        float cracks(vec2 p, float width) {
          p += 1.6 * vec2(smoothNoise(p * 0.6), smoothNoise(p * 0.6 + 17.0));
          float n = abs(smoothNoise(p) - 0.5);
          return 1.0 - smoothstep(0.0, width, n);
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float iceAmount = 0.0;
        {
          float d = length(vec2(vTrail.x, max(vTrail.y, 0.0)));
          float wobble = 0.3 * sin(vGround.x * 0.9 + sin(vGround.z * 0.7) * 1.5)
                       + 0.2 * sin(vGround.z * 1.7 + vGround.x * 0.6);
          float dirt = 1.0 - smoothstep(uHalfWidth - 0.7, uHalfWidth + 0.5, d + wobble);
          float along = step(vTrail.y, 0.0);
          float middle = along * 0.55 * (1.0 - smoothstep(0.1, 0.55, abs(vTrail.x) + wobble * 0.6));
          float rut = along * exp(-pow((abs(vTrail.x + wobble * 0.12) - 0.95) / 0.34, 2.0));
          vec3 grain = texture2D(map, vMapUv * 2.0).rgb;
          vec3 soil = mix(uTrailColor, uRutColor, rut * 0.75) * grain;

          // Lake ice: dark and clear in the middle, with wind-blown snow patches.
          float range = distance(vGround, cameraPosition);
          float shore = vTrail.z + 0.12 * wobble;
          float drift = smoothNoise(vGround.xz * vec2(0.07, 0.035) + 8.0) * 0.65
                      + smoothNoise(vGround.xz * vec2(0.22, 0.1)) * 0.35;
          iceAmount = smoothstep(0.0, 0.35, shore) * (1.0 - smoothstep(0.56, 0.7, drift));
          float fine = 1.0 - smoothstep(20.0, 110.0, range);
          float crack = max(cracks(vGround.xz * 0.11, 0.012), fine * 0.6 * cracks(vGround.xz * 0.37 + 5.0, 0.016));
          vec3 ice = mix(vec3(0.028, 0.075, 0.125), vec3(0.09, 0.17, 0.24), smoothNoise(vGround.xz * 0.05));
          ice = mix(ice, vec3(0.42, 0.56, 0.7), crack * 0.55);
          diffuseColor.rgb = mix(diffuseColor.rgb, ice, iceAmount);
          diffuseColor.rgb = mix(diffuseColor.rgb, soil, dirt * (1.0 - middle));
          iceAmount *= 1.0 - dirt;
          ${trail.climb ? `
          // Bare rock in thin layers. The lines follow the height, so they show the shape of each ledge.
          float layer = vGround.y * 3.2 + smoothNoise(vGround.xz * 0.3) * 3.0;
          float band = smoothstep(0.0, 0.3, abs(fract(layer * 0.5) - 0.5) * 2.0);
          band *= 0.75 + 0.25 * smoothNoise(vGround.xz * 1.3);
          vec3 stone = uRockColor * (0.8 + 0.25 * band) * mix(vec3(1.0), grain, 0.6);
          float bare = smoothstep(0.3, 0.6, vTrail.w + (smoothNoise(vGround.xz * 0.7) - 0.5) * 0.5);
          diffuseColor.rgb = mix(diffuseColor.rgb, stone, bare);
          // Deep sand: pale, with wind ripples across it.
          float ripple = 0.5 + 0.5 * sin(vGround.z * 9.0 + vGround.x * 2.0 + smoothNoise(vGround.xz * 0.6) * 6.0);
          vec3 dune = uTrailColor * (0.98 + 0.14 * ripple * (1.0 - smoothstep(15.0, 60.0, range)));
          diffuseColor.rgb = mix(diffuseColor.rgb, dune, smoothstep(0.2, 0.7, -vTrail.w));` : ''}
          ${coast ? `
          // Layered rock on the cliffs, dark where wet, with surf breaking at the foot.
          float above = vGround.y - uSea;
          float cliff = 1.0 - smoothstep(3.0, 7.0, above - 4.0 + 2.0 * smoothNoise(vGround.xz * 0.1));
          float strata = 0.5 + 0.5 * sin(vGround.y * 2.3 + smoothNoise(vGround.xz * 0.15) * 5.0);
          diffuseColor.rgb *= mix(1.0, 0.78 + 0.3 * strata, cliff);
          diffuseColor.rgb *= mix(0.55, 1.0, smoothstep(0.3, 2.2, above));
          float swell = 0.9 + 0.7 * sin(uTime * 0.7 + smoothNoise(vGround.xz * 0.06) * 9.0) + smoothNoise(vGround.xz * 0.8 + uTime * 0.3);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.97, 0.97), 0.85 * (1.0 - smoothstep(swell - 0.5, swell + 0.1, above)));` : ''}
        }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.16, iceAmount);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        {
          // Light from the aurora: a soft wash on snow, a blurred mirror on ice.
          vec3 toEye = normalize(cameraPosition - vGround);
          vec3 up = inverseTransformDirection(normal, viewMatrix);
          vec3 flatUp = normalize(mix(up, vec3(0.0, 1.0, 0.0), iceAmount * 0.92));
          vec3 bounce = reflect(-toEye, flatUp);
          bounce.y = max(bounce.y, 0.03);
          float facing = pow(1.0 - clamp(dot(toEye, flatUp), 0.0, 1.0), 2.5);
          vec2 sky = auroraUv(normalize(bounce));
          vec3 wash = textureLod(uAuroraMap, auroraUv(normalize(up + vec3(0.0, 0.15, 0.55))), 6.0).rgb;
          vec3 sheen = textureLod(uAuroraMap, sky, 5.0).rgb;
          totalEmissiveRadiance += diffuseColor.rgb * (wash * 0.55 + sheen * 0.35 * facing) * uSnowGlow * (1.0 - iceAmount);
          vec3 mirror = textureLod(uAuroraMap, sky, 1.5).rgb * 0.7 + textureLod(uAuroraMap, sky, 4.0).rgb * 0.5;
          totalEmissiveRadiance += mirror * (0.22 + 0.78 * facing) * uIceGlow * iceAmount;
          ${snowy ? `
          // Glitter: a few grains catch the light, changing as the view moves.
          float near = 1.0 - smoothstep(9.0, 34.0, distance(vGround, cameraPosition));
          vec2 grainCell = floor(vGround.xz * 48.0);
          float glint = hash(grainCell + floor(dot(toEye, vec3(37.0, 11.0, 29.0))));
          totalEmissiveRadiance += vec3(0.75, 0.88, 1.0) * step(0.998, glint) * near * (1.0 - iceAmount) * 0.7;` : ''}
        }`);
  };
  material.customProgramCacheKey = () => `ground-${snowy}-${coast}-${!!trail.climb}`;
  return material;
}

/** Soft speckle, so flat ground still shows movement. */
function mottledTexture(): CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#f0f0f0';
  ctx.fillRect(0, 0, size, size);
  const random = seededRandom(3);
  for (let i = 0; i < 2600; i++) {
    const r = 1 + random() * 4;
    ctx.fillStyle = random() > 0.5 ? 'rgba(255,255,255,0.3)' : 'rgba(140,140,125,0.14)';
    ctx.beginPath();
    ctx.ellipse(random() * size, random() * size, r, r * 0.6, random() * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  const texture = new CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}
