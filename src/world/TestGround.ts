import {
  BufferAttribute, BufferGeometry, CanvasTexture, CircleGeometry, Color, Group, InstancedMesh, Matrix4, Mesh,
  MeshStandardMaterial, PlaneGeometry, Quaternion, RepeatWrapping, RingGeometry, SRGBColorSpace, Vector3,
} from 'three';
import type { SurfaceId } from '../config/surfaces';
import { testGroundConfig } from '../config/testGround';
import { lerp, smoothstep } from '../core/math';
import { HeightGround } from './HeightGround';

const SIZE = 1200;
const ICE = { x: -95, z: 30, r: 34 };
const SKIDPAD = { x: 95, z: -20, r: 26 };
const gauss = (dx: number, dz: number, r: number) => Math.exp(-(dx * dx + dz * dz) / (r * r));
/** 1 inside a rectangle, easing to 0 over `edge` metres outside it. */
const strip = (x: number, z: number, x0: number, x1: number, z0: number, z1: number, edge: number) =>
  smoothstep(x0 - edge, x0, x) * (1 - smoothstep(x1, x1 + edge, x)) *
  smoothstep(z0 - edge, z0, z) * (1 - smoothstep(z1, z1 + edge, z));

function heightAt(x: number, z: number): number {
  let h = 0;
  // Ripples: short bumps for testing the suspension.
  h += 0.07 * (1 - Math.cos((z - 40) * 1.25)) * strip(x, z, 24, 36, 40, 110, 4);
  // Whoops: long swells for testing the float.
  h += 0.45 * (1 - Math.cos((z - 40) * 0.36)) * strip(x, z, -38, -24, 40, 127, 6);
  // Mounds to hop over.
  h += 1.5 * gauss(x, z - 130, 15);
  h += 2.6 * gauss(x - 10, z + 110, 24);

  // Rolling hills around the flat middle.
  const r = Math.hypot(x, z);
  const hills = smoothstep(170, 330, r);
  if (hills > 0) {
    const roll = Math.sin(x * 0.021 + 1.3) * Math.cos(z * 0.018) * 6 + Math.sin(x * 0.047 - z * 0.039) * 2.2;
    h += hills * (7 + roll) + smoothstep(330, 600, r) * 34;
  }
  return h;
}

const surfaceAt = (x: number, z: number): SurfaceId => {
  if (Math.hypot(x - ICE.x, z - ICE.z) < ICE.r) return 'ice';
  if (Math.hypot(x - SKIDPAD.x, z - SKIDPAD.z) < SKIDPAD.r + 4) return 'gravel';
  return 'grass';
};

/** Phase 1 playground. Replaced by procedural terrain in Phase 2. */
export class TestGround {
  readonly group = new Group();
  readonly ground = new HeightGround(heightAt, surfaceAt);
  /** Past this distance from the centre, the car is brought home. */
  readonly radius = 560;

  constructor() {
    this.buildTerrain();
    this.buildMarkings();
    this.buildTufts();
  }

