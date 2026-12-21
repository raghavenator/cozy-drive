export const cameraConfig = {
  chase: {
    /** Where the car usually is on screen, 0 = top, 1 = bottom. */
    screenY: 0.6,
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
  /** AI race mode: behind both cars, pulling back as they spread out. */
  race: {
    /** Where the car usually is on screen, 0 = top, 1 = bottom. */
    screenY: 0.48,
    distance: 17,
    height: 6.5,
    /** Extra distance and height for each metre between the cars. */
    distancePerGap: 0.8,
    heightPerGap: 0.36,
    /** From this gap to the next, the camera lets go of the car behind and follows the leader. */
    gapFrom: 32,
    gapTo: 55,
    follow: 3,
    fov: 48,
  },
  /** The slow orbit after arriving. */
  arrival: {
    radius: 46,
    height: 14,
    lookHeight: 2.5,
    /** Radians per second. */
    orbitSpeed: 0.07,
    /** Lower = a slower pull back from the car. */
    ease: 0.55,
    fov: 44,
  },
  /** Behind the title screen. Angles in radians, from the car's nose. */
  title: {
    distance: 9.5,
    height: 1.7,
    lookHeight: 1,
    angle: 0.72,
    sway: 0.3,
    speed: 0.13,
    shift: 0.24,
    fov: 44,
  },
  /** Speed (m/s) at which the speed effects are at full strength. */
  speedRef: 32,
  fovFollow: 2.2,
  /** Widest the view gets on tall, narrow screens. 1 = no change. */
  minZoom: 0.6,
};
