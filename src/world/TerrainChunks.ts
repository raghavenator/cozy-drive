import {
  BufferAttribute, BufferGeometry, CanvasTexture, Color, Group, Mesh, MeshStandardMaterial,
  RepeatWrapping, Sphere, SRGBColorSpace, Vector3,
} from 'three';
import { clamp, smoothstep } from '../core/math';
import { seededRandom } from '../core/random';
import type { RouteSample } from './Route';
import type { Terrain } from './Terrain';

export const CHUNK_SIZE = 96;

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
  private readonly indices = LODS.map(({ cells }) => gridIndex(cells + 2));
  private readonly material: MeshStandardMaterial;
  private readonly sample: RouteSample = { side: 0, past: 0 };

  constructor(private readonly terrain: Terrain) {
    this.material = groundMaterial(terrain);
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
    const { cells } = LODS[lod];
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
    const trail = new Float32Array(count * 2);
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
        color.lerpColors(low, high, clamp(patch + h * 0.008, 0, 1));
        color.lerp(steep, smoothstep(0.1, 0.26, 1 - n.y)).toArray(colors, k * 3);

        uv[k * 2] = wx / 20;
        uv[k * 2 + 1] = wz / 20;
        terrain.route.sample(wx, wz, this.sample);
        trail[k * 2] = this.sample.side;
        trail[k * 2 + 1] = this.sample.past;
      }
    }

    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(position, 3));
    geometry.setAttribute('normal', new BufferAttribute(normal, 3));
    geometry.setAttribute('color', new BufferAttribute(colors, 3));
    geometry.setAttribute('uv', new BufferAttribute(uv, 2));
    geometry.setAttribute('trail', new BufferAttribute(trail, 2));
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

/** Vertex-coloured ground. The trail is drawn per pixel, so it stays crisp on coarse chunks. */
function groundMaterial(terrain: Terrain): MeshStandardMaterial {
  const { trail } = terrain.env;
  const material = new MeshStandardMaterial({ vertexColors: true, roughness: 1, map: mottledTexture() });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTrailColor = { value: new Color(trail.color) };
    shader.uniforms.uRutColor = { value: new Color(trail.rutColor) };
    shader.uniforms.uHalfWidth = { value: trail.halfWidth };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec2 trail;
        varying vec2 vTrail;
        varying vec2 vGround;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vTrail = trail;
        vGround = (modelMatrix * vec4(position, 1.0)).xz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform vec3 uTrailColor;
        uniform vec3 uRutColor;
        uniform float uHalfWidth;
        varying vec2 vTrail;
        varying vec2 vGround;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          float d = length(vec2(vTrail.x, max(vTrail.y, 0.0)));
          float wobble = 0.3 * sin(vGround.x * 0.9 + sin(vGround.y * 0.7) * 1.5)
                       + 0.2 * sin(vGround.y * 1.7 + vGround.x * 0.6);
          float dirt = 1.0 - smoothstep(uHalfWidth - 0.7, uHalfWidth + 0.5, d + wobble);
          float along = step(vTrail.y, 0.0);
          float middle = along * 0.55 * (1.0 - smoothstep(0.1, 0.55, abs(vTrail.x) + wobble * 0.6));
          float rut = along * exp(-pow((abs(vTrail.x + wobble * 0.12) - 0.95) / 0.34, 2.0));
          vec3 grain = texture2D(map, vMapUv * 2.0).rgb;
          vec3 soil = mix(uTrailColor, uRutColor, rut * 0.75) * grain;
          diffuseColor.rgb = mix(diffuseColor.rgb, soil, dirt * (1.0 - middle));
        }`);
  };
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
