import { BufferAttribute, BufferGeometry, Color, Points, ShaderMaterial, Vector3 } from 'three';
import { seededRandom } from '../core/random';
import type { DriftConfig } from '../environments/types';

const BOX = new Vector3(24, 10, 24);

/** Leaves or petals that tumble down around the camera. */
export class DriftingLeaves {
  readonly points: Points<BufferGeometry, ShaderMaterial>;

  constructor(config: DriftConfig, wind: number, density: number) {
    const count = Math.round(config.count * density);
    const random = seededRandom(77);
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(Float32Array.from({ length: count * 3 }, random), 3));
    geometry.setAttribute('seed', new BufferAttribute(Float32Array.from({ length: count }, random), 1));
    const palette = config.colors.map((c) => new Color(c));
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) palette[Math.floor(random() * palette.length)].toArray(colors, i * 3);
    geometry.setAttribute('color', new BufferAttribute(colors, 3));

    // Outline in a -1..1 square: a pointed oval, or a rounder petal.
    const shape = config.kind === 'leaf'
      ? 'abs(p.y) - 0.62 * (1.0 - p.x * p.x) * (1.0 - 0.18 * abs(sin(p.x * 9.0)))'
      : 'length(vec2(p.x * 0.95, p.y * 1.3 + 0.25 * p.x * p.y)) - 0.85';
    const material = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 }, uBox: { value: BOX }, uCenter: { value: new Vector3() }, uFall: { value: config.fallSpeed },
        uWind: { value: wind }, uSize: { value: config.size * 0.15 }, uPixels: { value: 1000 }, uLight: { value: 1 },
      },
      vertexShader: `
        attribute float seed;
        attribute vec3 color;
        uniform float uTime, uFall, uWind, uSize, uPixels;
        uniform vec3 uBox, uCenter;
        varying vec4 vColor;
        varying vec3 vTurn;
        void main() {
          float pace = 0.7 + 0.6 * seed;
          vec3 drift = vec3(uTime * uWind * 1.1 * pace, -uTime * uFall * pace, uTime * uWind * 0.35);
          // Swing from side to side while falling.
          float swing = uTime * (1.1 + seed) + seed * 50.0;
          drift += vec3(sin(swing) * 0.6, 0.18 * cos(swing * 2.0), cos(swing * 0.8) * 0.5);
          vec3 size = uBox * 2.0;
          vec3 world = mod(position * size + drift - uCenter, size) - uBox + uCenter;
          vec4 view = viewMatrix * vec4(world, 1.0);
          gl_Position = projectionMatrix * view;
          gl_PointSize = clamp(uSize * (0.7 + 0.6 * seed) * uPixels * projectionMatrix[1][1] * 0.5 / -view.z, 1.5, 40.0);
          float angle = seed * 60.0 + uTime * (0.8 + seed * 1.6) * (seed > 0.5 ? 1.0 : -1.0);
          vTurn = vec3(cos(angle), sin(angle), 0.25 + 0.75 * abs(sin(swing * 1.3)));
          vec3 edge = abs(world - uCenter) / uBox;
          float fade = 1.0 - smoothstep(0.75, 1.0, max(edge.x, max(edge.y, edge.z)));
          vColor = vec4(color * (0.75 + 0.4 * vTurn.z), fade * smoothstep(1.5, 4.0, -view.z));
        }`,
      fragmentShader: `
        uniform float uLight;
        varying vec4 vColor;
        varying vec3 vTurn;
        void main() {
          vec2 p = (gl_PointCoord - 0.5) * 2.0;
          p = vec2(p.x * vTurn.x - p.y * vTurn.y, p.x * vTurn.y + p.y * vTurn.x);
          p.y /= vTurn.z;
          float edge = ${shape};
          if (abs(p.x) > 1.0 || edge > 0.0) discard;
          gl_FragColor = vec4(vColor.rgb * uLight, vColor.a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.points = new Points(geometry, material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 3;
  }

  update(time: number, camera: Vector3, pixelHeight: number, light: number): void {
    const u = this.points.material.uniforms;
    u.uTime.value = time;
    u.uCenter.value.copy(camera);
    u.uPixels.value = pixelHeight;
    u.uLight.value = light;
  }

  dispose(): void {
    this.points.geometry.dispose();
    this.points.material.dispose();
    this.points.removeFromParent();
  }
}
