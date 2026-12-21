import type { VehiclePhysics } from '../vehicle/VehiclePhysics';

/** Softly keeps two cars apart. Each car counts as three circles along its length. */
export function bump(a: VehiclePhysics, b: VehiclePhysics): void {
  if (a.isResetting || b.isResetting || Math.abs(a.position.y - b.position.y) > 2) return;
  const reach = (car: VehiclePhysics, end: number) => end * (car.config.shape.wheelbase / 2 + 0.2);
  const radius = (a.config.shape.width + b.config.shape.width) / 2;
  const share = b.config.mass / (a.config.mass + b.config.mass);
  for (const endA of [1, 0, -1]) {
    for (const endB of [1, 0, -1]) {
      const armA = { x: a.forward.x * reach(a, endA), z: a.forward.z * reach(a, endA) };
      const armB = { x: b.forward.x * reach(b, endB), z: b.forward.z * reach(b, endB) };
      const dx = a.position.x + armA.x - b.position.x - armB.x;
      const dz = a.position.z + armA.z - b.position.z - armB.z;
      const distance = Math.hypot(dx, dz);
      const overlap = radius - distance;
      if (overlap <= 0 || distance < 1e-3) continue;
      const nx = dx / distance;
      const nz = dz / distance;
      a.position.x += nx * overlap * 0.2 * share;
      a.position.z += nz * overlap * 0.2 * share;
      b.position.x -= nx * overlap * 0.2 * (1 - share);
      b.position.z -= nz * overlap * 0.2 * (1 - share);
      // Only the speed at which they close in matters, so the car in front is not a wall.
      const closing = (b.velocity.x - a.velocity.x) * nx + (b.velocity.z - a.velocity.z) * nz;
      if (closing <= 0) continue;
      const push = closing * 0.3;
      a.velocity.x += nx * push * share;
      a.velocity.z += nz * push * share;
      b.velocity.x -= nx * push * (1 - share);
      b.velocity.z -= nz * push * (1 - share);
      a.angularVelocity.y += (armA.z * nx - armA.x * nz) * push * share * 0.08;
      b.angularVelocity.y -= (armB.z * nx - armB.x * nz) * push * (1 - share) * 0.08;
    }
  }
}
