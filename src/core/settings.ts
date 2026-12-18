import type { QualityId } from '../config/quality';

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
}

const KEY = 'cozy-drive-settings';

const defaults: Settings = {
  quality: 'medium', master: 0.8, music: 0.6, effects: 0.6, ambience: 0.6, muted: false, miniature: false,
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
