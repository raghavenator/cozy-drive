import {
  BufferAttribute, BufferGeometry, Color, ConeGeometry, CylinderGeometry, IcosahedronGeometry, Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { seededRandom } from '../core/random';
import type { PlantKind } from '../environments/types';

/**
 * Low-poly plants. Vertex colours carry light-to-dark shading, and each
 * instance's tint multiplies them, so keep these near white.
 */
export function plantGeometry(kind: PlantKind, detailed: boolean): BufferGeometry {
  switch (kind) {
    case 'pine': return pine(detailed);
    case 'snowPine': return snowPine(detailed);
    case 'bareTree': return bareTree(detailed);
    case 'snowRock': return dustWithSnow(blob(0.85, 0.35, detailed ? 1 : 0, 0.3, 11));
    case 'roundTree': return roundTree(detailed);
    case 'maple': return broadTree(detailed, '#8a6a58', '#9c7a64');
    case 'blossomTree': return broadTree(detailed, '#7a5f5c', '#8f706a');
    case 'cactus': return cactus(detailed);
    case 'mesa': return mesa(detailed, 1.4, 1, 0.9, 1);
    case 'seaStack': return mesa(detailed, 0.85, 0.6, 0.42, 1.5);
    case 'bush': return blob(0.75, 0.55, detailed ? 1 : 0, 0.35, 5);
    case 'rock': return blob(0.85, 0.35, detailed ? 1 : 0, 0.3, 11);
    case 'grass': return grass();
    case 'flower': return flower();
  }
}

/** Flat shaded, with colour running from `bottom` to `top` brightness over its height. */
function shade(source: BufferGeometry, bottom: string, top: string): BufferGeometry {
  const geometry = source.index ? source.toNonIndexed() : source;
  geometry.computeVertexNormals();
  geometry.deleteAttribute('uv');
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox!;
  const pos = geometry.attributes.position;
  const a = new Color(bottom);
  const b = new Color(top);
  const c = new Color();
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    c.lerpColors(a, b, (pos.getY(i) - min.y) / Math.max(max.y - min.y, 0.001)).toArray(colors, i * 3);
  }
  geometry.setAttribute('color', new BufferAttribute(colors, 3));
  return geometry;
}

function pine(detailed: boolean): BufferGeometry {
  const sides = detailed ? 9 : 5;
  const parts = [shade(new CylinderGeometry(0.16, 0.24, 1.4, detailed ? 7 : 4, 1).translate(0, 0.6, 0), '#9c7b62', '#8a6b55')];
  const tiers = detailed ? [[1.9, 2.6, 2.2], [1.5, 2.3, 3.7], [1.05, 2, 5.1], [0.6, 1.5, 6.4]] : [[1.85, 4, 2.9], [1.2, 3.6, 5.3]];
  tiers.forEach(([radius, height, y], i) => {
    const cone = new ConeGeometry(radius, height, sides, 1, false).rotateY(i * 0.7).translate(0, y, 0);
    parts.push(shade(cone, '#b4c0b8', '#ffffff'));
  });
  return mergeGeometries(parts);
}

/** A pine with a thick cap of snow on every tier. */
function snowPine(detailed: boolean): BufferGeometry {
  const sides = detailed ? 9 : 6;
  const parts = [shade(new CylinderGeometry(0.16, 0.24, 1.4, detailed ? 7 : 4, 1).translate(0, 0.6, 0), '#6d5a52', '#7a655a')];
  const tiers = detailed
    ? [[1.9, 2.6, 2.2], [1.5, 2.3, 3.7], [1.05, 2, 5.1], [0.6, 1.5, 6.4]]
    : [[1.85, 4, 2.9], [1.2, 3.6, 5.3]];
  tiers.forEach(([radius, height, y], i) => {
    parts.push(shade(new ConeGeometry(radius, height, sides).rotateY(i * 0.7).translate(0, y, 0), '#35545a', '#4c7470'));
    // The same cone, shorter and a little wider, sitting on the boughs.
    const share = 0.66;
    const cap = new ConeGeometry(radius * share + 0.07, height * share, sides, 1, true).rotateY(i * 0.7)
      .translate(0, y + height * (1 - share) * 0.5 + 0.07, 0);
    parts.push(shade(cap, '#dfe9f8', '#ffffff'));
  });
  return mergeGeometries(parts);
}

