/** The AI driver: what it sees of the road, and the small network that turns that into steering and pedal. */
import { raceConfig } from '../../src/config/race';
import { clamp } from '../../src/core/math';
import type { VehiclePhysics } from '../../src/vehicle/VehiclePhysics';
import type { Terrain } from '../../src/world/Terrain';

/** Metres ahead at which it sees where the trail goes. */
const LOOKS = [6, 12, 18, 25, 35, 50, 70];

/** What it was asked to do. The game's autopilot has these too. */
export interface Orders {
  /** Speed on a straight, m/s. */
  cruise: number;
  /** Extra speed from a boost or an overtake. */
  rush: number;
  /** Metres to keep to the left of the trail's middle. */
  lane: number;
}

/** Nodes per layer: what it sees, two hidden layers, then steering and pedal. */
export const LAYERS = [LOOKS.length + 9, 32, 32, 2];
export const WEIGHTS = LAYERS.slice(1).reduce((sum, size, i) => sum + size * (LAYERS[i] + 1), 0);

/** Decisions are this many physics steps apart, so 20 a second. */
export const HOLD = 6;

/** What the driver sees, each scaled to about -1..1. The road comes as angles: how far left or right each point is. */
export function look(car: VehiclePhysics, terrain: Terrain, orders: Orders): number[] {
  const { position: { x, z }, forward, left, velocity } = car;
  const { route, goal } = terrain;
  const road = LOOKS.map((d) => {
    const dx = route.xAt(z + d) - x;
    return Math.atan2(dx * left.x + d * left.z, dx * forward.x + d * forward.z) / 0.6;
  });
  return [
    ...road.map((angle) => clamp(angle, -5, 5)),
    clamp((x - route.xAt(z)) / 6, -3, 3),
    car.forwardSpeed / 25,
    clamp(velocity.dot(left) / 5, -3, 3),
    clamp(car.angularVelocity.y, -3, 3),
    clamp((goal.z - z) / 120, 0, 1),
    // A rocky climb, where the car has to take it easy.
    terrain.climb ? 1 : 0,
    orders.lane / raceConfig.lane,
    orders.cruise / 25,
    orders.rush / 12,
  ];
}

/** Every node's value, layer by layer. Reused between calls to stay quick. */
export const createNodes = () => LAYERS.map((size) => new Float64Array(size));

/** Runs the network. The last layer holds steering and pedal, both -1..1. */
export function run(weights: ArrayLike<number>, seen: ArrayLike<number>, nodes: Float64Array[]): Float64Array {
  nodes[0].set(seen);
  let at = 0;
  for (let l = 1; l < LAYERS.length; l++) {
    const from = nodes[l - 1], to = nodes[l];
    for (let j = 0; j < to.length; j++) {
      let sum = weights[at++];
      for (let i = 0; i < from.length; i++) sum += from[i] * weights[at++];
      to[j] = Math.tanh(sum);
    }
  }
  return nodes[LAYERS.length - 1];
}
