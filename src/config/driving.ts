/**
 * Global driving feel, shared by every vehicle.
 * Per-vehicle numbers live in src/vehicle/configs/.
 */
export const drivingConfig = {
  /** m/s². Slightly below 9.81 makes hops and crests feel floaty. */
  gravity: 9.2,

  input: {
    /** How fast steering moves toward full lock, per second, at standstill. */
    steerAttack: 4.2,
    /** The same at high speed. Lower = calmer on fast stretches. */
    steerAttackFast: 2.2,
    /** How fast steering returns to centre when the key is released. */
    steerRelease: 5,
    /** Speed (m/s) at which steerAttackFast fully applies. */
    steerFastSpeed: 28,
    throttleAttack: 2.6,
    throttleRelease: 4.5,
    handbrakeAttack: 7,
    /** Slow release so the tail eases back into line after a slide. */
    handbrakeRelease: 2.2,
  },

  assists: {
    /** 0..1, how much of gravity's pull is cancelled when driving uphill. */
    hill: 0.6,
    /** How strongly the car rotates at the rate the steering asks for. */
    stability: 3.5,
    /** How much the front wheels turn into a slide on their own. */
    counterSteer: 0.7,
    /** Slide angle (radians) before counter-steer kicks in. */
    counterSteerDeadzone: 0.07,
    /** Extra steering angle with the handbrake on, as a multiple of normal. */
    handbrakeSteer: 1.6,
    /** Self-levelling strength while airborne. */
    airUpright: 5,
    airDamping: 1.6,
  },

  reset: {
    /** Seconds for the gentle lift-and-upright. */
    duration: 0.9,
    /** Height above rest from which the car is released. */
    dropHeight: 0.25,
  },
};
