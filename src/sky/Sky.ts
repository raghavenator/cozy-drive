import {
  BackSide, Color, DirectionalLight, FogExp2, Group, HemisphereLight, Mesh, type Scene, ShaderMaterial,
  SphereGeometry, Vector3, type WebGLRenderer,
} from 'three';
import type { Quality } from '../config/quality';
import type { EnvironmentConfig, MoonConfig, StarsConfig } from '../environments/types';
import { auroraLight, auroraMapGlsl, clearAuroraLight } from './auroraLight';
import { AuroraMap } from './AuroraMap';
import type { LightState } from './DayNight';
import { skyNoise } from './noiseTexture';
import { skyLight } from './skyLight';
import { Stars } from './Stars';

const SHADOW_RANGE = 60;
const SHOOTING_STAR_SECONDS = 1.1;
/** Used at night in places whose signature look is by day. */
const DEFAULT_STARS: StarsConfig = { count: 2200, twinkle: 0.6, shootingEvery: 24 };
const DEFAULT_MOON: MoonConfig = { direction: [0.6, 0.4, 0.5], color: '#f3efe2', size: 0.022 };

/** Everything overhead for one environment: sky dome, aurora, stars, fog, sun or moonlight. */
export class Sky {
  readonly aurora: AuroraMap | null;
  private readonly group = new Group();
  private readonly fog = new FogExp2('#ffffff', 0.003);
  private readonly sun = new DirectionalLight();
  private readonly ambient = new HemisphereLight();
  private readonly dome: Mesh<SphereGeometry, ShaderMaterial>;
  private readonly stars: Stars;
  private readonly starsConfig: StarsConfig;
  private night = 0;
  private readonly sunDirection = new Vector3(0, 1, 0);
  private readonly snapped = new Vector3();
  private nextShot = 6;
  private shotAge = Infinity;

  constructor(private readonly scene: Scene, env: EnvironmentConfig, quality: Quality) {
    clearAuroraLight();
    this.aurora = env.aurora ? new AuroraMap(env.aurora, quality.aurora) : null;
    this.starsConfig = env.stars ?? DEFAULT_STARS;
    this.stars = new Stars(this.starsConfig);
    this.dome = this.createDome(env.moon ?? DEFAULT_MOON);

    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(quality.shadowSize, quality.shadowSize);
    this.sun.shadow.normalBias = 0.03;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.radius = 3;
    const cam = this.sun.shadow.camera;
    cam.left = cam.bottom = -SHADOW_RANGE;
    cam.right = cam.top = SHADOW_RANGE;
    cam.near = 1;
    cam.far = 220;

    scene.fog = this.fog;
    this.group.add(this.dome, this.sun, this.sun.target, this.ambient);
    this.group.add(this.stars.points);
    scene.add(this.group);
  }

  /** `moonFollows` puts the visible moon where the moonlight comes from, for the day/night cycle. */
  light(p: LightState, moonFollows: boolean): void {
    this.sunDirection.copy(p.sunDirection);
    this.night = p.night;
    if (this.aurora) this.aurora.strength = p.night;
    const u = this.dome.material.uniforms;
    u.uTop.value.copy(p.skyTop);
    u.uHorizon.value.copy(p.skyHorizon);
    skyLight.uSkyTop.value.copy(p.skyTop);
    skyLight.uSkyHorizon.value.copy(p.skyHorizon);
    u.uSunDirection.value.copy(p.sunDirection);
    u.uSunColor.value.copy(p.sun).multiplyScalar(p.sunDisc);
    u.uMoonGlow.value = p.night * p.night;
    if (moonFollows && p.night > 0.2) u.uMoonDirection.value.copy(p.sunDirection);
    u.uClouds.value = p.clouds;
    u.uCloudLit.value.copy(p.sun).multiplyScalar(0.12 + 0.3 * p.sunIntensity * (1 - 0.75 * p.night)).lerp(p.skyHorizon, 0.45);
    u.uCloudShade.value.copy(p.skyTop).lerp(p.skyHorizon, 0.65);
    this.fog.color.set(p.skyHorizon);
    this.fog.density = p.fogDensity;
    this.sun.color.set(p.sun);
    this.sun.intensity = p.sunIntensity;
    this.ambient.color.set(p.ambientSky);
    this.ambient.groundColor.set(p.ambientGround);
    this.ambient.intensity = p.ambientIntensity;
  }

  /** Keep the sky around the camera and the shadow area around the car. */
  update(renderer: WebGLRenderer, time: number, dt: number, camera: Vector3, focus: Vector3): void {
    this.aurora?.update(renderer, time);
    skyLight.uTime.value = time;
    this.dome.material.uniforms.uTime.value = time;
    this.stars.update(time, renderer.domElement.height, this.night);
    this.updateShootingStar(dt);
    this.dome.position.copy(camera);
    this.stars.points.position.copy(camera);
    // Moving in coarse steps hides shadow edge shimmer.
    this.snapped.copy(focus).divideScalar(4).round().multiplyScalar(4);
    this.sun.target.position.copy(this.snapped);
    this.sun.position.copy(this.sunDirection).multiplyScalar(110).add(this.snapped);
  }

  dispose(): void {
    clearAuroraLight();
    this.aurora?.dispose();
    this.stars.dispose();
    this.dome.geometry.dispose();
    this.dome.material.dispose();
    this.sun.dispose();
    this.scene.remove(this.group);
  }

