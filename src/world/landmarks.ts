import {
  AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, ConeGeometry, CylinderGeometry, DoubleSide, ExtrudeGeometry,
  Group, IcosahedronGeometry, Mesh, MeshBasicMaterial, MeshStandardMaterial, PointLight, Quaternion, Shape, SphereGeometry,
  TorusGeometry, Vector3,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { seededRandom } from '../core/random';
import type { EnvironmentConfig } from '../environments/types';
import type { Solid } from './Foliage';

export interface Landmark {
  group: Group;
  /** Solid circles, relative to the landmark's origin. */
  solids: Solid[];
  /** How far the arrival camera pulls back. 1 suits something about 16 m tall. */
  view?: number;
  update(time: number): void;
}

const material = (color: string, extra: object = {}) =>
  new MeshStandardMaterial({ color, roughness: 0.9, flatShading: true, ...extra });

function builder(group: Group) {
  const add = (geometry: BufferGeometry, mat: MeshStandardMaterial, x = 0, y = 0, z = 0) => {
    const mesh = new Mesh(geometry, mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };
  /** A beam between two points. */
  const beam = (a: Vector3, b: Vector3, thickness: number, mat: MeshStandardMaterial) => {
    const mesh = add(new BoxGeometry(thickness, a.distanceTo(b), thickness), mat);
    mesh.position.copy(a).add(b).multiplyScalar(0.5);
    mesh.quaternion.copy(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), b.clone().sub(a).normalize()));
    return mesh;
  };
  return { add, beam };
}

const warmGlass = () => material('#ffdf9e', { emissive: '#ffb757', emissiveIntensity: 0.9 });

const SNOW = '#e9f0fb';

/** Point A: a small log cabin. The front door faces +X. */
function createCabin(roofColor: string): Landmark {
  const group = new Group();
  const { add, beam } = builder(group);
  const logs = material('#b98a63');
  const darkLogs = material('#946a4c');
  const roof = material(roofColor);
  const stone = material('#b0a79b');
  const cream = material('#f4e6cd');

  add(new BoxGeometry(5.4, 0.5, 6.8), stone, 0, 0.1, 0);
  for (let i = 0; i < 7; i++) {
    const y = 0.5 + i * 0.36;
    for (const side of [1, -1]) {
      add(new CylinderGeometry(0.2, 0.2, 6.4, 8).rotateX(Math.PI / 2), i % 2 ? logs : darkLogs, side * 2, y, 0);
      add(new CylinderGeometry(0.2, 0.2, 4.6, 8).rotateZ(Math.PI / 2), i % 2 ? darkLogs : logs, 0, y + 0.1, side * 2.8);
    }
  }
  const gable = new Shape();
  gable.moveTo(-2.1, 0).lineTo(2.1, 0).lineTo(0, 1.75);
  add(new ExtrudeGeometry(gable, { depth: 5.5, bevelEnabled: false }), logs, 0, 2.95, -2.75);
  for (const side of [1, -1]) {
    const slope = add(new BoxGeometry(3.25, 0.16, 7.2), roof, side * 1.32, 3.85, 0);
    slope.rotation.z = side * -0.695;
  }
  add(new BoxGeometry(0.8, 2.6, 0.8), stone, -0.9, 4.3, -1.7);

  add(new BoxGeometry(0.1, 1.95, 1), darkLogs, 2.2, 1.35, 0.2);
  add(new IcosahedronGeometry(0.06, 0), cream, 2.28, 1.3, 0.55);
  for (const z of [-1.7, 1.9]) {
    add(new BoxGeometry(0.12, 1.05, 1.15), cream, 2.2, 1.75, z);
    add(new BoxGeometry(0.14, 0.85, 0.95), warmGlass(), 2.21, 1.75, z);
  }
  const smoke = Array.from({ length: 6 }, () => {
    const puff = add(new SphereGeometry(0.42, 14, 10), material('#cdd6e6', { transparent: true, depthWrite: false, flatShading: false }));
    puff.castShadow = puff.receiveShadow = false;
    return puff;
  });
  const lamp = new PointLight('#ffbe73', 14, 15, 1.6);
  lamp.position.set(3.4, 2.3, 0.2);
  group.add(lamp);

  // Porch
  add(new BoxGeometry(1.9, 0.18, 6), logs, 3.3, 0.28, 0);
  for (const z of [-2.7, 2.7]) beam(new Vector3(4.05, 0.3, z), new Vector3(4.05, 2.65, z), 0.16, darkLogs);
  add(new BoxGeometry(2.4, 0.12, 6.3), roof, 3.3, 2.75, 0).rotation.z = -0.12;
  add(new BoxGeometry(0.55, 0.14, 1.5), darkLogs, 2.75, 0.75, -1.6);

  return {
    group,
    solids: [-2, 0, 2].map((z) => ({ x: 0.4, z, radius: 2.5 })),
    update(time) {
      smoke.forEach((puff, i) => {
        const age = (time * 0.11 + i / smoke.length) % 1;
        puff.position.set(-0.9 + age * age * 2.6 + Math.sin(time * 0.6 + i) * 0.15, 5.7 + age * 5.2, -1.7 + age * 0.8);
        puff.scale.setScalar(0.45 + age * 2);
        puff.material.opacity = 0.13 * Math.sin(Math.PI * Math.min(age * 1.15, 1));
      });
    },
  };
}

