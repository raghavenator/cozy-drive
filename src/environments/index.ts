import { autumnMaples } from './autumnMaples';
import { coastalCliffs } from './coastalCliffs';
import { desertMesas } from './desertMesas';
import { greenHills } from './greenHills';
import { northernLights } from './northernLights';
import { springMeadow } from './springMeadow';
import type { EnvironmentConfig } from './types';

/** Add an environment: write a config, list it here. The first one opens by default. */
export const environments: EnvironmentConfig[] = [
  northernLights, autumnMaples, desertMesas, coastalCliffs, springMeadow, greenHills,
];
