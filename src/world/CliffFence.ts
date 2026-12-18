import { BoxGeometry, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, Vector3 } from 'three';
import type { Terrain } from './Terrain';

const SPACING = 3.6;
/** Metres of fence past each end of the trail. */
const EXTRA = 700;

/** A weathered post and rail fence along the cliff edge. */
export class CliffFence {
  readonly mesh: InstancedMesh;

  constructor(terrain: Terrain) {
    const { length } = terrain.env.trail;
    const points: Vector3[] = [];
    for (let z = -EXTRA; z <= length + EXTRA; z += SPACING) {
      const x = terrain.fenceX(z);
      points.push(new Vector3(x, terrain.heightAt(x, z), z));
    }
    const material = new MeshStandardMaterial({ color: '#b7a48a', roughness: 1 });
    this.mesh = new InstancedMesh(new BoxGeometry(1, 1, 1), material, points.length * 3);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;

    const matrix = new Matrix4();
    const position = new Vector3();
    const rotation = new Quaternion();
    const scale = new Vector3();
    const along = new Vector3();
    let n = 0;
    points.forEach((p, i) => {
      matrix.compose(position.copy(p).setY(p.y + 0.4), rotation.identity(), scale.set(0.14, 1.3, 0.14));
      this.mesh.setMatrixAt(n++, matrix);
      const next = points[i + 1];
      if (!next) return;
      along.subVectors(next, p);
      rotation.setFromUnitVectors(FORWARD, scale.copy(along).normalize());
      for (const height of [0.5, 0.88]) {
        position.copy(p).addScaledVector(along, 0.5).y += height;
        matrix.compose(position, rotation, scale.set(0.05, 0.11, along.length()));
        this.mesh.setMatrixAt(n++, matrix);
      }
    });
    this.mesh.count = n;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as MeshStandardMaterial).dispose();
    this.mesh.dispose();
  }
}

const FORWARD = new Vector3(0, 0, 1);
