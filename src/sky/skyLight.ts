import { Color } from 'three';

/** Sky colours and the clock, shared with materials that mirror or move with them. */
export const skyLight = {
  uTime: { value: 0 },
  uSkyTop: { value: new Color() },
  uSkyHorizon: { value: new Color() },
};