  private buildTerrain(): void {
    const geometry = new PlaneGeometry(SIZE, SIZE, 480, 480).rotateX(-Math.PI / 2);
    const pos = geometry.attributes.position as BufferAttribute;
    // Pack vertices tightly near the middle, where the small bumps are.
    for (let i = 0; i < pos.count; i++) {
      const x = spread(pos.getX(i));
      const z = spread(pos.getZ(i));
      pos.setXYZ(i, x, heightAt(x, z), z);
    }
    const low = new Color('#a9b487');
    const high = new Color('#d3c498');
    const color = new Color();
    const colors = new Float32Array(pos.count * 3);
    const uv = geometry.attributes.uv as BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const patch = 0.5 + 0.25 * Math.sin(x * 0.031 + z * 0.017) + 0.25 * Math.sin(z * 0.043 - x * 0.023);
      color.lerpColors(low, high, patch * 0.6 + smoothstep(5, 35, pos.getY(i)) * 0.4).toArray(colors, i * 3);
      uv.setXY(i, x / 20, z / 20);
    }
    geometry.setAttribute('color', new BufferAttribute(colors, 3));
    geometry.computeVertexNormals();
    const mesh = new Mesh(geometry, new MeshStandardMaterial({ vertexColors: true, roughness: 1, map: groundTexture() }));
    mesh.receiveShadow = true;
    this.group.add(mesh);
  }

  private buildMarkings(): void {
    const paint = (geometry: BufferGeometry, color: string, x: number, z: number, opacity = 1, roughness = 0.95) => {
      const material = new MeshStandardMaterial({
        color, roughness, transparent: opacity < 1, opacity,
        polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      });
      const mesh = new Mesh(geometry.rotateX(-Math.PI / 2), material);
      mesh.position.set(x, 0.015, z);
      mesh.receiveShadow = true;
      this.group.add(mesh);
    };
    paint(new CircleGeometry(ICE.r, 64), '#cfe4ea', ICE.x, ICE.z, 0.92, 0.25);
    paint(new CircleGeometry(SKIDPAD.r + 4, 64), '#c2a987', SKIDPAD.x, SKIDPAD.z);
    paint(new RingGeometry(13.6, 14, 64), '#f6ead2', SKIDPAD.x, SKIDPAD.z);
    paint(new RingGeometry(SKIDPAD.r - 0.2, SKIDPAD.r + 0.2, 96), '#f6ead2', SKIDPAD.x, SKIDPAD.z);
    // Slalom dots and a start line
    for (let i = 0; i < 8; i++) paint(new CircleGeometry(1, 24), i % 2 ? '#e9a66f' : '#f6ead2', 65, 30 + i * 17);
    paint(new PlaneGeometry(6, 0.5), '#f6ead2', 0, 4);
  }

  private buildTufts(): void {
    const geometry = tuftGeometry();
    const count = testGroundConfig.grassTufts;
    const mesh = new InstancedMesh(geometry, new MeshStandardMaterial({ roughness: 1 }), count);
    const random = mulberry32(7);
    const matrix = new Matrix4();
    const position = new Vector3();
    const rotation = new Quaternion();
    const scale = new Vector3();
    const up = new Vector3(0, 1, 0);
    const tints = ['#93a473', '#a9b07c', '#86996c', '#cbb88a'].map((c) => new Color(c));
    for (let i = 0; i < count;) {
      const radius = 6 + Math.pow(random(), 0.7) * 320;
      const angle = random() * Math.PI * 2;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      if (surfaceAt(x, z) !== 'grass' || (Math.abs(x) < 4 && z > 0)) continue;
      const s = lerp(0.6, 1.5, random());
      position.set(x, heightAt(x, z) - 0.03, z);
      matrix.compose(position, rotation.setFromAxisAngle(up, random() * 6.28), scale.set(s, s * lerp(0.7, 1.2, random()), s));
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, tints[Math.floor(random() * tints.length)]);
      i++;
    }
    mesh.receiveShadow = true;
    this.group.add(mesh);
  }
}

/** Remaps an even grid to about 1 m cells in the middle and wider ones at the rim. */
function spread(v: number): number {
  const t = Math.abs(v) / (SIZE / 2);
  return Math.sign(v) * (SIZE / 2) * (0.4 * t + 0.6 * t * t * t);
}

/** Soft mottling with a faint 10 m grid, so speed is easy to read. */
function groundTexture(): CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#f2f2f2';
  ctx.fillRect(0, 0, size, size);
  const random = mulberry32(3);
  for (let i = 0; i < 2600; i++) {
    const r = 1 + random() * 4;
    ctx.fillStyle = random() > 0.5 ? 'rgba(255,255,255,0.25)' : 'rgba(150,150,130,0.13)';
    ctx.beginPath();
    ctx.ellipse(random() * size, random() * size, r, r * 0.6, random() * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.lineWidth = 2;
  ctx.strokeRect(0, 0, size / 2, size / 2);
  ctx.strokeRect(size / 2, size / 2, size / 2, size / 2);
  const texture = new CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

function tuftGeometry(): BufferGeometry {
  const vertices: number[] = [];
  const normals: number[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + (i % 2) * 0.4;
    const lean = 0.1 + (i % 3) * 0.05;
    const height = 0.24 + (i % 2) * 0.13;
    const cx = Math.cos(a) * 0.05;
    const cz = Math.sin(a) * 0.05;
    const px = -Math.sin(a) * 0.03;
    const pz = Math.cos(a) * 0.03;
    const tip = [Math.cos(a) * (0.05 + lean), height, Math.sin(a) * (0.05 + lean)];
    // Both windings, so blades show from either side.
    vertices.push(cx - px, 0, cz - pz, cx + px, 0, cz + pz, ...tip);
    vertices.push(cx + px, 0, cz + pz, cx - px, 0, cz - pz, ...tip);
    for (let k = 0; k < 6; k++) normals.push(0, 1, 0);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(vertices), 3));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
  return geometry;
}

/** Small seeded random generator, so the layout is the same every load. */
function mulberry32(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