  private updateShootingStar(dt: number): void {
    if (this.night < 0.8) return;
    const u = this.dome.material.uniforms;
    this.nextShot -= dt;
    if (this.nextShot <= 0) {
      this.nextShot = this.starsConfig.shootingEvery * (0.5 + Math.random());
      this.shotAge = 0;
      // Mostly ahead of the car, at a height the chase camera can see.
      const azimuth = (Math.random() - 0.5) * 1.6;
      const from = new Vector3(Math.sin(azimuth), 0.3 + Math.random() * 0.2, Math.cos(azimuth)).normalize();
      const to = from.clone().add(new Vector3((Math.random() < 0.5 ? -1 : 1) * 0.42, -0.17, 0)).normalize();
      u.uShotFrom.value.copy(from);
      u.uShotTo.value.copy(to);
    }
    this.shotAge += dt;
    u.uShot.value = Math.min(this.shotAge / SHOOTING_STAR_SECONDS, 2);
  }

  private createDome(moon: MoonConfig): Mesh<SphereGeometry, ShaderMaterial> {
    const material = new ShaderMaterial({
      side: BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uAuroraMap: auroraLight.uAuroraMap,
        uTop: { value: new Color() },
        uHorizon: { value: new Color() },
        uMoonDirection: { value: new Vector3(...moon.direction).normalize() },
        uMoonColor: { value: new Color(moon.color) },
        uMoonSize: { value: moon.size },
        uMoonGlow: { value: 1 },
        uSunDirection: { value: new Vector3(0, 1, 0) },
        uSunColor: { value: new Color() },
        uNoise: { value: skyNoise() },
        uTime: { value: 0 },
        uClouds: { value: 0 },
        uCloudLit: { value: new Color() },
        uCloudShade: { value: new Color() },
        uShotFrom: { value: new Vector3(0, 1, 0) },
        uShotTo: { value: new Vector3(0, 1, 0) },
        uShot: { value: 2 },
      },
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        uniform sampler2D uAuroraMap;
        uniform vec3 uTop, uHorizon, uMoonDirection, uMoonColor, uShotFrom, uShotTo;
        uniform sampler2D uNoise;
        uniform vec3 uSunDirection, uSunColor, uCloudLit, uCloudShade;
        uniform float uMoonSize, uMoonGlow, uShot, uTime, uClouds;
        varying vec3 vDir;
        ${auroraMapGlsl}
        void main() {
          vec3 dir = normalize(vDir);
          float h = max(dir.y, 0.0);
          vec3 color = mix(uHorizon, uTop, 1.0 - exp(-h * 3.2));

          // No mipmaps here: the compass seam would show as a line.
          color += textureLod(uAuroraMap, auroraUv(dir), 0.0).rgb;

          float toMoon = acos(clamp(dot(dir, uMoonDirection), -1.0, 1.0));
          float disc = 1.0 - smoothstep(uMoonSize * 0.94, uMoonSize, toMoon);
          color += uMoonGlow * uMoonColor * (disc * 1.6 + 0.16 * exp(-toMoon * 9.0) + 0.25 * exp(-toMoon * 45.0));

          float toSun = acos(clamp(dot(dir, uSunDirection), -1.0, 1.0));
          color += uSunColor * (0.16 * exp(-toSun * 2.2) + 0.35 * exp(-toSun * 9.0));
          float sun = 1.0 - smoothstep(0.034, 0.038, toSun);

          if (uClouds > 0.01) {
            vec2 p = dir.xz / (dir.y + 0.14) * 0.045 + uTime * vec2(0.00035, 0.0002);
            float broad = textureLod(uNoise, p, 0.0).r;
            float fine = textureLod(uNoise, p * 3.1 + 0.4, 0.0).g;
            float body = broad * 0.72 + fine * 0.28;
            float edge = mix(0.66, 0.36, uClouds);
            float cover = smoothstep(edge, edge + 0.13, body) * smoothstep(0.015, 0.2, dir.y);
            // Brighter where the cloud thins out toward the sun.
            float sunward = textureLod(uNoise, p + normalize(uSunDirection.xz + 1e-4) * 0.012, 0.0).r;
            float lit = clamp(0.55 + (broad - sunward) * 5.0 + (1.0 - cover) * 0.25, 0.0, 1.0);
            vec3 cloud = mix(uCloudShade, uCloudLit, lit) + uSunColor * 0.25 * exp(-toSun * 4.0);
            color = mix(color, cloud, cover * 0.85);
            sun *= 1.0 - cover * 0.8;
          }
          color += mix(uSunColor, vec3(max(uSunColor.r, max(uSunColor.g, uSunColor.b))), 0.65) * sun * 5.0;

          if (uShot < 1.5) {
            vec3 path = uShotTo - uShotFrom;
            float along = dot(dir - uShotFrom, path) / dot(path, path);
            float off = length(dir - uShotFrom - path * along);
            float head = uShot * 1.25;
            float tail = smoothstep(head - 0.45, head, along) * step(along, head);
            float life = smoothstep(0.0, 0.12, uShot) * (1.0 - smoothstep(0.6, 1.05, uShot));
            color += vec3(0.85, 0.95, 1.0) * 2.6 * tail * tail * life * exp(-pow(off / 0.0016, 2.0));
          }

          // Tiny noise hides banding in the dark gradient.
          float grain = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
          gl_FragColor = vec4(color + (grain - 0.5) / 255.0, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    const dome = new Mesh(new SphereGeometry(2000, 48, 24), material);
    dome.frustumCulled = false;
    dome.renderOrder = -2;
    return dome;
  }
}
