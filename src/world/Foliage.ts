import {
  Color, DynamicDrawUsage, Group, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, Vector2, Vector3,
} from 'three';
import { lerp, smoothstep } from '../core/math';
import { cellSeed, seededRandom } from '../core/random';
import type { PlantConfig } from '../environments/types';
import { plantGeometry } from './plantGeometry';
import type { Terrain } from './Terrain';
import { CHUNK_SIZE } from './TerrainChunks';

/** How many chunks away each group reaches. */
const COVER_REACH = 1.6;
const DETAIL_REACH = 1.6;
const FAR_REACH = 8.5;
/** Extra chunks grown in advance. One diagonal step needs about 1.42. */
const AHEAD = 1.45;
/** Ground cover shrinks away between these distances, hiding where it stops. */
const COVER_FADE = new Vector2(75, 125);

export interface Solid { x: number; z: number; radius: number }

interface Patch {
  matrices: Float32Array;
  colors: Float32Array;
  count: number;
  solids: Solid[];
}

interface Species {
  plant: PlantConfig;
  index: number;
  cover: boolean;
  near: InstancedMesh;
  far: InstancedMesh | null;
  patches: Map<string, Patch>;
}

/** Instanced plants, placed by seed so the same world always grows the same way. */
export class Foliage {
  readonly group = new Group();
  private readonly species: Species[];
  /** Extra search distance for solids, set by the widest plant. */
  private readonly widest: number;
  private ahead: { s: Species; cx: number; cz: number }[] = [];
  private readonly uniforms = {
    uTime: { value: 0 },
    uWind: { value: 1 },
    uCar: { value: new Vector3() },
    uCoverFade: { value: COVER_FADE },
  };

  constructor(private readonly terrain: Terrain, private readonly density: number) {
    this.widest = Math.max(0, ...terrain.env.plants.map((p) => p.solid * p.scale[1]));
    this.species = terrain.env.plants.map((plant, index) => {
      const cover = plant.kind === 'grass' || plant.kind === 'flower';
      const near = this.createMesh(plant, true, cover, cover ? COVER_REACH : DETAIL_REACH);
      const far = cover ? null : this.createMesh(plant, false, false, FAR_REACH);
      near.castShadow = !cover;
      return { plant, index, cover, near, far, patches: new Map() };
    });
  }

  /** Call when the car enters a new chunk. */
  recenter(cx: number, cz: number): void {
    for (const s of this.species) {
      const reach = s.cover ? COVER_REACH : FAR_REACH;
      const r = Math.ceil(reach);
      let near = 0;
      let far = 0;
      for (let dx = -r; dx <= r; dx++) {
        for (let dz = -r; dz <= r; dz++) {
          const distance = Math.hypot(dx, dz);
          if (distance > reach) continue;
          const patch = this.patch(s, cx + dx, cz + dz);
          if (s.cover) near = copyPatch(s.near, patch, near, this.density);
          else if (distance <= DETAIL_REACH) near = copyPatch(s.near, patch, near);
          else if (s.far) far = copyPatch(s.far, patch, far);
        }
      }
      finishMesh(s.near, near);
      if (s.far) finishMesh(s.far, far);
      for (const key of s.patches.keys()) {
        const [px, pz] = key.split(',').map(Number);
        if (Math.hypot(px - cx, pz - cz) > reach + AHEAD + 1) s.patches.delete(key);
      }
    }
    this.queueAhead(cx, cz);
  }

  /** Grow the next ring of patches a little each frame, so entering a chunk is only a copy. */
  work(budgetMs: number): void {
    const end = performance.now() + budgetMs;
    while (this.ahead.length && performance.now() < end) {
      const { s, cx, cz } = this.ahead.pop()!;
      this.patch(s, cx, cz);
    }
  }

