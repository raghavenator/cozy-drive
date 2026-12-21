import type { Terrain } from '../world/Terrain';

const STEP = 20;
const DIRECTIONS = 10;
/** Keep viewpoints this far from each other, from both ends and from the car. */
const APART = 120;
const COUNT = 5;

const found = new WeakMap<Terrain, number[]>();

/** Spots on the trail with the most land falling away around them, as distances along it. */
export function viewpoints(terrain: Terrain): number[] {
  let spots = found.get(terrain);
  if (!spots) {
    const all: { z: number; drop: number }[] = [];
    for (let z = APART; z <= terrain.route.length - APART; z += STEP) all.push({ z, drop: drop(terrain, z) });
    all.sort((a, b) => b.drop - a.drop);
    spots = [];
    for (const { z } of all) {
      if (spots.length < COUNT && spots.every((other) => Math.abs(other - z) >= APART)) spots.push(z);
    }
    found.set(terrain, spots);
  }
  return spots;
}

/** The closest good view that is not where the car already is. */
export function nextViewpoint(terrain: Terrain, carZ: number): number {
  const away = (z: number) => Math.abs(z - carZ);
  const others = viewpoints(terrain).filter((z) => away(z) > APART / 2);
  return others.reduce((best, z) => (away(z) < away(best) ? z : best));
}

/** Average metres the land sits below this point on the trail. */
function drop(terrain: Terrain, z: number): number {
  const x = terrain.route.xAt(z);
  const here = terrain.heightAt(x, z);
  let sum = 0;
  for (let i = 0; i < DIRECTIONS; i++) {
    const angle = (i / DIRECTIONS) * Math.PI * 2;
    for (const far of [60, 130]) sum += here - terrain.heightAt(x + Math.sin(angle) * far, z + Math.cos(angle) * far);
  }
  return sum / (DIRECTIONS * 2);
}