/** Point B: a tall fire lookout with lit windows and a campfire beside it. */
function createLookout(snowy: boolean): Landmark {
  const group = new Group();
  const { add, beam } = builder(group);
  const wood = material('#a87b58');
  const darkWood = material('#86604a');
  const roof = material('#c8684c');
  const roofTop = snowy ? material(SNOW) : roof;
  const cream = material('#f4e6cd');
  const top = 13;
  const foot = 2.7;
  const head = 1.8;

  const corners = [[1, 1], [1, -1], [-1, -1], [-1, 1]];
  const at = ([x, z]: number[], y: number) => {
    const w = foot + (head - foot) * (y / top);
    return new Vector3(x * w, y, z * w);
  };
  corners.forEach((corner, i) => {
    const next = corners[(i + 1) % 4];
    beam(at(corner, -0.6), at(corner, top), 0.34, wood);
    for (let level = 0; level < 3; level++) {
      const y0 = 0.4 + level * 4.2;
      beam(at(corner, y0), at(next, y0 + 4), 0.16, darkWood);
      beam(at(next, y0), at(corner, y0 + 4), 0.16, darkWood);
      beam(at(corner, y0 + 4.1), at(next, y0 + 4.1), 0.2, wood);
    }
  });

  add(new BoxGeometry(6, 0.3, 6), wood, 0, top, 0);
  for (const side of [1, -1]) {
    for (const y of [0.55, 1.05]) {
      add(new BoxGeometry(6, 0.1, 0.1), cream, 0, top + y, side * 2.9);
      add(new BoxGeometry(0.1, 0.1, 6), cream, side * 2.9, top + y, 0);
    }
  }
  for (const [x, z] of corners) add(new BoxGeometry(0.14, 1.15, 0.14), cream, x * 2.9, top + 0.6, z * 2.9);
  add(new BoxGeometry(3.9, 1.1, 3.9), cream, 0, top + 0.7, 0);
  add(new BoxGeometry(3.75, 1.3, 3.75), warmGlass(), 0, top + 1.8, 0);
  for (const [x, z] of corners) add(new BoxGeometry(0.22, 1.4, 0.22), cream, x * 1.85, top + 1.85, z * 1.85);
  for (const a of [0, 1, 2, 3]) {
    add(new BoxGeometry(0.12, 1.3, 0.12), cream, a < 2 ? (a ? 1.88 : -1.88) : 0, top + 1.8, a < 2 ? 0 : (a === 2 ? 1.88 : -1.88));
  }
  add(new ConeGeometry(4, 1.9, 4).rotateY(Math.PI / 4), roofTop, 0, top + 3.4, 0);
  add(new CylinderGeometry(0.05, 0.05, 1.8, 6), cream, 0, top + 5, 0);
  const flag = add(new BoxGeometry(1.1, 0.55, 0.04).translate(0.55, 0, 0), roof, 0, top + 5.55, 0);

  const campfire = addCampfire(group, -6.5, -5);

  return {
    group,
    solids: [{ x: 0, z: 0, radius: 3.4 }, campfire.solid],
    update(time) {
      campfire.update(time);
      flag.rotation.y = 0.4 + 0.25 * Math.sin(time * 1.7);
    },
  };
}

