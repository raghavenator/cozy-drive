import { hatchback } from './configs/hatchback';
import { pickup } from './configs/pickup';
import { suv } from './configs/suv';
import type { VehicleConfig } from './types';

/** Add a vehicle: write a config, list it here. */
export const vehicles: VehicleConfig[] = [hatchback, suv, pickup];

/** The car it races against in AI mode, always a different one. */
export function rivalOf(vehicle: VehicleConfig): VehicleConfig {
  return vehicles[(vehicles.indexOf(vehicle) + 1) % vehicles.length];
}
