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

/** What a sentence may mean. More than one command is a question to put to the player, likeliest first. */
export type Reading = Command[];

export function isEmpty(command: Command): boolean {
  return Object.values(command).every((choice) => choice === 'none');
}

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

const PHRASES: { [S in Slot]: Record<Exclude<Command[S], 'none'>, string> } = {
  drive: { go: 'go', stop: 'stop', turnBack: 'turn back' },
  destination: { landmark: 'go to the landmark', start: 'go to the start', viewpoint: 'find a nice view' },
  speed: { slow: 'go slowly', normal: 'go at normal speed', fast: 'go fast', slower: 'slow down', faster: 'speed up' },
  direction: { forward: 'drive forwards', reverse: 'drive backwards' },
  move: { left: 'turn left', right: 'turn right', drift: 'drift', driftLeft: 'drift left', driftRight: 'drift right' },
  tactic: { boost: 'boost', overtake: 'overtake', block: 'block' },
  headlights: { on: 'lights on', off: 'lights off' },
  time: { morning: 'make it morning', midday: 'make it midday', sunset: 'make it sunset', night: 'make it night' },
  rain: { on: 'start the rain', off: 'stop the rain' },
  camera: { next: 'change the camera' },
};

/** The command as something to tap, such as "Go fast, lights on". */
export function phrase(command: Command): string {
  const parts = (Object.keys(SLOTS) as Slot[])
    .filter((slot) => command[slot] !== 'none')
    .map((slot) => (PHRASES[slot] as Record<string, string>)[command[slot]]);
  const text = (parts.length > 1 ? parts.filter((part) => part !== 'go') : parts).join(', ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}