/** A ring of stones, log seats and a flickering fire. */
function addCampfire(group: Group, x: number, z: number): { solid: Solid; update(time: number): void } {
  const { add } = builder(group);
  const wood = material('#a87b58');
  const darkWood = material('#86604a');
  const fire = new Vector3(x, 0, z);
  const stone = material('#b0a79b');
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    add(new IcosahedronGeometry(0.24, 0), stone, fire.x + Math.cos(a) * 0.85, 0.1, fire.z + Math.sin(a) * 0.85);
  }
  for (let i = 0; i < 3; i++) {
    add(new CylinderGeometry(0.09, 0.09, 1.2, 6).rotateZ(1.2).rotateY(i * 2.1), darkWood, fire.x, 0.25, fire.z);
  }
  for (const a of [0.6, 2.4, 4.6]) {
    add(new CylinderGeometry(0.26, 0.26, 1.7, 8).rotateZ(Math.PI / 2).rotateY(-a + Math.PI / 2), wood,
      fire.x + Math.cos(a) * 2.3, 0.24, fire.z + Math.sin(a) * 2.3);
  }
  const flames = [['#ff8433', 0.42, 1.15], ['#ffc04d', 0.25, 0.8]].map(([color, radius, height]) => {
    const flame = add(
      new ConeGeometry(radius as number, height as number, 7).translate(0, (height as number) / 2, 0),
      material(color as string, { emissive: color as string, emissiveIntensity: 0.7 }), fire.x, 0.15, fire.z,
    );
    flame.castShadow = false;
    return flame;
  });
  const glow = new PointLight('#ffa050', 26, 26, 1.6);
  glow.position.set(fire.x, 1.5, fire.z);
  group.add(glow);
  return {
    solid: { x, z, radius: 1.2 },
    update(time) {
      const flicker = 0.85 + 0.1 * Math.sin(time * 11) + 0.08 * Math.sin(time * 17.3);
      flames.forEach((f, i) => {
        f.scale.set(1, flicker + i * 0.1 * Math.sin(time * 14), 1);
        f.rotation.y = time * (1.5 + i);
      });
      glow.intensity = 26 * flicker;
    },
  };
}

/** Point A in the desert: a rounded clay house with wooden beams. The door faces +X. */
function createAdobe(): Landmark {
  const group = new Group();
  const { add, beam } = builder(group);
  const clay = material('#d3a88c');
  const lightClay = material('#e2bfa4');
  const wood = material('#7c5440');
  const teal = material('#5f9a98');

  add(new RoundedBoxGeometry(5, 3.4, 6.4, 3, 0.35), clay, -0.4, 1.4, 0);
  add(new RoundedBoxGeometry(3.6, 2.4, 3.4, 3, 0.3), lightClay, -0.9, 3.6, -1.1);
  add(new BoxGeometry(0.12, 2, 1.05), teal, 2.1, 1.1, 0.2);
  for (const z of [-1.9, 2]) {
    add(new BoxGeometry(0.1, 1, 1), wood, 2.1, 1.75, z);
    add(new BoxGeometry(0.14, 0.8, 0.8), warmGlass(), 2.1, 1.75, z);
  }
  for (let i = 0; i < 6; i++) {
    add(new CylinderGeometry(0.1, 0.1, 0.8, 7).rotateZ(Math.PI / 2), wood, 2.3, 2.75, -2.5 + i);
  }
  // Shade roof over the porch
  for (const z of [-2.8, 2.8]) beam(new Vector3(4.6, 0, z), new Vector3(4.6, 2.5, z), 0.18, wood);
  beam(new Vector3(4.6, 2.5, -3), new Vector3(4.6, 2.5, 3), 0.18, wood);
  for (let i = 0; i < 9; i++) beam(new Vector3(2, 2.65, -2.8 + i * 0.7), new Vector3(4.9, 2.6, -2.8 + i * 0.7), 0.1, wood);
  for (const [x, z, r] of [[2.8, -2.4, 0.3], [3.1, 2.5, 0.36], [2.75, 1.5, 0.22]]) {
    add(new CylinderGeometry(r, r * 0.7, r * 1.9, 10), lightClay, x, r * 0.95, z);
    add(new IcosahedronGeometry(r * 0.95, 0), material('#8fa97c'), x, r * 2.2, z);
  }
  const lamp = new PointLight('#ffbe73', 12, 14, 1.6);
  lamp.position.set(3.4, 2.2, 0.2);
  group.add(lamp);
  return { group, solids: [-2, 0, 2].map((z) => ({ x: 0.4, z, radius: 2.7 })), update() {} };
}

