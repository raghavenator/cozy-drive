import {
  Color, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping,
  ShaderMaterial, WebGLRenderTarget, type WebGLRenderer,
} from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import type { AuroraConfig } from '../environments/types';
import { auroraLight, auroraMapGlsl } from './auroraLight';
import { skyNoise } from './noiseTexture';

/** Redraws per second. The aurora moves slowly, so this saves a lot of work. */
const RATE = 30;

/**
 * Draws the aurora into a texture that covers the sky.
 *
 * The curtains are thin noise contours on the ground plan of the upper
 * atmosphere, stood up by stacking many horizontal slices. Looking through the
 * stack gives tall folded sheets, sharp at the bottom and fading upward.
 */
export class AuroraMap {
  private readonly target: WebGLRenderTarget;
  private readonly material: ShaderMaterial;
  private readonly quad: FullScreenQuad;
  private lastDraw = -1;
  /** 0..1, fades the whole display for daytime. */
  strength = 1;

  constructor(readonly config: AuroraConfig, size: { width: number; height: number; slices: number }) {
    this.target = new WebGLRenderTarget(size.width, size.height, {
      type: HalfFloatType, depthBuffer: false, generateMipmaps: true,
      minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, wrapS: RepeatWrapping,
    });
    this.material = new ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      defines: { SLICES: size.slices },
      uniforms: {
        uNoise: { value: skyNoise() },
        uTime: { value: 0 },
        uLow: { value: new Color() },
        uMid: { value: new Color() },
        uHigh: { value: new Color() },
        uBrightness: { value: 1 },
        uFolds: { value: 1 },
        uWidth: { value: 1 },
        uCoverage: { value: 0.5 },
        uStreaks: { value: 0.5 },
        uHeight: { value: 1 },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }`,
      fragmentShader: `
        uniform sampler2D uNoise;
        uniform float uTime, uBrightness, uFolds, uWidth, uCoverage, uStreaks, uHeight;
        uniform vec3 uLow, uMid, uHigh;
        varying vec2 vUv;
        ${auroraMapGlsl}

        /** Average of a soft line of this width between two field values, so thin ribbons never fall between slices. */
        float lineBetween(float a, float b, float width) {
          float gap = b - a;
          if (abs(gap) < width * 0.05) return exp(-(b * b) / (width * width));
          return 0.886 * width * (tanh(1.2 * b / width) - tanh(1.2 * a / width)) / gap;
        }

        vec4 noise(vec2 p) { return textureLod(uNoise, p, 0.0); }

        void main() {
          vec3 dir = auroraDirection(vUv);
          // Lifting the view a little brings curtains close to the horizon.
          float up = dir.y * 1.25 + 0.15;
          vec3 sum = vec3(0.0);
          float last = 0.0;

          for (int i = 0; i < SLICES; i++) {
            float s = (float(i) + 0.5) / float(SLICES);
            float rise = s * s * 0.35 + s * 0.65;
            vec2 p = dir.xz * ((1.0 + rise * 1.1 * uHeight) / up) * 0.042;

            // Slow folding: one noise field bends another.
            vec2 bend = noise(p * 0.7 + vec2(0.0065, -0.004) * uTime).rg - 0.5;
            vec2 fine = noise(p * 2.3 + vec2(-0.011, 0.009) * uTime).ba - 0.5;
            vec2 q = p + (bend * 0.17 + fine * 0.026) * uFolds;

            // A ribbon follows wherever the field crosses its middle value.
            float field = noise(q + vec2(0.0022, 0.0034) * uTime).b - 0.5;
            if (i == 0) last = field;
            float ribbon = lineBetween(last, field, 0.0125 * uWidth);
            float veil = lineBetween(last, field, 0.06 * uWidth) * 0.1;
            last = field;

            float patches = noise(p * 0.33 + vec2(0.003, 0.002) * uTime).a;
            patches = smoothstep(0.66 - uCoverage * 0.38, 0.8 - uCoverage * 0.38, patches);

            // Streaks: brightness varies along the ribbon, so each one is a vertical ray.
            float ray = noise(q * 9.0 + vec2(0.05, -0.035) * uTime).r;
            float ray2 = noise(q * 27.0 - vec2(0.09, 0.06) * uTime).g;
            float streak = mix(1.0, smoothstep(0.28, 0.72, ray) * 1.5 * (0.55 + 0.9 * ray2), uStreaks);

            // Crisp lower edge, long soft fade upward. Bright rays reach higher.
            float profile = smoothstep(0.0, 0.05, s) * exp(-s * mix(6.5, 2.6, smoothstep(0.3, 0.7, ray)));
            profile += 0.9 * exp(-pow((s - 0.045) / 0.04, 2.0));

            vec3 hue = mix(uLow, uMid, smoothstep(0.1, 0.38, s));
            hue = mix(hue, uHigh, smoothstep(0.3, 0.75, s));
            // A faint rosy hem under the green, as in strong displays.
            hue = mix(hue, uHigh * 0.8 + vec3(0.25, 0.0, 0.05), 0.35 * (1.0 - smoothstep(0.0, 0.05, s)));
            sum += hue * (ribbon * streak + veil) * patches * profile;
          }

          // Distant curtains cross more slices per pixel, so even that out.
          float gain = 15.0 / float(SLICES) * mix(0.55, 1.0, smoothstep(0.15, 0.6, up));
          float edge = smoothstep(0.015, 0.1, dir.y);
          // Strongest ahead on the way north, calmer behind.
          float ahead = 0.62 + 0.38 * smoothstep(-0.7, 0.6, dir.z);
          float shimmer = 0.93 + 0.07 * sin(uTime * 0.9 + dir.x * 4.0);
          sum *= gain * edge * ahead * shimmer * uBrightness;
          gl_FragColor = vec4(sum / (1.0 + 0.22 * dot(sum, vec3(0.333))), 1.0);
        }`,
    });
    this.quad = new FullScreenQuad(this.material);
    this.target.texture.generateMipmaps = true;
    this.applyConfig();
  }

  applyConfig(): void {
    const u = this.material.uniforms;
    const c = this.config;
    u.uLow.value.set(c.low);
    u.uMid.value.set(c.mid);
    u.uHigh.value.set(c.high);
    u.uBrightness.value = c.brightness;
    u.uFolds.value = c.folds;
    u.uWidth.value = c.width;
    u.uCoverage.value = c.coverage;
    u.uStreaks.value = c.streaks;
    u.uHeight.value = c.height;
    auroraLight.uAuroraMap.value = this.target.texture;
    auroraLight.uSnowGlow.value = c.snowGlow;
    auroraLight.uIceGlow.value = c.iceGlow;
  }

  update(renderer: WebGLRenderer, time: number): void {
    if (time - this.lastDraw < 1 / RATE && time >= this.lastDraw) return;
    const { uBrightness } = this.material.uniforms;
    const brightness = this.config.brightness * this.strength;
    // Already drawn black, so there is nothing to do until night.
    if (brightness < 0.005 && uBrightness.value === 0) return;
    uBrightness.value = brightness < 0.005 ? 0 : brightness;
    this.lastDraw = time;
    this.material.uniforms.uTime.value = time * this.config.speed + 40;
    const previous = renderer.getRenderTarget();
    renderer.setRenderTarget(this.target);
    this.quad.render(renderer);
    renderer.setRenderTarget(previous);
  }

  dispose(): void {
    this.target.dispose();
    this.material.dispose();
    this.quad.dispose();
  }
}
