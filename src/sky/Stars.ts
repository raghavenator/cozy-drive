import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, Points, ShaderMaterial, Vector3 } from 'three';
import { seededRandom } from '../core/random';
import type { StarsConfig } from '../environments/types';

/** Twinkling points on the sky, denser along a faint Milky Way band. */
export class Stars {
  readonly points: Points<BufferGeometry, ShaderMaterial>;

  constructor(config: StarsConfig) {
    const random = seededRandom(2024);
    const position = new Float32Array(config.count * 3);
    const color = new Float32Array(config.count * 3);
    const look = new Float32Array(config.count * 2);
    const band = new Vector3(0.55, 0.45, -0.7).normalize();
    const v = new Vector3();
    const c = new Color();
    const tints = ['#ffffff', '#cfe0ff', '#b8d0ff', '#fff0d8', '#ffdcc0'];
    for (let i = 0; i < config.count; i++) {
      do {
        v.set(random() * 2 - 1, random(), random() * 2 - 1);
      } while (v.lengthSq() > 1 || v.lengthSq() < 0.01);
      v.normalize();
      // Pull some stars toward the band.
      if (random() < 0.38) v.addScaledVector(band, -v.dot(band) * (0.75 + random() * 0.25)).normalize();
      v.y = Math.abs(v.y);
      v.toArray(position, i * 3);
      c.set(tints[Math.floor(random() ** 1.6 * tints.length)]).toArray(color, i * 3);
      // A few bright stars, many faint ones.
      look[i * 2] = 0.22 + random() ** 7 * 1.3;
      look[i * 2 + 1] = random() * 6.283;
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(position, 3));
    geometry.setAttribute('color', new BufferAttribute(color, 3));
    geometry.setAttribute('look', new BufferAttribute(look, 2));

    const material = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uTwinkle: { value: config.twinkle }, uScale: { value: 1 }, uNight: { value: 1 } },
      vertexShader: `
        attribute vec3 color;
        attribute vec2 look;
        uniform float uTime, uTwinkle, uScale, uNight;
        varying vec3 vColor;
        void main() {
          float wave = sin(uTime * (0.8 + fract(look.y * 7.3) * 2.4) + look.y * 9.0);
          float light = look.x * (1.0 - uTwinkle * 0.5 * (0.5 + 0.5 * wave));
          light *= smoothstep(0.02, 0.28, position.y);
          vColor = color * light * 1.7 * uNight;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position * 1900.0, 1.0);
          gl_PointSize = (1.5 + look.x * 2.6) * uScale;
        }`,
      fragmentShader: `
        varying vec3 vColor;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          gl_FragColor = vec4(vColor * exp(-d * d * 3.5) * step(d, 1.0), 1.0);
        }`,
    });
    this.points = new Points(geometry, material);
    this.points.frustumCulled = false;
    this.points.renderOrder = -1;
  }

  update(time: number, pixelHeight: number, night: number): void {
    this.points.visible = night > 0.01;
    this.points.material.uniforms.uNight.value = night * night;
    this.points.material.uniforms.uTime.value = time;
    this.points.material.uniforms.uScale.value = Math.max(pixelHeight / 1000, 0.8);
  }

  dispose(): void {
    this.points.geometry.dispose();
    this.points.material.dispose();
    this.points.removeFromParent();
  }
}
