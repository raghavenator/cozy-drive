import { BufferAttribute, BufferGeometry, Points, ShaderMaterial, Vector3 } from 'three';
import { seededRandom } from '../core/random';
import type { SnowfallConfig } from '../environments/types';
import type { VehicleModel } from '../vehicle/VehicleModel';

/** Half-size of the box of flakes that travels with the camera, in metres. */
const BOX = new Vector3(26, 14, 26);

/** Gentle snow around the camera. Flakes light up in the headlight beams. */
export class Snowfall {
  readonly points: Points<BufferGeometry, ShaderMaterial>;

  constructor(config: SnowfallConfig, wind: number, density: number) {
    const count = Math.round(config.count * density);
    const random = seededRandom(55);
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(Float32Array.from({ length: count * 3 }, random), 3));
    geometry.setAttribute('seed', new BufferAttribute(Float32Array.from({ length: count }, random), 1));
    const material = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uBox: { value: BOX },
        uCenter: { value: new Vector3() },
        uFall: { value: config.fallSpeed },
        uWind: { value: wind },
        uSize: { value: config.size },
        uPixels: { value: 1000 },
        uLamp: { value: new Vector3() },
        uLampForward: { value: new Vector3(0, 0, 1) },
        uLampOn: { value: 0 },
      },
      vertexShader: `
        attribute float seed;
        uniform float uTime, uFall, uWind, uSize, uPixels, uLampOn;
        uniform vec3 uBox, uCenter, uLamp, uLampForward;
        varying vec4 vColor;
        void main() {
          vec3 drift = vec3(uTime * uWind * (0.7 + seed), -uTime * uFall * (0.7 + 0.6 * seed), uTime * uWind * 0.25);
          drift.xz += 0.45 * vec2(sin(uTime * (0.6 + seed) + seed * 40.0), cos(uTime * (0.5 + seed) + seed * 70.0));
          // Wrap around the camera, so a small number of flakes fills an endless sky.
          vec3 size = uBox * 2.0;
          vec3 world = mod(position * size + drift - uCenter, size) - uBox + uCenter;
          vec4 view = viewMatrix * vec4(world, 1.0);
          gl_Position = projectionMatrix * view;
          gl_PointSize = clamp(uSize * (0.018 + 0.026 * seed) * uPixels * projectionMatrix[1][1] * 0.5 / -view.z, 1.3, 22.0);

          vec3 toFlake = world - uLamp;
          float range = length(toFlake);
          float beam = smoothstep(0.86, 0.97, dot(toFlake / max(range, 0.01), uLampForward));
          float lit = uLampOn * beam * exp(-range * 0.06) * step(0.0, dot(toFlake, uLampForward));
          vec3 edge = abs(world - uCenter) / uBox;
          float fade = 1.0 - smoothstep(0.75, 1.0, max(edge.x, max(edge.y, edge.z)));
          fade *= smoothstep(0.8, 2.5, -view.z);
          vColor = vec4(mix(vec3(0.62, 0.74, 0.95), vec3(1.5, 1.28, 0.9), lit), fade * (0.5 + 0.5 * lit));
        }`,
      fragmentShader: `
        varying vec4 vColor;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          gl_FragColor = vec4(vColor.rgb, vColor.a * (1.0 - smoothstep(0.25, 1.0, d)));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.points = new Points(geometry, material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 3;
  }

  update(time: number, camera: Vector3, car: VehicleModel, pixelHeight: number): void {
    const u = this.points.material.uniforms;
    u.uTime.value = time;
    u.uCenter.value.copy(camera);
    u.uPixels.value = pixelHeight;
    u.uLampOn.value = car.headlightsOn ? 1 : 0;
    u.uLampForward.value.set(0, 0, 1).applyQuaternion(car.root.quaternion);
    u.uLamp.value.copy(car.root.position).addScaledVector(u.uLampForward.value, 1.2);
  }

  dispose(): void {
    this.points.geometry.dispose();
    this.points.material.dispose();
    this.points.removeFromParent();
  }
}