/** Point B among the maples: a stone windmill with slowly turning sails. */
function createWindmill(): Landmark {
  const group = new Group();
  const { add } = builder(group);
  const plaster = material('#f0e2c8');
  const stone = material('#b3a595');
  const wood = material('#8a624a');
  const roof = material('#a9553d');
  const cloth = material('#fbf1dc', { side: DoubleSide });

  add(new CylinderGeometry(3.3, 3.7, 2.6, 12), stone, 0, 0.7, 0);
  add(new CylinderGeometry(2.3, 3.2, 9, 12), plaster, 0, 6.4, 0);
  add(new CylinderGeometry(2.6, 2.6, 0.3, 12), wood, 0, 10.9, 0);
  add(new ConeGeometry(2.75, 2.8, 12), roof, 0, 12.4, 0);
  add(new BoxGeometry(1.2, 2.1, 0.2), wood, 0, 1.2, -3.55).rotation.x = 0.1;
  for (const [y, z] of [[5, -2.87], [8, -2.52]]) add(new BoxGeometry(0.8, 1, 0.25), warmGlass(), 0, y, z);

  // Sails face the trail.
  const hub = new Group();
  hub.position.set(0, 10.3, -3.1);
  group.add(hub);
  const sails = builder(hub);
  sails.add(new CylinderGeometry(0.32, 0.32, 1.6, 8).rotateX(Math.PI / 2), wood, 0, 0, 0.5);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const turn = (geometry: BufferGeometry) => geometry.rotateZ(a);
    sails.add(turn(new BoxGeometry(0.16, 7.2, 0.12).translate(0, 3.6, 0)), wood);
    sails.add(turn(new BoxGeometry(1.35, 5.4, 0.04).translate(0.74, 4.3, 0.03)), cloth);
    for (let k = 0; k < 5; k++) sails.add(turn(new BoxGeometry(1.45, 0.07, 0.09).translate(0.72, 1.7 + k * 1.3, 0)), wood);
  }
  const campfire = addCampfire(group, -7.5, -5);
  return {
    group,
    solids: [{ x: 0, z: 0, radius: 3.7 }, campfire.solid],
    update(time) {
      hub.rotation.z = time * 0.35;
      campfire.update(time);
    },
  };
}

/** Point B in the desert: a great natural arch. */
function createArch(): Landmark {
  const group = new Group();
  const { add } = builder(group);
  const random = seededRandom(9);
  const tones = ['#d39a82', '#d8a28a', '#cc917a', '#dcaa92'].map((c) => material(c));
  const steps = 15;
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI;
    const leg = Math.abs(Math.cos(a));
    const size = 2 + 1.5 * leg ** 3 + random() * 0.5;
    const rock = new IcosahedronGeometry(size, 1).scale(1.1, 0.95, 1.1).rotateY(random() * 6).rotateX(random());
    add(rock, tones[Math.floor(random() * tones.length)], Math.cos(a) * 9.5, Math.sin(a) * 12.5 - 0.6, Math.sin(a * 2) * 0.8);
  }
  for (const [x, z, r] of [[13.5, 3, 2], [-13, -3, 1.7], [12, -4, 1.2]]) add(new IcosahedronGeometry(r, 1), tones[1], x, r * 0.3, z);
  const campfire = addCampfire(group, -1, -1);
  return {
    group,
    solids: [{ x: 9.5, z: 0, radius: 3.8 }, { x: -9.5, z: 0, radius: 3.8 }, { x: 13.5, z: 3, radius: 2 }, { x: -13, z: -3, radius: 1.7 }, campfire.solid],
    update: (time) => campfire.update(time),
  };
}

