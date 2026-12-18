import type { VehicleConfig } from '../types';

export const hatchback: VehicleConfig = {
  id: 'hatchback',
  name: 'Pip',
  tagline: 'Compact hatchback. Zippy and low.',
  mass: 950,
  engine: {
    topSpeed: 31,
    reverseSpeed: 8,
    acceleration: 6.2,
    braking: 10,
    coasting: 1.1,
  },
  suspension: {
    stiffness: 1.65,
    damping: 0.34,
    travel: 0.17,
    rideHeight: 0.5,
  },
  tyres: {
    gripFront: 1.12,
    gripRear: 1.25,
    response: 13,
    handbrakeGrip: 0.36,
    handbrakeBraking: 4.5,
  },
  steering: {
    maxAngle: 33,
    cornering: 7.6,
  },
  body: {
    rollInfluence: 0.5,
    visualRoll: 0.007,
    visualPitch: 0.006,
  },
  shape: {
    wheelbase: 2.36,
    track: 1.42,
    wheelRadius: 0.33,
    wheelWidth: 0.23,
    width: 1.62,
    sillHeight: 0.27,
    bodyProfile: [
      [1.84, 0.42], [1.86, 0.62], [1.74, 0.8], [0.86, 0.94],
      [-1.62, 0.97], [-1.78, 0.82], [-1.8, 0.45],
    ],
    cabinProfile: [
      [0.98, 0.9], [0.36, 1.42], [0.1, 1.47], [-1.12, 1.45], [-1.36, 1.36], [-1.66, 0.92],
    ],
    cabinWidth: 1.48,
    cabinTaper: 0.13,
    pillarZ: -0.42,
    headlight: { y: 0.66, x: 0.56, radius: 0.135 },
    taillight: { y: 0.74, x: 0.62, width: 0.2, height: 0.24 },
    roofRack: true,
    hoodCamera: [0, 1.18, 1.05],
  },
  colors: {
    body: '#e38a68',
    trim: '#57525a',
    glass: '#4c626d',
    rim: '#f2e6d0',
    tyre: '#3a383d',
    accent: '#f7ead2',
  },
};