function bareTree(detailed: boolean): BufferGeometry {
  const parts = [shade(new CylinderGeometry(0.05, 0.17, 4.4, detailed ? 6 : 4, 1).translate(0, 2.1, 0), '#9a949a', '#e8e6ec')];
  const branches = detailed ? 8 : 4;
  for (let i = 0; i < branches; i++) {
    const length = 1.5 - i * (0.9 / branches);
    const branch = new CylinderGeometry(0.015, 0.05, length, 4, 1).translate(0, length / 2, 0)
      .rotateZ(0.85).rotateY(i * 2.4).translate(0, 1.7 + (i / branches) * 2.4, 0);
    parts.push(shade(branch, '#8d8790', '#eef0f6'));
  }
  return mergeGeometries(parts);
}

/** White on faces that look up. */
function dustWithSnow(geometry: BufferGeometry): BufferGeometry {
  const { normal, color } = geometry.attributes;
  for (let i = 0; i < normal.count; i++) if (normal.getY(i) > 0.45) color.setXYZ(i, 1.25, 1.3, 1.4);
  return geometry;
}

function roundTree(detailed: boolean): BufferGeometry {
  const detail = detailed ? 1 : 0;
  const parts = [shade(new CylinderGeometry(0.14, 0.24, 2.4, detailed ? 7 : 4, 1).translate(0, 1.1, 0), '#9c7b62', '#8a6b55')];
  const puffs = detailed
    ? [[0, 3.6, 0, 1.6], [0.95, 3, 0.4, 1.1], [-0.8, 3.1, -0.55, 1.15], [0.1, 4.6, -0.2, 1.1]]
    : [[0, 3.7, 0, 1.95]];
  puffs.forEach(([x, y, z, r], i) => {
    const puff = wobble(new IcosahedronGeometry(r, detail), 0.13, i + 1).translate(x, y, z);
    parts.push(shade(puff, '#b9b9ac', '#ffffff'));
  });
  return mergeGeometries(parts);
}

/** A spreading crown on a forked trunk. */
function broadTree(detailed: boolean, trunkLow: string, trunkHigh: string): BufferGeometry {
  const parts = [shade(new CylinderGeometry(0.13, 0.26, 2.5, detailed ? 7 : 4, 1).translate(0, 1.1, 0), trunkLow, trunkHigh)];
  if (detailed) {
    for (const [lean, turn] of [[0.7, 0.4], [0.75, 2.5], [0.6, 4.5]]) {
      const limb = new CylinderGeometry(0.06, 0.12, 1.7, 5, 1).translate(0, 0.8, 0).rotateZ(lean).rotateY(turn).translate(0, 2, 0);
      parts.push(shade(limb, trunkLow, trunkHigh));
    }
  }
  const puffs = detailed
    ? [[0, 4.5, 0, 1.45], [1.35, 3.6, 0.3, 1.15], [-1.1, 3.7, 0.85, 1.2], [-0.5, 3.5, -1.25, 1.15], [0.75, 3.9, -0.9, 1], [0.5, 3.5, 1.25, 1]]
    : [[0, 4.1, 0, 1.9], [0.7, 3.4, 0.5, 1.5]];
  puffs.forEach(([x, y, z, r], i) => {
    const puff = wobble(new IcosahedronGeometry(r, detailed ? 1 : 0), 0.15, i + 21).scale(1, 0.82, 1).translate(x, y, z);
    parts.push(shade(puff, '#b5a5a2', '#ffffff'));
  });
  return mergeGeometries(parts);
}

/** A saguaro with two raised arms. */
function cactus(detailed: boolean): BufferGeometry {
  const sides = detailed ? 9 : 5;
  const stem = (radius: number, height: number, x: number, y: number) => {
    const body = new CylinderGeometry(radius * 0.92, radius, height, sides, 1).translate(x, y + height / 2, 0);
    const cap = new ConeGeometry(radius * 0.92, radius * 0.9, sides, 1).translate(x, y + height + radius * 0.45, 0);
    return [shade(body, '#c2c9b4', '#ffffff'), shade(cap, '#f4f6e8', '#ffffff')];
  };
  const elbow = (length: number, x: number, y: number) =>
    shade(new CylinderGeometry(0.17, 0.17, length, sides, 1).rotateZ(Math.PI / 2).translate(x, y, 0), '#c8cfba', '#e8ecd8');
  return mergeGeometries([
    ...stem(0.32, 3.6, 0, -0.2), elbow(0.8, 0.5, 1.6), ...stem(0.19, 1.2, 0.85, 1.5),
    elbow(0.7, -0.45, 2.1), ...stem(0.17, 0.8, -0.75, 2),
  ]);
}

