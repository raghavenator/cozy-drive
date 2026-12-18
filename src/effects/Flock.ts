import {
  BoxGeometry, BufferAttribute, BufferGeometry, Color, DoubleSide, DynamicDrawUsage, InstancedMesh, Matrix4,
  MeshStandardMaterial, Quaternion, Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { FlockConfig } from '../environments/types';
import type { Terrain } from '../world/Terrain';

interface Flyer { center: Vector3; radius: number; phase: number; pace: number; size: number; placed: boolean }

/** Butterflies near the car, or gulls circling over the sea. */
export class Flock {
  readonly mesh: InstancedMesh<BufferGeometry, MeshStandardMaterial>;
  private readonly flyers: Flyer[];
  private readonly time = { value: 0 };
  private readonly matrix = new Matrix4();
  private readonly position = new Vector3();
  private readonly next = new Vector3();
  private readonly rotation = new Quaternion();
  private readonly scale = new Vector3();
  private readonly gulls: boolean;

  constructor(config: FlockConfig, private readonly terrain: Terrain) {
    this.gulls = config.kind === 'gull';
    const material = new MeshStandardMaterial({ side: DoubleSide, roughness: 1, vertexColors: true });
    const flap = this.gulls
      // Mostly gliding, with a few slow beats now and then.
      ? '0.16 + 0.5 * sin(uTime * 5.0 + id) * smoothstep(0.2, 0.8, sin(uTime * 0.5 + id * 1.9))'
      : '0.45 + 0.95 * sin(uTime * 17.0 + id * 2.0)';
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.time;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          {
            float id = float(gl_InstanceID);
            float angle = ${flap};
            float reach = abs(transformed.x);
            transformed.y += reach * sin(angle);
            transformed.x *= cos(angle);
          }`);
    };
    material.customProgramCacheKey = () => `flock-${config.kind}`;
    this.mesh = new InstancedMesh(wings(this.gulls), material, config.count);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    const color = new Color();
    this.flyers = Array.from({ length: config.count }, (_, i) => {
      this.mesh.setColorAt(i, color.set(config.colors[i % config.colors.length]));
      return {
        center: new Vector3(), phase: Math.random() * 100, placed: false,
        radius: this.gulls ? 9 + Math.random() * 20 : 1.5 + Math.random() * 2.5,
        pace: this.gulls ? 0.22 + Math.random() * 0.2 : 0.5 + Math.random() * 0.5,
        size: this.gulls ? 0.9 + Math.random() * 0.4 : 0.75 + Math.random() * 0.5,
      };
    });
  }

  /** Butterflies go to sleep at night. Nobody flies in the rain but the gulls. */
  update(time: number, car: Vector3, awake: boolean): void {
    this.mesh.visible = awake || this.gulls;
    if (!this.mesh.visible) return;
    this.time.value = time;
    const range = this.gulls ? 230 : 44;
    this.flyers.forEach((f, i) => {
      if (!f.placed || Math.hypot(f.center.x - car.x, f.center.z - car.z) > range) this.place(f, car);
      this.pose(f, time, this.position);
      this.pose(f, time + 0.05, this.next);
      this.next.sub(this.position);
      this.rotation.setFromAxisAngle(UP, Math.atan2(this.next.x, this.next.z));
      this.matrix.compose(this.position, this.rotation, this.scale.setScalar(f.size));
      this.mesh.setMatrixAt(i, this.matrix);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.dispose();
    this.mesh.removeFromParent();
  }

  private place(f: Flyer, car: Vector3): void {
    const { terrain } = this;
    if (this.gulls) {
      const z = car.z + (f.placed ? 40 + Math.random() * 170 : Math.random() * 300 - 120);
      const { side } = terrain.env.terrain.coast!;
      f.center.set(terrain.fenceX(z) + side * (Math.random() * 55 - 5), terrain.seaLevel! + 24 + Math.random() * 16, z);
    } else {
      const angle = Math.random() * Math.PI * 2;
      const reach = f.placed ? 34 + Math.random() * 8 : 6 + Math.random() * 34;
      f.center.set(car.x + Math.sin(angle) * reach, 0, car.z + Math.cos(angle) * reach);
      f.center.y = terrain.heightAt(f.center.x, f.center.z) + 1.1;
    }
    f.placed = true;
  }

  private pose(f: Flyer, time: number, out: Vector3): void {
    const t = time * f.pace + f.phase;
    if (this.gulls) {
      out.set(Math.sin(t) * f.radius, Math.sin(t * 1.7) * 1.8, Math.cos(t) * f.radius * 0.8);
    } else {
      out.set(
        Math.sin(t) * f.radius + Math.sin(t * 3.1) * 0.6,
        0.4 * Math.sin(t * 2.3) + 0.12 * Math.sin(t * 13),
        Math.cos(t * 0.8) * f.radius + Math.cos(t * 2.7) * 0.6,
      );
    }
    out.add(f.center);
  }
}

const UP = new Vector3(0, 1, 0);

/** Two flat wings and a little body, nose toward +Z. */
function wings(gull: boolean): BufferGeometry {
  // Outline of the left wing from the body outward: x, z.
  const outline = gull
    ? [[0, 0.16], [0.55, 0.24], [1.15, -0.02], [0.55, -0.08], [0, -0.12]]
    : [[0, 0.02], [0.1, 0.17], [0.2, 0.12], [0.15, -0.02], [0.17, -0.12], [0.06, -0.15]];
  const position: number[] = [];
  const colors: number[] = [];
  for (const side of [1, -1]) {
    for (let i = 1; i < outline.length - 1; i++) {
      for (const [x, z] of [outline[0], outline[i], outline[i + 1]]) {
        position.push(x * side, 0, z);
        const shade = gull && x > 0.8 ? 0.35 : 1;
        colors.push(shade, shade, shade);
      }
    }
  }
  const flat = new BufferGeometry();
  flat.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  flat.setAttribute('normal', new BufferAttribute(new Float32Array(position.map((_, i) => (i % 3 === 1 ? 1 : 0))), 3));
  flat.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));

  const box = gull ? new BoxGeometry(0.16, 0.15, 0.62) : new BoxGeometry(0.025, 0.025, 0.2);
  const body = box.toNonIndexed();
  body.deleteAttribute('uv');
  const tone = gull ? 0.95 : 0.25;
  body.setAttribute('color', new BufferAttribute(new Float32Array(body.attributes.position.count * 3).fill(tone), 3));
  return mergeGeometries([flat, body]);
}
