import { settings } from '../core/settings';
import { hatchback } from './configs/hatchback';
import { pickup } from './configs/pickup';
import { suv } from './configs/suv';
import type { VehicleConfig } from './types';

/** Add a vehicle: write a config, list it here. */
export const vehicles: VehicleConfig[] = [hatchback, suv, pickup];

/** The car it races against in AI mode: the player's pick, and always a different one. */
export function rivalOf(vehicle: VehicleConfig): VehicleConfig {
  const picked = vehicles.find(({ id }) => id === settings.rivalVehicle);
  if (picked && picked !== vehicle) return picked;
  return vehicles[(vehicles.indexOf(vehicle) + 1) % vehicles.length];
}
