import type { QualityId } from '../config/quality';

/** Who picks a car's moves in a race. */
export type RaceDriver = 'you' | 'easy' | 'hard';
/** Who steers it: ordinary code, or the network that learned to drive. */
export type Wheel = 'autopilot' | 'ai';

export interface Settings {
  quality: QualityId;
  /** Volumes run 0..1. */
  master: number;
  music: number;
  effects: number;
  ambience: number;
  muted: boolean;
  /** Tilt-shift blur that makes the world look like a model. */
  miniature: boolean;
  /** Let the time of day drift slowly. */
  dayNight: boolean;
  rain: boolean;
  /** Drive by typing to the car. */
  talk: boolean;
  /** Two cars, each driven by typed commands. Never on together with `talk`. */
  race: boolean;
  /** Who picks each car's moves in a race: the player, or a rival that decides for itself. `own` is the player's chosen car. */
  own: RaceDriver;
  rival: RaceDriver;
  ownWheel: Wheel;
  rivalWheel: Wheel;
  /** Show what the rival is thinking. */
  thoughts: boolean;
  /** Show who is likely to win an AI race, and bet play money on it. */
  bets: boolean;
  /** The most BUX won in one race. */
  bestWin: number;
  /** Touch screens: joystick under the right thumb, buttons on the left. */
  stickRight: boolean;
  /** Last choices, by id. */
  environment: string;
  vehicle: string;
  /** The second car in a race. */
  rivalVehicle: string;
}

const KEY = 'cozy-drive-settings';

const defaults: Settings = {
  quality: 'medium', master: 0.8, music: 0.6, effects: 0.6, ambience: 0.6, muted: false, miniature: false,
  dayNight: false, rain: false, talk: false, race: false, own: 'you', rival: 'easy', ownWheel: 'autopilot', rivalWheel: 'autopilot', thoughts: true, bets: true, bestWin: 0, stickRight: false, environment: '', vehicle: '', rivalVehicle: '',
};

/** Player choices, remembered between visits. */
export const settings: Settings = { ...defaults, ...read() };

export function saveSettings(): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // Private browsing can block storage. Settings then last until the tab closes.
  }
}

function read(): Partial<Settings> {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>;
  } catch {
    return {};
  }
}
