import { Color, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, Vector3 } from 'three';
import { seededRandom } from '../core/random';
import { plantGeometry } from './plantGeometry';
import type { Terrain } from './Terrain';

/** The rocks to weave between on a climb. */
export function createBoulders(terrain: Terrain, color: string): InstancedMesh {
  const { boulders } = terrain.climb!;
  const mesh = new InstancedMesh(plantGeometry('rock', true), new MeshStandardMaterial({ vertexColors: true, roughness: 1 }), Math.max(boulders.length, 1));
  const random = seededRandom(terrain.seed + 5);
  const matrix = new Matrix4();
  const position = new Vector3();
  const rotation = new Quaternion();
  const scale = new Vector3();
  const up = new Vector3(0, 1, 0);
  const tint = new Color();
  boulders.forEach(({ x, z, radius }, i) => {
    const size = radius * 1.25;
    position.set(x, terrain.heightAt(x, z) - 0.1, z);
    matrix.compose(position, rotation.setFromAxisAngle(up, random() * 6.3), scale.set(size, size * 1.15, size));
    mesh.setMatrixAt(i, matrix);
    mesh.setColorAt(i, tint.set(color).multiplyScalar(0.95 + random() * 0.15));
  });
  mesh.count = boulders.length;
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  return mesh;
}
