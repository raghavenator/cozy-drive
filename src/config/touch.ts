/** Feel of the on-screen joystick. */
export const touchConfig = {
  /** Pixels from the centre to a full push. */
  radius: 52,
  /** 0..1, how far the stick moves before anything happens. */
  deadzone: 0.14,
  /** Above 1 = finer steering near the centre. */
  steerCurve: 1.5,
  /** 0..1, forward push that already gives full throttle. Below 1 so you can steer and still go. */
  fullPedal: 0.6,
};
