import {
  BlendFunction, BloomEffect, Effect, EffectComposer, EffectPass, NoiseEffect, RenderPass, TiltShiftEffect,
  ToneMappingEffect, ToneMappingMode, VignetteEffect,
} from 'postprocessing';
import { HalfFloatType, type PerspectiveCamera, type Scene, Uniform, type WebGLRenderer } from 'three';
import type { GradeConfig } from '../environments/types';

/** Warmth, saturation and contrast in one cheap step. */
class ColorGrade extends Effect {
  constructor() {
    super('ColorGrade', `
      uniform float warmth;
      uniform float saturation;
      uniform float contrast;
      void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
        vec3 c = inputColor.rgb * vec3(1.0 + warmth, 1.0 + warmth * 0.2, 1.0 - warmth);
        float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
        c = mix(vec3(luma), c, 1.0 + saturation);
        c = (c - 0.4) * (1.0 + contrast) + 0.4;
        outputColor = vec4(clamp(c, 0.0, 1.0), inputColor.a);
      }`, {
      uniforms: new Map([
        ['warmth', new Uniform(0)], ['saturation', new Uniform(0)], ['contrast', new Uniform(0)],
      ]),
    });
  }

  set(name: 'warmth' | 'saturation' | 'contrast', value: number): void {
    this.uniforms.get(name)!.value = value;
  }
}

/** Turns the raw frame into the finished picture: bloom, tone, grade, vignette and grain. */
export class PostFx {
  private readonly composer: EffectComposer;
  private readonly bloom = new BloomEffect({ mipmapBlur: true, luminanceSmoothing: 0.35, radius: 0.72 });
  private readonly grade = new ColorGrade();
  private readonly vignette = new VignetteEffect({ offset: 0.28, darkness: 0.4 });
  private readonly grain = new NoiseEffect({ blendFunction: BlendFunction.OVERLAY, premultiply: false });
  private readonly miniaturePass: EffectPass;

  constructor(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, multisampling: number) {
    this.composer = new EffectComposer(renderer, { frameBufferType: HalfFloatType, multisampling });
    this.composer.addPass(new RenderPass(scene, camera));
    this.miniaturePass = new EffectPass(
      camera, new TiltShiftEffect({ offset: -0.12, focusArea: 0.5, feather: 0.32, resolutionScale: 0.5 }),
    );
    this.composer.addPass(this.miniaturePass);
    this.composer.addPass(new EffectPass(
      camera, this.bloom, new ToneMappingEffect({ mode: ToneMappingMode.NEUTRAL }), this.grade, this.vignette, this.grain,
    ));
  }

  apply(g: GradeConfig): void {
    this.bloom.intensity = g.bloom;
    this.bloom.luminanceMaterial.threshold = g.bloomThreshold;
    this.grade.set('warmth', g.warmth);
    this.grade.set('saturation', g.saturation);
    this.grade.set('contrast', g.contrast);
    this.vignette.darkness = g.vignette;
    this.grain.blendMode.opacity.value = g.grain;
  }

  setMiniature(on: boolean): void {
    this.miniaturePass.enabled = on;
  }

  setMultisampling(samples: number): void {
    this.composer.multisampling = samples;
  }

  setSize(width: number, height: number): void {
    this.composer.setSize(width, height, false);
  }

  render(dt: number): void {
    this.composer.render(dt);
  }
}
