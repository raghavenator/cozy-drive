import { Color, Mesh, MeshStandardMaterial, PlaneGeometry, type Vector3 } from 'three';
import type { CoastConfig } from '../environments/types';
import { skyLight } from '../sky/skyLight';

/** Open sea: one flat sheet that follows the camera, with waves drawn in the shading. */
export class Ocean {
  readonly mesh: Mesh<PlaneGeometry, MeshStandardMaterial>;

  constructor(level: number, coast: CoastConfig) {
    const material = new MeshStandardMaterial({ color: coast.deep, roughness: 0.28 });
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, skyLight, { uShallow: { value: new Color(coast.shallow) } });
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vSea;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSea = (modelMatrix * vec4(position, 1.0)).xyz;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
          uniform float uTime;
          uniform vec3 uShallow, uSkyTop, uSkyHorizon;
          varying vec3 vSea;
          vec2 seaSlope;
          /** Slope of one travelling wave. */
          vec2 wave(vec2 dir, float length, float height, float speed) {
            float k = 6.2832 / length;
            // Bending the crests keeps them from looking like a ruler drew them.
            float bend = 1.5 * sin(dot(vSea.xz, vec2(-dir.y, dir.x)) * k * 0.31 + length) + 0.9 * sin(dot(vSea.xz, dir.yx) * k * 0.17);
            return dir * cos(dot(vSea.xz, dir) * k + bend + uTime * speed) * height * k;
          }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          {
            float range = distance(vSea, cameraPosition);
            float fine = 1.0 - smoothstep(60.0, 320.0, range);
            float broad = 1.0 - smoothstep(250.0, 900.0, range);
            seaSlope = broad * (wave(vec2(0.86, 0.51), 31.0, 0.34, 1.1) + wave(vec2(0.62, -0.78), 19.0, 0.2, 1.4));
            seaSlope += fine * (wave(vec2(0.97, 0.24), 8.3, 0.075, 2.1) + wave(vec2(0.3, 0.95), 5.1, 0.045, 2.6)
                      + wave(vec2(-0.5, 0.87), 2.9, 0.02, 3.3));
            diffuseColor.rgb = mix(diffuseColor.rgb, uShallow, clamp(0.28 + seaSlope.x * 1.6, 0.0, 0.8));
          }`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          normal = normalize((viewMatrix * vec4(normalize(vec3(-seaSlope.x, 1.0, -seaSlope.y)), 0.0)).xyz);`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          {
            vec3 toEye = normalize(cameraPosition - vSea);
            vec3 up = normalize(vec3(-seaSlope.x, 1.0, -seaSlope.y));
            float fresnel = 0.04 + 0.7 * pow(1.0 - max(dot(toEye, up), 0.0), 4.0);
            float height = max(reflect(-toEye, up).y, 0.0);
            totalEmissiveRadiance += mix(uSkyHorizon, uSkyTop, 1.0 - exp(-height * 3.2)) * fresnel;
            diffuseColor.rgb *= 1.0 - fresnel;
          }`);
    };
    this.mesh = new Mesh(new PlaneGeometry(5000, 5000).rotateX(-Math.PI / 2), material);
    this.mesh.position.y = level;
    this.mesh.frustumCulled = false;
  }

  update(camera: Vector3): void {
    this.mesh.position.x = camera.x;
    this.mesh.position.z = camera.z;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
