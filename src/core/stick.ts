import { touchConfig } from '../config/touch';
import { clamp01 } from './math';

/** Turns a joystick position (-1..1, x right, y up) into pedal and steering. */
export function stickToDrive(x: number, y: number): { pedal: number; steer: number } {
  const { deadzone, steerCurve, fullPedal } = touchConfig;
  const past = (v: number, full: number) => clamp01((Math.abs(v) - deadzone) / (full - deadzone));
  return {
    pedal: Math.sign(y) * past(y, fullPedal) || 0,
    steer: Math.sign(x) * past(x, 0.95) ** steerCurve || 0,
  };
}
