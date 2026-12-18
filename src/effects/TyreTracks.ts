import {
  AddEquation, BufferAttribute, BufferGeometry, Color, CustomBlending, DynamicDrawUsage, Mesh, ShaderMaterial,
  SrcColorFactor, Vector3, ZeroFactor,
} from 'three';
import { type SurfaceConfig, surfaces } from '../config/surfaces';
import type { VehiclePhysics } from '../vehicle/VehiclePhysics';

/** Marks kept per wheel. At half a metre each, this is about 260 m of trail. */
const MARKS = 520;
const SPACING = 0.5;
const LIFT = 0.035;

interface Trail { last: Vector3; left: Vector3; right: Vector3; joined: boolean; next: number }

/** Pressed-in lines behind each wheel that slowly fade away. */
export class TyreTracks {
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly trails: Trail[];
  private readonly position = new Float32Array(MARKS * 4 * 4 * 3);
  private readonly color = new Float32Array(MARKS * 4 * 4 * 3);
  /** Birth time, seconds to fade, strength, position across the tyre. */
  private readonly mark = new Float32Array(MARKS * 4 * 4 * 4);
  private readonly tint = new Color();
  private readonly across = new Vector3();
  private readonly a = new Vector3();
  private readonly b = new Vector3();

  constructor() {
    this.trails = Array.from({ length: 4 }, () => ({
      last: new Vector3(), left: new Vector3(), right: new Vector3(), joined: false, next: 0,
    }));
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(this.position, 3).setUsage(DynamicDrawUsage));
    geometry.setAttribute('color', new BufferAttribute(this.color, 3).setUsage(DynamicDrawUsage));
    geometry.setAttribute('mark', new BufferAttribute(this.mark, 4).setUsage(DynamicDrawUsage));
    const index = new Uint16Array(MARKS * 4 * 6);
    for (let q = 0; q < MARKS * 4; q++) {
      index.set([q * 4, q * 4 + 1, q * 4 + 2, q * 4 + 2, q * 4 + 1, q * 4 + 3], q * 6);
    }
    geometry.setIndex(new BufferAttribute(index, 1));
    const material = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      // Multiply the ground by the mark, which works in any light.
      blending: CustomBlending,
      blendEquation: AddEquation,
      blendSrc: ZeroFactor,
      blendDst: SrcColorFactor,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -6,
      side: 2,
      uniforms: { uTime: { value: 0 } },
      vertexShader: `
        attribute vec3 color;
        attribute vec4 mark;
        uniform float uTime;
        varying vec4 vColor;
        varying float vAcross;
        void main() {
          float age = clamp((uTime - mark.x) / max(mark.y, 0.01), 0.0, 1.0);
          vColor = vec4(color, mark.z * (1.0 - age) * (1.0 - age));
          vAcross = mark.w;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          vColor.a *= 1.0 - smoothstep(60.0, 160.0, -mvPosition.z);
        }`,
      fragmentShader: `
        varying vec4 vColor;
        varying float vAcross;
        void main() {
          float edge = 1.0 - smoothstep(0.55, 1.0, abs(vAcross));
          gl_FragColor = vec4(mix(vec3(1.0), vColor.rgb, vColor.a * edge), 1.0);
        }`,
    });
    this.mesh = new Mesh(geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
  }

  update(physics: VehiclePhysics, time: number): void {
    this.mesh.material.uniforms.uTime.value = time;
    const half = physics.config.shape.wheelWidth * 0.62;
    let changed = false;
    physics.wheels.forEach((wheel, i) => {
      const trail = this.trails[i];
      if (!wheel.grounded || physics.isResetting) {
        trail.joined = false;
        return;
      }
      const step = trail.last.distanceTo(wheel.contact);
      if (trail.joined && step < SPACING) return;
      // Across the direction of travel, lying flat on the ground.
      this.across.subVectors(wheel.contact, trail.last).cross(wheel.normal);
      if (this.across.lengthSq() < 1e-6) this.across.copy(physics.left);
      this.across.normalize().multiplyScalar(half);
      this.a.copy(wheel.contact).add(this.across).addScaledVector(wheel.normal, LIFT);
      this.b.copy(wheel.contact).sub(this.across).addScaledVector(wheel.normal, LIFT);
      if (trail.joined && step < 4) {
        this.write(i * MARKS + trail.next, trail, surfaces[wheel.surface].track, time);
        trail.next = (trail.next + 1) % MARKS;
        changed = true;
      }
      trail.left.copy(this.a);
      trail.right.copy(this.b);
      trail.last.copy(wheel.contact);
      trail.joined = true;
    });
    if (changed) {
      for (const name of ['position', 'color', 'mark']) this.mesh.geometry.attributes[name].needsUpdate = true;
    }
  }

  clear(): void {
    this.mark.fill(0);
    this.mesh.geometry.attributes.mark.needsUpdate = true;
    for (const t of this.trails) t.joined = false;
  }

  private write(quad: number, trail: Trail, look: SurfaceConfig['track'], time: number): void {
    const p = quad * 12;
    trail.left.toArray(this.position, p);
    trail.right.toArray(this.position, p + 3);
    this.a.toArray(this.position, p + 6);
    this.b.toArray(this.position, p + 9);
    this.tint.set(look.color).multiplyScalar(look.gain ?? 1);
    for (let k = 0; k < 4; k++) {
      this.tint.toArray(this.color, p + k * 3);
      this.mark.set([time, look.fade, look.strength, k % 2 ? 1 : -1], quad * 16 + k * 4);
    }
  }
}
