export const cameraConfig = {
  chase: {
    distance: 15,
    /** Extra distance at speedRef. */
    distanceAtSpeed: 2,
    height: 5.2,
    lookHeight: 1.9,
    /** How far ahead of the car the camera looks. */
    lookAhead: 2.6,
    /** Higher = follows turns more tightly. Lower = lazier swing. */
    yawFollow: 3.4,
    heightFollow: 6,
    /** 0..1, how much the camera follows the travel direction while sliding. */
    driftFollow: 0.45,
    /** Metres the car pulls away per m/s² of acceleration. */
    accelPull: 0.13,
    fov: 42,
    fovAtSpeed: 49,
    /** Minimum height above the ground. */
    clearance: 0.9,
  },
  hood: {
    fov: 64,
    fovAtSpeed: 76,
    /** 0..1, how much body roll and pitch reaches the camera. */
    tilt: 0.55,
    smoothing: 14,
  },
  /** Speed (m/s) at which the speed effects are at full strength. */
  speedRef: 32,
  fovFollow: 2.2,
};