/** A flat-topped rock tower with layered colours: sloping rubble at the foot, then a steep wall. */
function mesa(detailed: boolean, foot: number, base: number, top: number, height: number): BufferGeometry {
  const sides = detailed ? 17 : 10;
  const rings = [
    [-0.45, foot + 0.25], [0, foot], [0.3 * height, base], [0.34 * height, base * 0.97], [0.55 * height, base * 0.95],
    [0.58 * height, base * 0.89], [0.82 * height, (base + top) / 2 - 0.02], [0.85 * height, top], [height, top * 0.97],
  ];
  const bands = ['#d6cbc4', '#e4d9d0', '#f2e8de', '#c4b6ae', '#e8dcd2', '#ffffff', '#d4c6bc', '#f4eadf', '#fff8f0'];
  const random = seededRandom(64);
  const bumps = Array.from({ length: sides }, () => 0.84 + random() * 0.32);
  const point = (ring: number, i: number): [number, number, number] => {
    const [y, r] = rings[ring];
    const a = ((i % sides) / sides) * Math.PI * 2;
    const radius = r * bumps[i % sides];
    return [Math.cos(a) * radius, y, Math.sin(a) * radius * 0.86];
  };
  const position: number[] = [];
  const colors: number[] = [];
  const color = new Color();
  const triangle = (a: number[], b: number[], c: number[], band: string) => {
    position.push(...a, ...b, ...c);
    color.set(band);
    for (let k = 0; k < 3; k++) colors.push(color.r, color.g, color.b);
  };
  for (let ring = 0; ring < rings.length - 1; ring++) {
    for (let i = 0; i < sides; i++) {
      const [a, b, c, d] = [point(ring, i), point(ring, i + 1), point(ring + 1, i), point(ring + 1, i + 1)];
      triangle(a, c, b, bands[ring]);
      triangle(b, c, d, bands[ring]);
    }
  }
  const last = rings.length - 1;
  for (let i = 0; i < sides; i++) triangle([0, rings[last][0] + 0.02, 0], point(last, i + 1), point(last, i), bands[last]);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
  geometry.computeVertexNormals();
  return geometry;
}

function blob(radius: number, squash: number, detail: number, rough: number, seed: number): BufferGeometry {
  const shape = wobble(new IcosahedronGeometry(radius, detail), rough, seed);
  return shade(shape.scale(1, squash / 0.5, 0.85).translate(0, squash * 0.45, 0), '#b4b0aa', '#ffffff');
}

/** Pushes matching vertices by the same random amount, so faces stay joined. */
function wobble(geometry: BufferGeometry, amount: number, seed: number): BufferGeometry {
  const pos = geometry.attributes.position;
  const random = seededRandom(seed);
  const pushes = new Map<string, number>();
  const v = new Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const key = `${v.x.toFixed(2)},${v.y.toFixed(2)},${v.z.toFixed(2)}`;
    if (!pushes.has(key)) pushes.set(key, 1 + (random() - 0.5) * 2 * amount);
    v.multiplyScalar(pushes.get(key)!);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  return geometry;
}

function grass(): BufferGeometry {
  const blades = new BladeBuilder();
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + (i % 2) * 0.4;
    blades.blade(Math.cos(a), Math.sin(a), 0.05, 0.03, 0.1 + (i % 3) * 0.05, 0.24 + (i % 2) * 0.13);
  }
  return blades.build('#c9c9b4', '#ffffff');
}

function flower(): BufferGeometry {
  const stem = new BladeBuilder();
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    stem.blade(Math.cos(a), Math.sin(a), 0.01, 0.015, 0.01, 0.34);
  }
  const petals = new ConeGeometry(0.13, 0.045, 6, 1, true).translate(0, 0.35, 0);
  const heart = new IcosahedronGeometry(0.04, 0).translate(0, 0.375, 0);
  return mergeGeometries([stem.build('#8c9c78', '#a5b488'), shade(petals, '#ececec', '#ffffff'), shade(heart, '#ffe0a0', '#ffe9b8')]);
}

class BladeBuilder {
  private readonly vertices: number[] = [];

  /** A thin triangle leaning outward. Both windings, so it shows from either side. */
  blade(cos: number, sin: number, offset: number, halfWidth: number, lean: number, height: number): void {
    const x = cos * offset;
    const z = sin * offset;
    const px = -sin * halfWidth;
    const pz = cos * halfWidth;
    const tip = [cos * (offset + lean), height, sin * (offset + lean)];
    this.vertices.push(x - px, 0, z - pz, x + px, 0, z + pz, ...tip);
    this.vertices.push(x + px, 0, z + pz, x - px, 0, z - pz, ...tip);
  }

  build(bottom: string, top: string): BufferGeometry {
    const geometry = new BufferGeometry();
    const count = this.vertices.length / 3;
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(this.vertices), 3));
    const shaded = shade(geometry, bottom, top);
    // Upward normals light the blades like the ground beneath them.
    const normals = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) normals[i * 3 + 1] = 1;
    shaded.setAttribute('normal', new BufferAttribute(normals, 3));
    return shaded;
  }
}
