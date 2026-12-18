import { describe, expect, it } from 'vitest';
import { stickToDrive } from '../src/core/stick';

describe('joystick', () => {
  it('does nothing at rest or with a resting thumb', () => {
    expect(stickToDrive(0, 0)).toEqual({ pedal: 0, steer: 0 });
    expect(stickToDrive(0.1, -0.1)).toEqual({ pedal: 0, steer: 0 });
  });

  it('drives forward and back without steering', () => {
    expect(stickToDrive(0, 1)).toEqual({ pedal: 1, steer: 0 });
    expect(stickToDrive(0, -1)).toEqual({ pedal: -1, steer: 0 });
  });

  it('keeps full throttle on a diagonal push, with partial steering', () => {
    const { pedal, steer } = stickToDrive(Math.SQRT1_2, Math.SQRT1_2);
    expect(pedal).toBe(1);
    expect(steer).toBeGreaterThan(0.4);
    expect(steer).toBeLessThan(0.8);
  });

  it('mirrors left and right, and reaches full lock', () => {
    expect(stickToDrive(1, 0).steer).toBe(1);
    expect(stickToDrive(-0.6, 0).steer).toBeCloseTo(-stickToDrive(0.6, 0).steer);
  });
});
