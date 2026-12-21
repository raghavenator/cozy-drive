/**
 * Everything the car can be asked to do. One sentence fills every slot at once,
 * and most slots are usually 'none'. Any brain, from word matching to a language
 * model, only has to turn text into this shape. Game code does the rest.
 */
export const SLOTS = {
  drive: ['none', 'go', 'stop', 'turnBack'],
  destination: ['none', 'landmark', 'start', 'viewpoint'],
  speed: ['none', 'slow', 'normal', 'fast', 'slower', 'faster'],
  /** Nose first or tail first. */
  direction: ['none', 'forward', 'reverse'],
  /** Something to do on the way. Plain 'drift' swings both ways. */
  move: ['none', 'left', 'right', 'drift', 'driftLeft', 'driftRight'],
  /** Racing moves. Only AI race mode has somebody to use them on. */
  tactic: ['none', 'boost', 'overtake', 'block'],
  headlights: ['none', 'on', 'off'],
  time: ['none', 'morning', 'midday', 'sunset', 'night'],
  rain: ['none', 'on', 'off'],
  camera: ['none', 'next'],
} as const;

export type Slot = keyof typeof SLOTS;
export type Command = { [S in Slot]: (typeof SLOTS)[S][number] };
export type Move = Exclude<Command['move'], 'none'>;
export type Tactic = Exclude<Command['tactic'], 'none'>;
export type Destination = Exclude<Command['destination'], 'none'>;

export const NOTHING: Readonly<Command> = {
  drive: 'none', destination: 'none', speed: 'none', direction: 'none', move: 'none', tactic: 'none', headlights: 'none', time: 'none', rain: 'none', camera: 'none',
};

/** Turns a sentence into a command, or null if it does not sound like one. */
export interface Brain {
  readonly name: string;
  read(text: string): Promise<Command | null>;
}

const LABELS: Record<Slot, string> = {
  drive: 'drive', destination: 'go to', speed: 'speed', direction: 'direction', move: 'move', tactic: 'race move',
  headlights: 'lights', time: 'time', rain: 'rain', camera: 'camera',
};

/** Only the slots that were filled, such as "speed: slow" and "lights: on". */
export function summarise(command: Command): string[] {
  return (Object.keys(SLOTS) as Slot[])
    .filter((slot) => command[slot] !== 'none')
    .map((slot) => `${LABELS[slot]}: ${command[slot].replace(/[A-Z]/g, (c) => ` ${c.toLowerCase()}`)}`);
}
