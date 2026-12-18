import { greenHills } from './greenHills';
import { northernLights } from './northernLights';
import type { EnvironmentConfig } from './types';

/** Add an environment: write a config, list it here. The first one opens by default. */
export const environments: EnvironmentConfig[] = [northernLights, greenHills];