  private queueAhead(cx: number, cz: number): void {
    this.ahead = [];
    for (const s of this.species) {
      const reach = (s.cover ? COVER_REACH : FAR_REACH) + AHEAD;
      const r = Math.ceil(reach);
      for (let dx = -r; dx <= r; dx++) {
        for (let dz = -r; dz <= r; dz++) {
          if (Math.hypot(dx, dz) > reach || s.patches.has(`${cx + dx},${cz + dz}`)) continue;
          this.ahead.push({ s, cx: cx + dx, cz: cz + dz });
        }
      }
    }
  }

  update(time: number, car: Vector3): void {
    this.uniforms.uTime.value = time;
    this.uniforms.uWind.value = this.terrain.env.wind;
    this.uniforms.uCar.value.copy(car);
  }

  /** Trunks and rocks close to a point. */
  forEachSolid(x: number, z: number, margin: number, visit: (solid: Solid) => void): void {
    const reach = margin + this.widest;
    const x0 = Math.floor((x - reach) / CHUNK_SIZE);
    const x1 = Math.floor((x + reach) / CHUNK_SIZE);
    const z0 = Math.floor((z - reach) / CHUNK_SIZE);
    const z1 = Math.floor((z + reach) / CHUNK_SIZE);
    for (const s of this.species) {
      if (!s.plant.solid) continue;
      for (let cx = x0; cx <= x1; cx++) {
        for (let cz = z0; cz <= z1; cz++) s.patches.get(`${cx},${cz}`)?.solids.forEach(visit);
      }
    }
  }

  dispose(): void {
    for (const s of this.species) {
      for (const mesh of [s.near, s.far]) {
        if (!mesh) continue;
        mesh.geometry.dispose();
        (mesh.material as MeshStandardMaterial).dispose();
        mesh.dispose();
      }
    }
  }

  private patch(s: Species, cx: number, cz: number): Patch {
    const key = `${cx},${cz}`;
    let patch = s.patches.get(key);
    if (!patch) s.patches.set(key, (patch = this.grow(s, cx, cz)));
    return patch;
  }

