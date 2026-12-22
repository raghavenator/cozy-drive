import { settings } from '../core/settings';
import { hatchback } from './configs/hatchback';
import { pickup } from './configs/pickup';
import { suv } from './configs/suv';
import type { VehicleConfig } from './types';

/** Add a vehicle: write a config, list it here. */
export const vehicles: VehicleConfig[] = [hatchback, suv, pickup];

/** The same cars in other paint, for a race between two of a kind. */
const twins = new Map(vehicles.map((v) => [v, { ...v, name: v.twin.name, colors: { ...v.colors, body: v.twin.body } }]));

/** The car it races against in AI mode: the player's pick, repainted if it is the same car. */
export function rivalOf(vehicle: VehicleConfig): VehicleConfig {
  const picked = vehicles.find(({ id }) => id === settings.rivalVehicle) ?? vehicles[(vehicles.indexOf(vehicle) + 1) % vehicles.length];
  return picked === vehicle ? twins.get(vehicle)! : picked;
}
