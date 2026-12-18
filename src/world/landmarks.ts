import {
  BoxGeometry, BufferGeometry, ConeGeometry, CylinderGeometry, Group, IcosahedronGeometry, Mesh,
  MeshStandardMaterial, PointLight, Quaternion, Shape, ExtrudeGeometry, SphereGeometry, Vector3,
} from 'three';
import type { Solid } from './Foliage';

export interface Landmark {
  group: Group;
  /** Solid circles, relative to the landmark's origin. */
  solids: Solid[];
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
export function createCabin(snowy: boolean): Landmark {
  const group = new Group();
  const { add, beam } = builder(group);
  const logs = material('#b98a63');
  const darkLogs = material('#946a4c');
  const roof = material(snowy ? SNOW : '#7c8f86');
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
export function createLookout(snowy: boolean): Landmark {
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

  // Campfire with log seats
  const fire = new Vector3(-6.5, 0, -5);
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
    group,
    solids: [{ x: 0, z: 0, radius: 3.4 }, { x: fire.x, z: fire.z, radius: 1.2 }],
    update(time) {
      const flicker = 0.85 + 0.1 * Math.sin(time * 11) + 0.08 * Math.sin(time * 17.3);
      flames.forEach((f, i) => {
        f.scale.set(1, flicker + i * 0.1 * Math.sin(time * 14), 1);
        f.rotation.y = time * (1.5 + i);
      });
      glow.intensity = 26 * flicker;
      flag.rotation.y = 0.4 + 0.25 * Math.sin(time * 1.7);
    },
  };
}
