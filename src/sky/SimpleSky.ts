import {
  BackSide, Color, DirectionalLight, FogExp2, HemisphereLight, Mesh, type Scene, ShaderMaterial,
  SphereGeometry, Vector3,
} from 'three';
import type { LightingPreset } from '../environments/types';

const SHADOW_RANGE = 60;
const SHADOW_SIZE = 2048;

/** Gradient sky, fog, sun and ambient light from one preset. */
export class SimpleSky {
  private readonly fog = new FogExp2('#ffffff', 0.003);
  private readonly sun = new DirectionalLight();
  private readonly ambient = new HemisphereLight();
  private readonly dome: Mesh<SphereGeometry, ShaderMaterial>;
  private readonly sunDirection = new Vector3(0, 1, 0);
  private readonly snapped = new Vector3();

  constructor(scene: Scene) {
    this.dome = new Mesh(
      new SphereGeometry(2000, 32, 20),
      new ShaderMaterial({
        side: BackSide,
        depthWrite: false,
        fog: false,
        uniforms: { top: { value: new Color() }, horizon: { value: new Color() } },
        vertexShader: `
          varying vec3 vDir;
          void main() {
            vDir = position;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }`,
        fragmentShader: `
          uniform vec3 top;
          uniform vec3 horizon;
          varying vec3 vDir;
          void main() {
            float h = max(normalize(vDir).y, 0.0);
            gl_FragColor = vec4(mix(horizon, top, 1.0 - exp(-h * 3.2)), 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }),
    );
    this.dome.frustumCulled = false;
    this.dome.renderOrder = -1;

    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(SHADOW_SIZE, SHADOW_SIZE);
    this.sun.shadow.normalBias = 0.03;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.radius = 3;
    const cam = this.sun.shadow.camera;
    cam.left = cam.bottom = -SHADOW_RANGE;
    cam.right = cam.top = SHADOW_RANGE;
    cam.near = 1;
    cam.far = 220;

    scene.fog = this.fog;
    scene.add(this.dome, this.sun, this.sun.target, this.ambient);
  }

  apply(p: LightingPreset): void {
    this.sunDirection.set(...p.sunDirection).normalize();
    this.dome.material.uniforms.top.value.set(p.skyTop);
    this.dome.material.uniforms.horizon.value.set(p.skyHorizon);
    this.fog.color.set(p.skyHorizon);
    this.fog.density = p.fogDensity;
    this.sun.color.set(p.sun);
    this.sun.intensity = p.sunIntensity;
    this.ambient.color.set(p.ambientSky);
    this.ambient.groundColor.set(p.ambientGround);
    this.ambient.intensity = p.ambientIntensity;
  }

  setFog(density: number): void {
    this.fog.density = density;
  }

  /** Keep the sky around the camera and the shadow area around the car. */
  update(cameraPosition: Vector3, focus: Vector3): void {
    this.dome.position.copy(cameraPosition);
    // Moving in coarse steps hides shadow edge shimmer.
    this.snapped.copy(focus).divideScalar(4).round().multiplyScalar(4);
    this.sun.target.position.copy(this.snapped);
    this.sun.position.copy(this.sunDirection).multiplyScalar(110).add(this.snapped);
  }
}
