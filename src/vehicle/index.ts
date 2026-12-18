import { hatchback } from './configs/hatchback';
import { pickup } from './configs/pickup';
import { suv } from './configs/suv';
import type { VehicleConfig } from './types';

/** Add a vehicle: write a config, list it here. */
export const vehicles: VehicleConfig[] = [hatchback, suv, pickup];
