import { AdditiveBlending, BufferAttribute, BufferGeometry, Points, ShaderMaterial, Vector3 } from 'three';
import { seededRandom } from '../core/random';

/** Metres around the car. Each firefly is moved to the other side when it falls behind. */
const REACH = 34;

/** Warm blinking lights over the grass after dark. */
export class Fireflies {
  readonly points: Points<BufferGeometry, ShaderMaterial>;
  private readonly home: Float32Array;

  constructor(count: number, density: number, private readonly groundAt: (x: number, z: number) => number) {
    const total = Math.round(count * density);
    const random = seededRandom(909);
    this.home = new Float32Array(total * 3).fill(NaN);
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(this.home, 3));
    geometry.setAttribute('seed', new BufferAttribute(Float32Array.from({ length: total }, random), 1));
    const material = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uPixels: { value: 1000 }, uNight: { value: 0 } },
      vertexShader: `
        attribute float seed;
        uniform float uTime, uPixels, uNight;
        varying float vGlow;
        void main() {
          float t = uTime * (0.35 + seed * 0.3) + seed * 80.0;
          vec3 world = position + vec3(sin(t) + 0.4 * sin(t * 2.7), 0.45 * sin(t * 1.4), cos(t * 0.8) + 0.4 * cos(t * 2.3));
          vec4 view = viewMatrix * vec4(world, 1.0);
          gl_Position = projectionMatrix * view;
          gl_PointSize = clamp(0.55 * uPixels * projectionMatrix[1][1] * 0.5 / -view.z, 3.0, 50.0);
          float blink = smoothstep(0.1, 0.9, sin(uTime * (0.9 + seed) + seed * 40.0));
          vGlow = uNight * blink;
        }`,
      fragmentShader: `
        varying float vGlow;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          float glow = exp(-d * d * 45.0) * 3.2 + 0.3 * exp(-d * d * 7.0) * (1.0 - smoothstep(0.7, 1.0, d));
          gl_FragColor = vec4(vec3(1.0, 0.82, 0.32) * glow * vGlow, 1.0);
        }`,
    });
    this.points = new Points(geometry, material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 3;
  }

  update(time: number, car: Vector3, pixelHeight: number, night: number): void {
    this.points.visible = night > 0.05;
    if (!this.points.visible) return;
    const u = this.points.material.uniforms;
    u.uTime.value = time;
    u.uPixels.value = pixelHeight;
    u.uNight.value = night;
    let moved = false;
    for (let i = 0; i < this.home.length; i += 3) {
      const dx = this.home[i] - car.x;
      const dz = this.home[i + 2] - car.z;
      if (Math.abs(dx) < REACH && Math.abs(dz) < REACH) continue;
      const x = car.x + (Number.isNaN(dx) || Math.abs(dx) < REACH ? (Math.random() * 2 - 1) : -Math.sign(dx)) * REACH * 0.97;
      const z = car.z + (Number.isNaN(dz) || Math.abs(dz) < REACH ? (Math.random() * 2 - 1) : -Math.sign(dz)) * REACH * 0.97;
      this.home.set([x, this.groundAt(x, z) + 0.6 + Math.random() * 1.8, z], i);
      moved = true;
    }
    if (moved) this.points.geometry.attributes.position.needsUpdate = true;
  }

  dispose(): void {
    this.points.geometry.dispose();
    this.points.material.dispose();
    this.points.removeFromParent();
  }
}
