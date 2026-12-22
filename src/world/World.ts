import { Group, type InstancedMesh, Mesh, type MeshStandardMaterial, Vector3 } from 'three';
import type { EnvironmentConfig } from '../environments/types';
import { createBoulders } from './Boulders';
import { CliffFence } from './CliffFence';
import { Foliage, type Solid } from './Foliage';
import { GoalMarker } from './GoalMarker';
import { createLandmarks, type Landmark } from './landmarks';
import { Ocean } from './Ocean';
import { Terrain } from './Terrain';
import { CHUNK_SIZE, TerrainChunks } from './TerrainChunks';

/** One generated place: land, trail, plants, landmarks and the goal. */
export class World {
  readonly group = new Group();
  readonly terrain: Terrain;
  readonly marker: GoalMarker;
  /** Where the car parks at B. */
  readonly goal: Vector3;
  /** Middle of the lookout, for the arrival camera. */
  readonly lookout: Vector3;
  readonly arrivalView: number;
  private readonly chunks: TerrainChunks;
  private readonly foliage: Foliage;
  private readonly landmarks: Landmark[];
  private readonly landmarkSolids: Solid[] = [];
  private readonly ocean: Ocean | null = null;
  private readonly fence: CliffFence | null = null;
  private readonly boulders: InstancedMesh | null = null;
  private cell = '';

  constructor(readonly env: EnvironmentConfig, readonly seed: number, density = 1) {
    this.terrain = new Terrain(env, seed);
    const { goal, ground } = this.terrain;
    this.goal = new Vector3(goal.x, ground.heightAt(goal.x, goal.z), goal.z);
    this.chunks = new TerrainChunks(this.terrain);
    this.foliage = new Foliage(this.terrain, density);
    this.marker = new GoalMarker(env.markerColor);
    this.marker.group.position.copy(this.goal);

    this.landmarks = createLandmarks(env);
    this.place(this.landmarks[0], -9.5, 1);
    this.arrivalView = this.landmarks[1].view ?? 1;
    this.lookout = this.place(this.landmarks[1], goal.x + 11, goal.z + 9);
    this.group.add(this.chunks.group, this.foliage.group, this.marker.group);
    if (env.trail.climb) {
      this.boulders = createBoulders(this.terrain, env.trail.climb.rockColor);
      this.group.add(this.boulders);
    }
    if (env.terrain.coast) {
      this.ocean = new Ocean(this.terrain.seaLevel!, env.terrain.coast);
      this.fence = new CliffFence(this.terrain);
      this.group.add(this.ocean.mesh, this.fence.mesh);
    }
  }

  /** Build everything around a point now, for a clean start. */
  prepare(position: Vector3): void {
    this.follow(position);
    this.chunks.work(Infinity);
  }

  update(time: number, dt: number, car: Vector3, camera: Vector3): void {
    this.follow(car);
    this.chunks.work(2);
    this.foliage.work(1);
    this.foliage.update(time, car);
    this.marker.update(time, camera, dt);
    this.ocean?.update(camera);
    for (const landmark of this.landmarks) landmark.update(time);
  }

  /** Take the boulders off a climb, or put them back. */
  clearTrail(cleared: boolean): void {
    if (!this.boulders) return;
    this.terrain.climb!.cleared = cleared;
    this.boulders.visible = !cleared;
  }

  /** Things the car should nudge against near a point. */
  forEachSolid(x: number, z: number, visit: (solid: Solid) => void): void {
    this.foliage.forEachSolid(x, z, 5, visit);
    this.landmarkSolids.forEach(visit);
    this.terrain.climb?.boulders.forEach(visit);
    const edge = this.terrain.edgeSolid(x, z);
    if (edge) visit(edge);
  }

  dispose(): void {
    this.chunks.dispose();
    this.foliage.dispose();
    this.ocean?.dispose();
    this.fence?.dispose();
    if (this.boulders) {
      this.boulders.geometry.dispose();
      (this.boulders.material as MeshStandardMaterial).dispose();
      this.boulders.dispose();
    }
    for (const root of [this.marker.group, ...this.landmarks.map((l) => l.group)]) {
      root.traverse((o) => {
        if (!(o instanceof Mesh)) return;
        o.geometry.dispose();
        (o.material as MeshStandardMaterial).dispose();
      });
    }
    this.group.removeFromParent();
  }

  private place(landmark: Landmark, x: number, z: number): Vector3 {
    const y = this.terrain.ground.heightAt(x, z);
    landmark.group.position.set(x, y, z);
    this.group.add(landmark.group);
    for (const s of landmark.solids) this.landmarkSolids.push({ x: x + s.x, z: z + s.z, radius: s.radius });
    return landmark.group.position;
  }

  private follow(position: Vector3): void {
    const cx = Math.floor(position.x / CHUNK_SIZE);
    const cz = Math.floor(position.z / CHUNK_SIZE);
    const cell = `${cx},${cz}`;
    if (cell === this.cell) return;
    this.cell = cell;
    this.chunks.recenter(cx, cz);
    this.foliage.recenter(cx, cz);
  }
}