/** Point B on the coast: a striped lighthouse with a sweeping beam and a keeper's cottage. */
function createLighthouse(): Landmark {
  const group = new Group();
  const { add } = builder(group);
  const white = material('#fbf5ea');
  const red = material('#cf5f4c');
  const dark = material('#4d5560');
  const height = 20;
  const bands = 6;
  const radius = (t: number) => 2.7 - 1.15 * t;
  add(new CylinderGeometry(3.3, 3.6, 1.2, 16), material('#b4aca0'), 0, 0.2, 0);
  for (let i = 0; i < bands; i++) {
    add(new CylinderGeometry(radius((i + 1) / bands), radius(i / bands), height / bands, 16), i % 2 ? red : white,
      0, ((i + 0.5) * height) / bands + 0.6, 0);
  }
  const top = height + 0.6;
  add(new CylinderGeometry(2.3, 2, 0.4, 16), dark, 0, top + 0.1, 0);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    add(new CylinderGeometry(0.04, 0.04, 1, 5), dark, Math.cos(a) * 2.15, top + 0.75, Math.sin(a) * 2.15);
  }
  add(new TorusGeometry(2.15, 0.05, 6, 24).rotateX(Math.PI / 2), dark, 0, top + 1.25, 0);
  add(new CylinderGeometry(1.15, 1.15, 1.9, 12), material('#ffe9b4', { emissive: '#ffd27a', emissiveIntensity: 1.5 }), 0, top + 1.2, 0);
  add(new ConeGeometry(1.6, 1.5, 12), red, 0, top + 2.9, 0);
  add(new IcosahedronGeometry(0.2, 1), dark, 0, top + 3.8, 0);
  add(new BoxGeometry(1.1, 2, 0.3), red, 0, 1.6, -2.75);
  for (const y of [6, 11, 15.5]) add(new BoxGeometry(0.5, 0.9, 0.3), warmGlass(), 0, y, -radius(y / height) - 0.02);

  // Cottage
  add(new BoxGeometry(4.2, 2.6, 5), white, 5.6, 1.1, 1.5);
  const gable = new Shape();
  gable.moveTo(-2.4, 0).lineTo(2.4, 0).lineTo(0, 1.8);
  add(new ExtrudeGeometry(gable, { depth: 5.5, bevelEnabled: false }), red, 5.6, 2.4, -1.25);
  add(new BoxGeometry(0.9, 0.9, 0.12), warmGlass(), 5.6, 1.4, -1.02);

  const beam = new Group();
  beam.position.y = top + 1.2;
  group.add(beam);
  const light = new MeshBasicMaterial({
    color: '#ffe2a0', transparent: true, opacity: 0.1, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, fog: false,
  });
  for (const side of [1, -1]) {
    const cone = new Mesh(new CylinderGeometry(4.2, 0.5, 60, 16, 1, true).rotateZ(-Math.PI / 2 * side).translate(30.5 * side, 0, 0), light);
    fadeAlong(cone.geometry, 60);
    cone.renderOrder = 2;
    beam.add(cone);
  }
  light.vertexColors = true;
  return {
    group,
    solids: [{ x: 0, z: 0, radius: 3.5 }, { x: 5.6, z: 0.5, radius: 2.8 }, { x: 5.6, z: 2.6, radius: 2.8 }],
    view: 1.45,
    update(time) {
      beam.rotation.y = time * 0.4;
    },
  };
}

