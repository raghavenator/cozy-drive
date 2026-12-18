import { BufferAttribute, BufferGeometry, LineSegments, ShaderMaterial, Vector3 } from 'three';
import { seededRandom } from '../core/random';

const BOX = new Vector3(16, 10, 16);
const DROPS = 1900;

/** Soft, light rain as short streaks around the camera. */
export class Rain {
  readonly lines: LineSegments<BufferGeometry, ShaderMaterial>;

  constructor(density: number) {
    const count = Math.round(DROPS * density);
    const random = seededRandom(404);
    const position = new Float32Array(count * 6);
    const look = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      const at = [random(), random(), random()];
      const seed = random();
      position.set([...at, ...at], i * 6);
      look.set([seed, 0, seed, 1], i * 4);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(position, 3));
    geometry.setAttribute('look', new BufferAttribute(look, 2));
    const material = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uTime: { value: 0 }, uBox: { value: BOX }, uCenter: { value: new Vector3() }, uAmount: { value: 0 }, uLight: { value: 1 } },
      vertexShader: `
        attribute vec2 look;
        uniform float uTime, uAmount;
        uniform vec3 uBox, uCenter;
        varying float vAlpha;
        void main() {
          vec3 velocity = vec3(0.9, -8.5 - 2.0 * look.x, 0.4);
          vec3 size = uBox * 2.0;
          vec3 world = mod(position * size + velocity * uTime - uCenter, size) - uBox + uCenter;
          vec3 edge = abs(world - uCenter) / uBox;
          float near = distance(world, uCenter);
          vAlpha = uAmount * 0.3 * look.y * (1.0 - smoothstep(0.7, 1.0, max(edge.x, max(edge.y, edge.z)))) * smoothstep(1.0, 3.0, near);
          world -= velocity * look.y * 0.045;
          gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
        }`,
      fragmentShader: `
        uniform float uLight;
        varying float vAlpha;
        void main() {
          gl_FragColor = vec4(vec3(0.85, 0.92, 1.0) * (0.3 + 0.7 * uLight), vAlpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.lines = new LineSegments(geometry, material);
    this.lines.frustumCulled = false;
    this.lines.renderOrder = 3;
  }

  update(time: number, camera: Vector3, amount: number, light: number): void {
    this.lines.visible = amount > 0.01;
    const u = this.lines.material.uniforms;
    u.uTime.value = time;
    u.uCenter.value.copy(camera);
    u.uAmount.value = amount;
    u.uLight.value = light;
  }

  dispose(): void {
    this.lines.geometry.dispose();
    this.lines.material.dispose();
    this.lines.removeFromParent();
  }
}
