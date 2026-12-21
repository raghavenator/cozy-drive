export interface SkyKey {
  hour: number;
  skyTop: string;
  skyHorizon: string;
  sun: string;
  sunIntensity: number;
  ambientSky: string;
  ambientGround: string;
  ambientIntensity: number;
  night: number;
  sunDisc: number;
}

/**
 * The optional day/night cycle. Each place starts at its own hour with its own
 * signature light, then drifts through these shared keys.
 */
export const dayNightConfig = {
  /** Real minutes for a full day. */
  minutes: 14,
  /** Hours per second when the car is asked for a time of day. */
  skipSpeed: 3.5,
  /** Hours around a place's own hour over which its signature light blends in. */
  signatureHours: 3,
  sunrise: 5.5,
  sunset: 18.5,
  keys: [
    { hour: 4.4, skyTop: '#0a1230', skyHorizon: '#2b4568', sun: '#b4ccff', sunIntensity: 1.6, ambientSky: '#8ba4d0', ambientGround: '#6a7290', ambientIntensity: 1.8, night: 1, sunDisc: 0 },
    { hour: 5.5, skyTop: '#3b4a78', skyHorizon: '#d99a8c', sun: '#ffb59a', sunIntensity: 0, ambientSky: '#9a9cc4', ambientGround: '#6e6272', ambientIntensity: 1.35, night: 0.3, sunDisc: 0 },
    { hour: 7, skyTop: '#7ba6cc', skyHorizon: '#ffd9b8', sun: '#ffd0a0', sunIntensity: 2.2, ambientSky: '#cfdcec', ambientGround: '#a89a8c', ambientIntensity: 2, night: 0, sunDisc: 1 },
    { hour: 12, skyTop: '#5f9fd0', skyHorizon: '#dcebf0', sun: '#fff0d6', sunIntensity: 2.8, ambientSky: '#cfe5f5', ambientGround: '#b0a890', ambientIntensity: 2.2, night: 0, sunDisc: 1 },
    { hour: 16.3, skyTop: '#6f9cc4', skyHorizon: '#ffdfb4', sun: '#ffd49a', sunIntensity: 2.8, ambientSky: '#dfdcdc', ambientGround: '#ab977c', ambientIntensity: 2.1, night: 0, sunDisc: 1 },
    { hour: 17.8, skyTop: '#5a6a9c', skyHorizon: '#ffa878', sun: '#ff9a5c', sunIntensity: 2.1, ambientSky: '#ccb0bc', ambientGround: '#8f7668', ambientIntensity: 1.8, night: 0, sunDisc: 1.2 },
    { hour: 18.5, skyTop: '#46548c', skyHorizon: '#ee8f7c', sun: '#ff8a5c', sunIntensity: 0, ambientSky: '#a598bc', ambientGround: '#76686e', ambientIntensity: 1.5, night: 0.25, sunDisc: 0 },
    { hour: 20, skyTop: '#0a1230', skyHorizon: '#2b4568', sun: '#b4ccff', sunIntensity: 1.6, ambientSky: '#8ba4d0', ambientGround: '#6a7290', ambientIntensity: 1.8, night: 1, sunDisc: 0 },
  ] satisfies SkyKey[],
};
