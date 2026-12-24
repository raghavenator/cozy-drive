import { settings } from '../core/settings';
import { hatchback } from './configs/hatchback';
import { pickup } from './configs/pickup';
import { suv } from './configs/suv';
import type { VehicleConfig } from './types';

/** Add a vehicle: write a config, list it here. */
export const vehicles: VehicleConfig[] = [hatchback, suv, pickup];

/** Every car in the paints it races in: its own first, then those for when there are more like it. */
const paints = new Map(vehicles.map((v) => [v, [
  v, ...[v.twin, { name: `Cream ${v.name}`, body: '#f1e4c6' }, { name: `Berry ${v.name}`, body: '#c2569b' }]
    .map(({ name, body }): VehicleConfig => ({ ...v, name, colors: { ...v.colors, body } })),
]]));

/** The cars in an AI race: the player's own, then the others picked for it. No two look the same. */
export function lineup(own: VehicleConfig): VehicleConfig[] {
  const picked = settings.racers.map(({ vehicle }, i) => (i ? vehicles.find(({ id }) => id === vehicle) ?? vehicles[(vehicles.indexOf(own) + i) % vehicles.length] : own));
  return picked.map((v, i) => paints.get(v)![picked.slice(0, i).filter((other) => other === v).length]);
}