  private grow({ plant, index }: Species, cx: number, cz: number): Patch {
    const { terrain } = this;
    const random = seededRandom(cellSeed(terrain.seed, cx, cz, index + 1));
    const matrices = new Float32Array(plant.density * 16);
    const colors = new Float32Array(plant.density * 3);
    const solids: Solid[] = [];
    const tints = plant.tints.map((t) => new Color(t));
    const color = new Color();
    const matrix = new Matrix4();
    const position = new Vector3();
    const rotation = new Quaternion();
    const scale = new Vector3();
    const groveSize = plant.kind === 'flower' ? 34 : 120;
    let count = 0;

    for (let i = 0; i < plant.density; i++) {
      const x = (cx + random()) * CHUNK_SIZE;
      const z = (cz + random()) * CHUNK_SIZE;
      const chance = random();
      const size = lerp(plant.scale[0], plant.scale[1], random() ** 1.5);
      const spin = random() * Math.PI * 2;
      const tint = tints[Math.floor(random() * tints.length)];
      const brightness = 0.9 + random() * 0.2;

      const grove = smoothstep(-0.1, 0.45, terrain.noise(x / groveSize + index * 31.4, z / groveSize));
      if (chance > lerp(1, grove, plant.clumping)) continue;
      const radius = plant.solid * size;
      if (terrain.trailDistance(x, z) < plant.trailGap + radius) continue;
      const clearing = terrain.clearingDistance(x, z);
      const tall = plant.solid || plant.kind === 'bush';
      if (clearing < (tall ? 27 + radius : 7)) continue;
      let height = terrain.heightAt(x, z);
      if (plant.kind === 'mesa') {
        // Wide enough to overhang a slope, so stand it on the lowest ground it covers.
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) height = Math.min(height, terrain.heightAt(x + dx * radius, z + dz * radius));
      }
      if (terrain.iceDepth(x, z) > -0.35) continue;
      const offshore = terrain.coastDistance(x, z);
      if (plant.where === 'sea' ? offshore < 22 || offshore > 190 : offshore > -4.5) continue;

      position.set(x, height - 0.06 * size, z);
      rotation.setFromAxisAngle(UP, spin);
      scale.set(size, size * (0.9 + chance * 0.25), size);
      matrix.compose(position, rotation, scale).toArray(matrices, count * 16);
      color.copy(tint).multiplyScalar(brightness).toArray(colors, count * 3);
      if (plant.solid) solids.push({ x, z, radius });
      count++;
    }
    return { matrices: matrices.slice(0, count * 16), colors: colors.slice(0, count * 3), count, solids };
  }

  private createMesh(plant: PlantConfig, detailed: boolean, cover: boolean, reach: number): InstancedMesh {
    const r = Math.ceil(reach);
    let chunks = 0;
    for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) if (Math.hypot(dx, dz) <= reach) chunks++;
    const material = this.createMaterial(plant.sway, cover, plant.solid);
    const mesh = new InstancedMesh(plantGeometry(plant.kind, detailed), material, plant.density * chunks);
    mesh.setColorAt(0, new Color());
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    mesh.instanceColor!.setUsage(DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    mesh.count = 0;
    this.group.add(mesh);
    return mesh;
  }

  /** Adds wind, distance fade for ground cover, and see-through trees in front of the car. */
  private createMaterial(sway: number, cover: boolean, solid: number): MeshStandardMaterial {
    const material = new MeshStandardMaterial({ vertexColors: true, roughness: 1 });
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms, { uSway: { value: sway }, uSolid: { value: solid } });
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>
          uniform float uTime;
          uniform float uWind;
          uniform float uSway;
          uniform float uSolid;
          uniform vec3 uCar;
          uniform vec2 uCoverFade;
          varying float vClear;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          {
            vec3 root = instanceMatrix[3].xyz;
            float gust = sin(uTime * 1.3 + root.x * 0.11 + root.z * 0.07)
                       + 0.5 * sin(uTime * 2.9 + root.x * 0.5 - root.z * 0.3);
            float bend = uWind * uSway * gust * (${cover ? '0.14 * position.y' : '0.0035 * position.y * position.y'});
            transformed.x += bend;
            transformed.z += bend * 0.4;
            vClear = 1.0;
            ${cover
              ? 'transformed *= 1.0 - smoothstep(uCoverFade.x, uCoverFade.y, distance(root.xz, uCar.xz));'
              : `vec2 toCar = uCar.xz - cameraPosition.xz;
                 float t = clamp(dot(root.xz - cameraPosition.xz, toCar) / max(dot(toCar, toCar), 0.01), 0.0, 1.0);
                 float gap = distance(root.xz, cameraPosition.xz + toCar * t);
                 vClear = mix(smoothstep(1.6, 4.2, gap - uSolid * length(instanceMatrix[0].xyz)), 1.0, smoothstep(0.8, 0.95, t));`}
          }`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
          varying float vClear;`)
        .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
          float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
          if (dither > vClear + 0.12) discard;`);
    };
    material.customProgramCacheKey = () => `plant-${cover}`;
    return material;
  }
}

const UP = new Vector3(0, 1, 0);

/** Plants are in random order, so drawing only the first share thins them evenly. */
function copyPatch(mesh: InstancedMesh, patch: Patch, at: number, share = 1): number {
  const count = Math.floor(patch.count * share);
  (mesh.instanceMatrix.array as Float32Array).set(patch.matrices.subarray(0, count * 16), at * 16);
  (mesh.instanceColor!.array as Float32Array).set(patch.colors.subarray(0, count * 3), at * 3);
  return at + count;
}

function finishMesh(mesh: InstancedMesh, count: number): void {
  mesh.count = count;
  for (const attribute of [mesh.instanceMatrix, mesh.instanceColor!]) {
    attribute.clearUpdateRanges();
    attribute.addUpdateRange(0, Math.max(count, 1) * attribute.itemSize);
    attribute.needsUpdate = true;
  }
}
