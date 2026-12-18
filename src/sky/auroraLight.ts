import { DataTexture, RGBAFormat, type Texture } from 'three';

const black = new DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1, RGBAFormat);
black.needsUpdate = true;

/**
 * The live aurora image, shared with anything it should light up (sky, snow,
 * ice). Stays black in environments without an aurora.
 */
export const auroraLight: {
  uAuroraMap: { value: Texture };
  uSnowGlow: { value: number };
  uIceGlow: { value: number };
} = {
  uAuroraMap: { value: black },
  uSnowGlow: { value: 0 },
  uIceGlow: { value: 0 },
};

export function clearAuroraLight(): void {
  auroraLight.uAuroraMap.value = black;
  auroraLight.uSnowGlow.value = auroraLight.uIceGlow.value = 0;
}

/**
 * The map covers the whole upper sky: x is the compass direction, y is the
 * height above the horizon, with extra resolution low down where it shows most.
 */
export const auroraMapGlsl = `
  vec2 auroraUv(vec3 dir) {
    return vec2(atan(dir.x, dir.z) / 6.2831853 + 0.5, sqrt(asin(clamp(dir.y, 0.0, 1.0)) / 1.5707963));
  }
  vec3 auroraDirection(vec2 uv) {
    float azimuth = (uv.x - 0.5) * 6.2831853;
    float up = uv.y * uv.y * 1.5707963;
    return vec3(sin(azimuth) * cos(up), sin(up), cos(azimuth) * cos(up));
  }
`;