/** Vertex colours that run from bright at the centre to black at `reach` metres, for additive beams. */
function fadeAlong(geometry: BufferGeometry, reach: number): void {
  const { position } = geometry.attributes;
  const colors = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) colors.fill(Math.max(1 - Math.abs(position.getX(i)) / reach, 0), i * 3, i * 3 + 3);
  geometry.setAttribute('color', new BufferAttribute(colors, 3));
}

/** Point B in spring: an enormous old cherry tree hung with lanterns. */
function createCherryTree(): Landmark {
  const group = new Group();
  const { add, beam } = builder(group);
  const random = seededRandom(31);
  const bark = material('#7b5a55');
  const wood = material('#b08a66');
  const pinks = ['#f9bfd0', '#fcd5df', '#f3a7bf', '#ffe6ec'].map((c) => material(c));

  add(new CylinderGeometry(0.85, 1.7, 5.5, 9), bark, 0, 2.2, 0);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const tip = new Vector3(Math.cos(a) * 4.6, 8 + random() * 1.6, Math.sin(a) * 4.6);
    beam(new Vector3(Math.cos(a) * 0.4, 4.3, Math.sin(a) * 0.4), tip, 0.5, bark);
    beam(new Vector3(Math.cos(a) * 1, -0.35, Math.sin(a) * 1), new Vector3(Math.cos(a) * 2.6, -0.1, Math.sin(a) * 2.6), 0.5, bark);
  }
  const puff = (x: number, y: number, z: number, r: number) =>
    add(new IcosahedronGeometry(r, 1).scale(1, 0.78, 1).rotateY(random() * 6), pinks[Math.floor(random() * pinks.length)], x, y, z);
  puff(0, 12.4, 0, 3.6);
  for (const [count, ring, y, r] of [[6, 4.4, 10.6, 2.9], [9, 6.4, 8.8, 2.4]]) {
    for (let i = 0; i < count; i++) {
      const a = ((i + random() * 0.4) / count) * Math.PI * 2;
      puff(Math.cos(a) * ring, y + random(), Math.sin(a) * ring, r * (0.85 + random() * 0.3));
    }
  }
  const lanterns = Array.from({ length: 7 }, (_, i) => {
    const a = (i / 7) * Math.PI * 2 + 0.3;
    const drop = 1.4 + random() * 1.4;
    const lantern = new Group();
    lantern.position.set(Math.cos(a) * 5, 7.4, Math.sin(a) * 5);
    const parts = builder(lantern);
    parts.add(new CylinderGeometry(0.02, 0.02, drop, 4), bark, 0, -drop / 2, 0);
    parts.add(new SphereGeometry(0.3, 10, 8).scale(1, 1.15, 1), material('#ffdf9e', { emissive: '#ffb04a', emissiveIntensity: 1 }), 0, -drop - 0.25, 0);
    group.add(lantern);
    return lantern;
  });
  // A bench to sit on
  add(new BoxGeometry(2.4, 0.12, 0.7), wood, -1, 0.6, -4.2);
  add(new BoxGeometry(2.4, 0.6, 0.1), wood, -1, 1.05, -3.85);
  for (const x of [-2, 0]) add(new BoxGeometry(0.14, 0.6, 0.6), bark, x, 0.3, -4.2);
  const glow = new PointLight('#ffbe80', 30, 24, 1.5);
  glow.position.set(0, 5, -2);
  group.add(glow);
  return {
    group,
    solids: [{ x: 0, z: 0, radius: 2 }, { x: -1, z: -4.1, radius: 1.1 }],
    update(time) {
      lanterns.forEach((l, i) => l.rotation.set(Math.sin(time * 0.9 + i) * 0.07, 0, Math.sin(time * 0.7 + i * 2) * 0.07));
    },
  };
}

/** The pair of landmarks for a place: A, then B. */
export function createLandmarks({ landmarks, snowy }: EnvironmentConfig): [Landmark, Landmark] {
  const start = landmarks.start === 'adobe' ? createAdobe() : createCabin(landmarks.roof);
  const goals = {
    lookout: () => createLookout(snowy), windmill: createWindmill, arch: createArch, lighthouse: createLighthouse, cherryTree: createCherryTree,
  };
  return [start, goals[landmarks.goal]()];
}
