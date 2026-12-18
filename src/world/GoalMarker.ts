import { Color, CylinderGeometry, DoubleSide, Group, Mesh, RingGeometry, ShaderMaterial, type Vector3 } from 'three';
import { damp } from '../core/math';

/** A soft column of light and a pulsing ring at the destination. Ignores fog, so it shows from anywhere. */
export class GoalMarker {
  readonly group = new Group();
  private readonly column: Mesh<CylinderGeometry, ShaderMaterial>;
  private readonly ring: Mesh<RingGeometry, ShaderMaterial>;
  private strength = 1;
  /** Fades out once the drive is complete. */
  active = true;

  constructor(color: string) {
    const create = (fragment: string) => new ShaderMaterial({
      transparent: true, depthWrite: false, side: DoubleSide, fog: false,
      uniforms: { uColor: { value: new Color(color) }, uTime: { value: 0 }, uStrength: { value: 1 } },
      vertexShader: `
        varying vec2 vUv;
        varying float vFacing;
        void main() {
          vUv = uv;
          vec4 view = modelViewMatrix * vec4(position, 1.0);
          vFacing = abs(dot(normalize(normalMatrix * normal), normalize(view.xyz)));
          gl_Position = projectionMatrix * view;
        }`,
      fragmentShader: `
        uniform vec3 uColor;
        uniform float uTime;
        uniform float uStrength;
        varying vec2 vUv;
        varying float vFacing;
        void main() {
          float a;
          ${fragment}
          gl_FragColor = vec4(uColor, a * uStrength);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });

    this.column = new Mesh(
      new CylinderGeometry(1.6, 1.6, 90, 32, 1, true).translate(0, 45, 0),
      create('a = pow(clamp(1.0 - vUv.y, 0.0, 1.0), 1.6) * vFacing * vFacing * (0.66 + 0.08 * sin(uTime * 1.4 - vUv.y * 9.0));'),
    );
    this.ring = new Mesh(
      new RingGeometry(0.2, 6, 64).rotateX(-Math.PI / 2).translate(0, 0.12, 0),
      create(`float r = length(vUv - 0.5) * 2.0;
          float wave = fract(uTime * 0.22);
          a = 0.5 * exp(-pow((r - 0.62) / 0.05, 2.0))
            + 0.45 * (1.0 - wave) * exp(-pow((r - wave) / 0.07, 2.0));`),
    );
    this.column.renderOrder = this.ring.renderOrder = 2;
    this.group.add(this.column, this.ring);
  }

  update(time: number, camera: Vector3, dt: number): void {
    this.strength = damp(this.strength, this.active ? 1 : 0, 1.5, dt);
    for (const mesh of [this.column, this.ring]) {
      mesh.material.uniforms.uTime.value = time;
      mesh.material.uniforms.uStrength.value = this.strength;
      mesh.visible = this.strength > 0.01;
    }
    // Widen with distance so the column never thins to nothing.
    const width = 1 + this.group.position.distanceTo(camera) / 260;
    this.column.scale.set(width, 1, width);
  }
}
