import {
  BoxGeometry, BufferGeometry, Color, CylinderGeometry, ExtrudeGeometry, Group, LatheGeometry, Mesh,
  MeshStandardMaterial, Object3D, Quaternion, Shape, SphereGeometry, SpotLight, TorusGeometry, Vector2, Vector3,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { clamp, damp, lerp } from '../core/math';
import type { ProfilePoint, VehicleConfig } from './types';
import type { VehiclePhysics } from './VehiclePhysics';

const HEADLIGHT_INTENSITY = 62;

/** Low-poly car built entirely from a VehicleConfig. Purely visual, it only reads physics. */
export class VehicleModel {
  /** Interpolated car pose. Origin at the centre of mass. */
  readonly root = new Group();
  /** Bodywork only. Leans separately from the wheels. */
  private readonly body = new Group();
  private readonly wheels: { hub: Group; tyre: Group }[] = [];
  private readonly materials: Record<'paint' | 'trim' | 'glass' | 'rim' | 'tyre' | 'accent' | 'head' | 'tail' | 'reverse', MeshStandardMaterial>;
  private readonly headlights: SpotLight[] = [];
  private roll = 0;
  private pitch = 0;
  private brakeGlow = 0;
  private readonly extraTilt = new Quaternion();
  private lightsOn = false;

  /** `beams` is how many lights shine on the road: a real one per lamp, or one down the middle, which costs half as much to draw. */
  constructor(private readonly config: VehicleConfig, private readonly beams: 1 | 2 = 2) {
    const c = config.colors;
    const mat = (color: string, roughness: number, metalness = 0) =>
      new MeshStandardMaterial({ color, roughness, metalness });
    const lamp = (color: string, emissive: string) =>
      new MeshStandardMaterial({ color, emissive: new Color(emissive), emissiveIntensity: 0, roughness: 0.35 });
    this.materials = {
      paint: mat(c.body, 0.45),
      trim: mat(c.trim, 0.8),
      glass: mat(c.glass, 0.18, 0.1),
      rim: mat(c.rim, 0.5),
      tyre: mat(c.tyre, 0.95),
      accent: mat(c.accent, 0.7),
      head: lamp('#fff6e0', '#ffe3a8'),
      tail: lamp('#a3322c', '#ff3a26'),
      reverse: lamp('#e8e4dc', '#fff4dc'),
    };

    this.body.position.y = -config.suspension.rideHeight;
    this.root.add(this.body);
    this.buildBody();
    this.buildLights();
    if (config.shape.roofRack) this.buildRoofRack();
    if (config.shape.spareWheel) this.buildSpareWheel();
    if (config.shape.bed) this.buildBed(config.shape.bed);
    if (config.shape.archTrims) this.buildArchTrims();
    this.buildWheels();
    this.setHeadlights(false);
  }

  get headlightsOn(): boolean {
    return this.lightsOn;
  }

  setHeadlights(on: boolean): void {
    this.lightsOn = on;
    this.materials.head.emissiveIntensity = on ? 2.4 : 0.12;
    for (const light of this.headlights) light.intensity = on ? HEADLIGHT_INTENSITY : 0;
  }

  /** alpha blends between the last two physics steps. */
  update(physics: VehiclePhysics, alpha: number, dt: number): void {
    this.root.position.lerpVectors(physics.prevPosition, physics.position, alpha);
    this.root.quaternion.slerpQuaternions(physics.prevQuaternion, physics.quaternion, alpha);
    // Live-tuned ride height moves the centre of mass, so the body follows it.
    this.body.position.y = -this.config.suspension.rideHeight;

    const { visualRoll, visualPitch } = this.config.body;
    const accel = physics.localAcceleration;
    this.roll = damp(this.roll, clamp(accel.x, -12, 12) * visualRoll, 7, dt);
    this.pitch = damp(this.pitch, clamp(accel.z, -12, 12) * -visualPitch, 7, dt);
    this.body.quaternion.copy(this.extraTilt.setFromAxisAngle(X_AXIS, this.pitch));
    this.body.quaternion.multiply(this.extraTilt.setFromAxisAngle(Z_AXIS, this.roll));

    const { wheelbase, track } = this.config.shape;
    physics.wheels.forEach((w, i) => {
      const { hub, tyre } = this.wheels[i];
      hub.position.set(
        (w.side * track) / 2, lerp(w.prevHubY, w.hubY, alpha), (w.front ? 0.5 : -0.5) * wheelbase,
      );
      if (w.front) hub.rotation.y = damp(hub.rotation.y, physics.steerAngle, 20, dt);
      tyre.rotation.x = lerp(w.prevSpin, w.spin, alpha);
    });

    this.brakeGlow = damp(this.brakeGlow, physics.braking ? 1 : 0, 14, dt);
    this.materials.tail.emissiveIntensity = (this.lightsOn ? 0.7 : 0.08) + this.brakeGlow * 2.2;
    this.materials.reverse.emissiveIntensity = physics.reversing && physics.forwardSpeed < -0.3 ? 1.6 : 0;
  }

  dispose(): void {
    this.root.traverse((o) => {
      if (o instanceof Mesh) (o.geometry as BufferGeometry).dispose();
      if (o instanceof SpotLight) o.dispose();
    });
    Object.values(this.materials).forEach((m) => m.dispose());
    this.root.removeFromParent();
  }

  private add(geometry: BufferGeometry, material: MeshStandardMaterial, x = 0, y = 0, z = 0, parent: Object3D = this.body): Mesh {
    const mesh = new Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  private buildBody(): void {
    const s = this.config.shape;
    const { paint, trim, glass, accent } = this.materials;

    // Lower body with wheel arches cut out of the bottom edge.
    const bevel = 0.05;
    const arch = s.wheelRadius + 0.11;
    const outline = new Shape();
    const front = s.bodyProfile[0][0];
    const rear = s.bodyProfile[s.bodyProfile.length - 1][0];
    const archSpread = Math.sqrt(arch * arch - (s.wheelRadius - s.sillHeight) ** 2);
    const archStart = Math.asin((s.sillHeight - s.wheelRadius) / arch);
    outline.moveTo(rear, s.sillHeight);
    for (const z of [-s.wheelbase / 2, s.wheelbase / 2]) {
      outline.lineTo(z - archSpread, s.sillHeight);
      outline.absarc(z, s.wheelRadius, arch, Math.PI - archStart, archStart, true);
    }
    outline.lineTo(front, s.sillHeight);
    for (const [z, y] of s.bodyProfile) outline.lineTo(z, y);
    this.add(extrudeSide(outline, s.width, bevel), paint);

    // Dark floor so daylight does not show through the arches.
    const innerWidth = s.track - s.wheelWidth - 0.06;
    this.add(new BoxGeometry(innerWidth, 0.42, front - rear - 0.3), trim, 0, s.sillHeight + 0.22, (front + rear) / 2);

    // Bumpers and side skirts
    const bumper = new RoundedBoxGeometry(s.width + 0.05, 0.2, 0.22, 3, 0.07);
    this.add(bumper, trim, 0, s.sillHeight + 0.1, front - 0.03);
    this.add(bumper.clone(), trim, 0, s.sillHeight + 0.1, rear + 0.03);
    const skirtLength = s.wheelbase - 2 * archSpread - 0.06;
    this.add(new RoundedBoxGeometry(s.width + 0.04, 0.1, skirtLength, 2, 0.04), trim, 0, s.sillHeight + 0.02, 0);

    // Cabin: painted shell with slightly proud glass on the sides and ends.
    const baseY = Math.min(...s.cabinProfile.map((p) => p[1]));
    const topY = Math.max(...s.cabinProfile.map((p) => p[1]));
    const taper = (g: BufferGeometry, inset = s.cabinTaper) => taperSides(g, s.cabinWidth, inset, baseY, topY);
    this.add(taper(extrudeSide(profileShape(s.cabinProfile), s.cabinWidth, 0.035)), paint);

    const midY = (baseY + topY) / 2 + 0.02;
    const zs = s.cabinProfile.map((p) => p[0]);
    const midZ = (Math.min(...zs) + Math.max(...zs)) / 2;
    const scaled = (kz: number, ky: number): ProfilePoint[] =>
      s.cabinProfile.map(([z, y]) => [midZ + (z - midZ) * kz, midY + (y - midY) * ky]);
    this.add(taper(extrudeSide(profileShape(scaled(0.84, 0.7)), s.cabinWidth + 0.012, 0.005)), glass);
    this.add(taper(extrudeSide(profileShape(scaled(1.035, 0.74)), s.cabinWidth * 0.84, 0.01)), glass);
    const pillar = new BoxGeometry(s.cabinWidth + 0.03, topY - baseY - 0.04, 0.09);
    pillar.translate(0, (baseY + topY) / 2, s.pillarZ);
    this.add(taper(pillar), paint);

    // Small details
    const beltY = baseY - 0.03;
    for (const side of [1, -1]) {
      this.add(new RoundedBoxGeometry(0.17, 0.12, 0.1, 2, 0.04), paint, side * (s.cabinWidth / 2 + 0.12), beltY + 0.14, Math.max(...zs) - 0.34);
      this.add(new RoundedBoxGeometry(0.03, 0.035, 0.16, 2, 0.012), trim, side * (s.width / 2 + 0.005), beltY - 0.1, s.pillarZ + 0.14);
    }
    this.add(new RoundedBoxGeometry(0.42, 0.1, 0.03, 2, 0.012), accent, 0, s.sillHeight + 0.12, front + 0.09);
    this.add(new RoundedBoxGeometry(0.42, 0.1, 0.03, 2, 0.012), accent, 0, s.sillHeight + 0.24, rear - 0.055);
    this.add(new RoundedBoxGeometry(0.7, 0.075, 0.05, 2, 0.02), trim, 0, s.headlight.y - 0.03, front + 0.045);
  }

  private buildLights(): void {
    const { headlight: h, taillight: t, bodyProfile } = this.config.shape;
    const { head, tail, reverse, trim } = this.materials;
    const front = Math.max(...bodyProfile.map((p) => p[0]));
    const rear = Math.min(...bodyProfile.map((p) => p[0]));

    for (const side of [1, -1]) {
      const ring = new CylinderGeometry(h.radius + 0.025, h.radius + 0.025, 0.06, 24).rotateX(Math.PI / 2);
      const lens = new CylinderGeometry(h.radius * 0.88, h.radius, 0.08, 24).rotateX(Math.PI / 2);
      this.add(ring, trim, side * h.x, h.y, front + 0.025);
      this.add(lens, head, side * h.x, h.y, front + 0.045);
      this.add(new RoundedBoxGeometry(t.width, t.height, 0.06, 2, 0.025), tail, side * t.x, t.y, rear - 0.035);
      this.add(new RoundedBoxGeometry(t.width * 0.8, 0.05, 0.06, 2, 0.02), reverse, side * t.x, t.y - t.height / 2 - 0.05, rear - 0.03);
    }
    for (const side of this.beams === 2 ? [1, -1] : [0]) {
      const light = new SpotLight('#ffe4b5', 0, 110, side ? 0.46 : 0.56, 1, 0.85);
      light.position.set(side * h.x, h.y, front + 0.12);
      light.target.position.set(side * (h.x + 1.2), 0.1, front + 22);
      this.body.add(light, light.target);
      this.headlights.push(light);
    }
  }

  /** A rack with a suitcase and a bedroll, for the cozy road trip look. */
  private buildRoofRack(): void {
    const { cabinProfile, cabinWidth, cabinTaper, pillarZ } = this.config.shape;
    const { trim, accent } = this.materials;
    const roof = Math.max(...cabinProfile.map((p) => p[1])) + 0.03;
    const width = cabinWidth - cabinTaper * 2 - 0.06;
    for (const dz of [0.36, -0.46]) {
      this.add(new RoundedBoxGeometry(width, 0.04, 0.05, 2, 0.015), trim, 0, roof + 0.06, pillarZ + dz);
      for (const side of [1, -1]) {
        this.add(new BoxGeometry(0.04, 0.08, 0.05), trim, side * (width / 2 - 0.05), roof + 0.02, pillarZ + dz);
      }
    }
    const leather = new MeshStandardMaterial({ color: '#8a5a3c', roughness: 0.8 });
    const blanket = new MeshStandardMaterial({ color: '#6f8f86', roughness: 0.95 });
    this.add(new RoundedBoxGeometry(0.62, 0.22, 0.78, 3, 0.05), leather, 0.2, roof + 0.19, pillarZ - 0.05);
    for (const dz of [0.2, -0.2]) {
      this.add(new RoundedBoxGeometry(0.64, 0.235, 0.05, 2, 0.015), accent, 0.2, roof + 0.19, pillarZ - 0.05 + dz);
    }
    this.add(new CylinderGeometry(0.13, 0.13, 0.76, 16).rotateX(Math.PI / 2), blanket, -0.3, roof + 0.21, pillarZ - 0.05);
  }

  private buildSpareWheel(): void {
    const { bodyProfile, wheelRadius: r, headlight } = this.config.shape;
    const { tyre, rim, trim } = this.materials;
    const rear = Math.min(...bodyProfile.map((p) => p[0]));
    const at = (geometry: BufferGeometry, material: MeshStandardMaterial, back: number) =>
      this.add(geometry.rotateX(Math.PI / 2), material, 0, headlight.y + 0.3, rear - back);
    at(new CylinderGeometry(r * 0.3, r * 0.3, 0.14, 12), trim, 0.06);
    at(new CylinderGeometry(r * 0.88, r * 0.88, 0.22, 28), tyre, 0.2);
    at(new CylinderGeometry(r * 0.56, r * 0.56, 0.24, 24), rim, 0.2);
    at(new CylinderGeometry(r * 0.14, r * 0.14, 0.27, 12), trim, 0.2);
  }

  /** Sides and a tailgate around the load bed, with something cozy to carry. */
  private buildBed({ front, rear, floor, rail }: NonNullable<VehicleConfig['shape']['bed']>): void {
    const { width } = this.config.shape;
    const { paint, trim } = this.materials;
    const height = rail - floor;
    const length = front - rear;
    const middle = (front + rear) / 2;
    for (const side of [1, -1]) {
      this.add(new RoundedBoxGeometry(0.1, height, length, 2, 0.03), paint, side * (width / 2 - 0.06), floor + height / 2, middle);
      this.add(new RoundedBoxGeometry(0.13, 0.05, length, 2, 0.02), trim, side * (width / 2 - 0.06), rail, middle);
    }
    this.add(new RoundedBoxGeometry(width - 0.06, height, 0.09, 2, 0.03), paint, 0, floor + height / 2, rear + 0.03);
    this.add(new RoundedBoxGeometry(width - 0.2, height, 0.06, 2, 0.02), paint, 0, floor + height / 2, front);

    const own = (color: string) => new MeshStandardMaterial({ color, roughness: 0.95 });
    const straw = own('#dcb964');
    const wood = own('#a9794f');
    this.add(new RoundedBoxGeometry(0.62, 0.42, 0.95, 2, 0.06), straw, 0.38, floor + 0.22, front - 0.62);
    this.add(new RoundedBoxGeometry(0.62, 0.38, 0.9, 2, 0.06), straw, 0.34, floor + 0.62, front - 0.62).rotation.y = 0.14;
    this.add(new BoxGeometry(0.52, 0.36, 0.52), wood, -0.38, floor + 0.2, front - 0.46);
    const pot = this.add(new CylinderGeometry(0.15, 0.11, 0.24, 12), own('#c9764f'), -0.4, floor + 0.14, front - 1.15);
    pot.rotation.y = 0.3;
    for (const [x, y, z] of [[0, 0.22, 0], [0.09, 0.14, 0.05], [-0.08, 0.15, -0.05]]) {
      this.add(new SphereGeometry(0.13, 8, 6), own('#7d9c6a'), -0.4 + x, floor + 0.24 + y, front - 1.15 + z);
    }
  }

  private buildArchTrims(): void {
    const { wheelRadius: r, wheelbase, width, sillHeight } = this.config.shape;
    const start = Math.asin((sillHeight - r) / (r + 0.13));
    for (const side of [1, -1]) {
      for (const end of [1, -1]) {
        // A half ring standing up over the wheel, turned to face sideways.
        const arch = new TorusGeometry(r + 0.13, 0.055, 6, 20, Math.PI - start * 2).rotateZ(start).rotateY(Math.PI / 2);
        this.add(arch, this.materials.trim, side * (width / 2 - 0.02), r, (end * wheelbase) / 2);
      }
    }
  }

  private buildWheels(): void {
    const { wheelRadius: r, wheelWidth: w } = this.config.shape;
    const { tyre, rim, trim } = this.materials;
    const half = w / 2;
    const section = [
      [r * 0.6, -half], [r * 0.9, -half], [r * 0.985, -half * 0.72], [r, -half * 0.4],
      [r, half * 0.4], [r * 0.985, half * 0.72], [r * 0.9, half], [r * 0.6, half],
    ].map(([x, y]) => new Vector2(x, y));

    for (const side of [1, -1, 1, -1]) {
      const hub = new Group();
      const spinner = new Group();
      hub.add(spinner);
      this.root.add(hub);
      this.wheels.push({ hub, tyre: spinner });

      this.add(new LatheGeometry(section, 28).rotateZ(Math.PI / 2), tyre, 0, 0, 0, spinner);
      this.add(new CylinderGeometry(r * 0.64, r * 0.64, w * 0.7, 28).rotateZ(Math.PI / 2), rim, 0, 0, 0, spinner);
      this.add(new CylinderGeometry(r * 0.15, r * 0.15, w * 0.86, 14).rotateZ(Math.PI / 2), trim, 0, 0, 0, spinner);
      // Dark round vents make the spin visible.
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        const vent = new CylinderGeometry(r * 0.115, r * 0.115, 0.02, 12).rotateZ(Math.PI / 2);
        this.add(vent, trim, side * w * 0.35, Math.cos(a) * r * 0.4, Math.sin(a) * r * 0.4, spinner);
      }
    }
  }
}

const X_AXIS = new Vector3(1, 0, 0);
const Z_AXIS = new Vector3(0, 0, 1);

/** A closed shape from a front-to-rear outline. */
function profileShape(points: ProfilePoint[]): Shape {
  return new Shape(points.map(([z, y]) => new Vector2(z, y)));
}

/** Extrude a side-view shape across the car, with softened edges. Overall width equals `width`. */
function extrudeSide(shape: Shape, width: number, bevel: number): BufferGeometry {
  const depth = width - bevel * 2;
  const geometry = new ExtrudeGeometry(shape, {
    depth, bevelEnabled: true, bevelSize: bevel * 0.6, bevelThickness: bevel, bevelSegments: 3, curveSegments: 14,
  });
  geometry.translate(0, 0, -depth / 2);
  geometry.rotateY(-Math.PI / 2);
  return toCreasedNormals(geometry, 0.55);
}

/** Lean the sides inward toward the roof. */
function taperSides(geometry: BufferGeometry, width: number, inset: number, baseY: number, topY: number): BufferGeometry {
  const pos = geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const t = clamp((pos.getY(i) - baseY) / (topY - baseY), 0, 1.1);
    pos.setX(i, pos.getX(i) * (1 - (t * inset * 2) / width));
  }
  geometry.computeVertexNormals();
  return toCreasedNormals(geometry, 0.55);
}
