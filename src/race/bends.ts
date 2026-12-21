import { raceConfig as c } from '../config/race';
import type { Terrain } from '../world/Terrain';

/** A sharp stretch of trail, in metres along it. `side` is where it turns: 1 = toward +x (left), -1 = right. */
export interface Bend { from: number; to: number; side: number; sharpness: number }

/** The sharpest bends of a trail, well apart, in the order the cars meet them. */
export function findBends({ route, goal }: Terrain): Bend[] {
  const heading = (z: number) => Math.atan2(route.xAt(z + 10) - route.xAt(z - 10), 20);
  const found: { z: number; turn: number }[] = [];
  for (let z = c.bendMargin; z < goal.z - c.bendMargin; z += 4) found.push({ z, turn: heading(z + 25) - heading(z - 25) });
  found.sort((a, b) => Math.abs(b.turn) - Math.abs(a.turn));
  const bends: Bend[] = [];
  for (const { z, turn } of found) {
    if (bends.length >= c.maxBends || Math.abs(turn) < c.bendSharpness) break;
    if (bends.some((b) => Math.abs(b.from + 25 - z) < c.bendSpacing)) continue;
    bends.push({ from: z - 25, to: z + 25, side: Math.sign(turn), sharpness: Math.abs(turn) });
  }
  return bends.sort((a, b) => a.from - b.from);
}
