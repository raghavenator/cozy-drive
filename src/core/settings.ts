import type { QualityId } from '../config/quality';

/** Who picks a car's moves in a race. */
export type RaceDriver = 'you' | 'easy' | 'hard';
/** Who steers it: ordinary code, or the network that learned to drive. */
export type Wheel = 'autopilot' | 'ai';

/** One car in an AI race. */
export interface RacerChoice {
  /** Id of the car. For the first one the player's own car counts instead. */
  vehicle: string;
  /** The player gives it orders, or it is a rival that decides for itself. */
  level: RaceDriver;
  wheel: Wheel;
}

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
  /** An AI race. Never on together with `talk`. */
  race: boolean;
  /** The two to four cars in it. */
  racers: RacerChoice[];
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
}

const KEY = 'cozy-drive-settings';

const defaults: Settings = {
  quality: 'medium', master: 0.8, music: 0.6, effects: 0.6, ambience: 0.6, muted: false, miniature: false,
  dayNight: false, rain: false, talk: false, race: false, thoughts: true, bets: true, bestWin: 0, stickRight: false, environment: '', vehicle: '',
  racers: [{ vehicle: '', level: 'you', wheel: 'autopilot' }, { vehicle: '', level: 'easy', wheel: 'autopilot' }],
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
    const { own, rival, ownWheel, rivalWheel, rivalVehicle, ...saved } = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    // From when a race always had two cars.
    if (own && !saved.racers) saved.racers = [{ vehicle: '', level: own, wheel: ownWheel ?? 'autopilot' }, { vehicle: rivalVehicle ?? '', level: rival, wheel: rivalWheel ?? 'autopilot' }];
    return saved as Partial<Settings>;
  } catch {
    return {};
  }
}
