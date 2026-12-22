/** Side-view point in metres: [forward, up], measured from the ground under the car's centre. */
export type ProfilePoint = [z: number, y: number];

export interface VehicleConfig {
  id: string;
  name: string;
  tagline: string;

  /** kg */
  mass: number;

  engine: {
    /** m/s on flat ground. */
    topSpeed: number;
    reverseSpeed: number;
    /** m/s² from standstill, fading toward top speed. */
    acceleration: number;
    /** m/s² */
    braking: number;
    /** m/s² of gentle slowing with no keys held. */
    coasting: number;
  };

  suspension: {
    /** Bounces per second. Lower = softer and floatier. 1.2 soft, 2.5 firm. */
    stiffness: number;
    /** 0..1. Lower = keeps bouncing longer. */
    damping: number;
    /** Metres a wheel can move up from rest before the bump stop. */
    travel: number;
    /** Centre of mass height above the ground at rest, in metres. */
    rideHeight: number;
  };

  tyres: {
    /** Sideways grip relative to load. Rear above front = stable. */
    gripFront: number;
    gripRear: number;
    /** How quickly tyres bite, per second. Lower = looser, more slidey. */
    response: number;
    /** 0..1, rear grip left with the handbrake on. */
    handbrakeGrip: number;
    /** m/s² of slowing from the handbrake. */
    handbrakeBraking: number;
    /** 0..1, how much loose or slippery ground is ignored. 1 = every surface drives like grass. */
    allTerrain: number;
  };

  steering: {
    /** Degrees of front wheel lock at low speed. */
    maxAngle: number;
    /** m/s² of cornering asked for at full key press. Sets high-speed steering. */
    cornering: number;
  };

  body: {
    /** 0..1, how much cornering force rolls the car. Low values prevent tipping. */
    rollInfluence: number;
    /** Extra cosmetic lean, radians per m/s². */
    visualRoll: number;
    visualPitch: number;
  };

  shape: {
    wheelbase: number;
    track: number;
    wheelRadius: number;
    wheelWidth: number;
    width: number;
    /** Lower body outline above the sills, listed front to rear. */
    bodyProfile: ProfilePoint[];
    /** Height of the bottom edge of the body. */
    sillHeight: number;
    /** Cabin outline, listed front to rear. */
    cabinProfile: ProfilePoint[];
    cabinWidth: number;
    /** Metres each side of the cabin leans in at the roof. */
    cabinTaper: number;
    /** Forward position of the pillar between the side windows. */
    pillarZ: number;
    headlight: { y: number; x: number; radius: number };
    taillight: { y: number; x: number; width: number; height: number };
    roofRack: boolean;
    /** Spare wheel on the tail. */
    spareWheel: boolean;
    /** Open load bed behind the cabin, from its front to the tailgate. */
    bed: { front: number; rear: number; floor: number; rail: number } | null;
    /** Chunky dark wheel arch trims. */
    archTrims: boolean;
    /** Eye position for the hood camera. */
    hoodCamera: [x: number, y: number, z: number];
  };

  colors: {
    body: string;
    trim: string;
    glass: string;
    rim: string;
    tyre: string;
    accent: string;
  };
  /** Name and paint of the second car when two of these race each other. */
  twin: { name: string; body: string };
}
