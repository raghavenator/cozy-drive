import { BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, Points, ShaderMaterial, Vector3 } from 'three';
import { surfaces } from '../config/surfaces';
import { clamp01 } from '../core/math';
import type { VehiclePhysics } from '../vehicle/VehiclePhysics';

const MAX = 420;

/** Soft puffs of snow or dust from the tyres. More with speed, much more when sliding. */
export class TyreSpray {
  readonly points: Points<BufferGeometry, ShaderMaterial>;
  private readonly position = new Float32Array(MAX * 3);
  private readonly velocity = new Float32Array(MAX * 3);
  private readonly color = new Float32Array(MAX * 3);
  /** Age 0..1, size in metres, opacity. */
  private readonly look = new Float32Array(MAX * 3);
  private readonly life = new Float32Array(MAX);
  private next = 0;
  private readonly debt = [0, 0, 0, 0];
  private readonly tint = new Color();
  private readonly v = new Vector3();

  constructor() {
    this.look.fill(1);
    const geometry = new BufferGeometry();
    for (const [name, array] of [['position', this.position], ['color', this.color], ['look', this.look]] as const) {
      geometry.setAttribute(name, new BufferAttribute(array, 3).setUsage(DynamicDrawUsage));
    }
    const material = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uPixels: { value: 1000 }, uLight: { value: 1 } },
      vertexShader: `
        attribute vec3 color;
        attribute vec3 look;
        uniform float uPixels;
        varying vec4 vColor;
        void main() {
          vec4 view = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * view;
          gl_PointSize = min(look.y * (0.5 + look.x * 1.8) * uPixels * projectionMatrix[1][1] * 0.5 / -view.z, 220.0);
          vColor = vec4(color, look.z * (1.0 - look.x) * smoothstep(0.0, 0.08, look.x));
          if (look.x >= 1.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        }`,
      fragmentShader: `
        uniform float uLight;
        varying vec4 vColor;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          float soft = 1.0 - smoothstep(0.0, 1.0, d);
          gl_FragColor = vec4(vColor.rgb * uLight, vColor.a * soft * soft);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.points = new Points(geometry, material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 3;
  }

  /** `light` dims the puffs at night. */
  update(physics: VehiclePhysics, dt: number, pixelHeight: number, light: number): void {
    this.points.material.uniforms.uPixels.value = pixelHeight;
    this.points.material.uniforms.uLight.value = light;
    const speed = physics.velocity.length();
    physics.wheels.forEach((wheel, i) => {
      if (!wheel.grounded || speed < 2.5) return;
      const { spray } = surfaces[wheel.surface];
      const rolling = clamp01((speed - 2.5) / 22) * (wheel.front ? 12 : 34);
      const sliding = clamp01((Math.abs(wheel.slip) - 0.8) / 5) * 90;
      this.debt[i] += spray.amount * (rolling + sliding) * dt;
      this.tint.set(spray.color);
      while (this.debt[i] >= 1) {
        this.debt[i] -= 1;
        this.emit(physics, wheel.contact, speed, spray.amount);
      }
    });

    for (let i = 0; i < MAX; i++) {
      if (this.look[i * 3] >= 1) continue;
      this.look[i * 3] = Math.min(this.look[i * 3] + dt / this.life[i], 1);
      const slow = Math.exp(-2.4 * dt);
      for (let k = 0; k < 3; k++) {
        this.velocity[i * 3 + k] *= slow;
        this.position[i * 3 + k] += this.velocity[i * 3 + k] * dt;
      }
      this.velocity[i * 3 + 1] -= 1.1 * dt;
    }
    for (const name of ['position', 'color', 'look']) this.points.geometry.attributes[name].needsUpdate = true;
  }

  clear(): void {
    this.look.fill(1);
  }

  private emit(physics: VehiclePhysics, at: Vector3, speed: number, amount: number): void {
    const i = this.next;
    this.next = (this.next + 1) % MAX;
    const spread = () => Math.random() - 0.5;
    this.v.copy(at).addScaledVector(physics.forward, -0.25);
    this.position.set([this.v.x + spread() * 0.25, this.v.y + 0.1, this.v.z + spread() * 0.25], i * 3);
    this.v.copy(physics.velocity).multiplyScalar(0.28);
    this.velocity.set([this.v.x + spread() * 1.8, 0.7 + Math.random() * (0.6 + speed * 0.07), this.v.z + spread() * 1.8], i * 3);
    this.tint.toArray(this.color, i * 3);
    this.life[i] = 0.6 + Math.random() * 0.8;
    this.look.set([0, 0.35 + Math.random() * 0.5, 0.16 + 0.2 * amount], i * 3);
  }
}
