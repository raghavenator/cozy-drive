import { type Brain, type Command, NOTHING, type Slot } from './commands';

type Rules = { [S in Slot]?: [value: Command[S], words: RegExp][] };

/** For each slot, the first rule whose words appear wins. */
const RULES: Rules = {
  drive: [
    ['turnBack', /\bturn (back|around|round)\b|\bu-?turn\b|\bother way\b/],
    ['stop', /\b(stop|halt|park|pull over|brake|wait)\b/],
    ['go', /\b(go|drive|start|move|carry on|keep going)\b/],
  ],
  destination: [
    ['start', /\b(to the start|the beginning|home|where we started)\b/],
    ['landmark', /\b(landmark|goal|finish|the end|destination|lookout|windmill|lighthouse|arch|cherry tree)\b/],
    ['viewpoint', /\b(view|viewpoint|scenery|scenic)\b/],
  ],
  speed: [
    ['slower', /\b(slower|slow down)\b/],
    ['faster', /\b(faster|speed up|hurry)\b/],
    ['slow', /\b(slow|slowly|gently|easy)\b/],
    ['fast', /\b(fast|quick|quickly|full speed)\b/],
    ['normal', /\bnormal\b/],
  ],
  direction: [
    ['forward', /\b(forwards?|stop reversing)\b/],
    ['reverse', /\b(reverse|reversing|backwards?)\b/],
  ],
  move: [
    ['driftLeft', /\bdrift(ing)? (to the )?left\b/],
    ['driftRight', /\bdrift(ing)? (to the )?right\b/],
    ['drift', /\b(drift|drifts|drifting)\b/],
    ['left', /\bleft\b/],
    ['right', /\bright\b/],
  ],
  tactic: [
    ['boost', /\b(boost|turbo|nitro)\b/],
    ['block', /\b(block|defend|stay in front|stay ahead|hold (them|him) off)\b/],
    ['overtake', /\b(overtake|pass|get past|in front|take the lead)\b/],
  ],
  headlights: [
    ['off', /\blights? off\b|\boff the (head)?lights?\b|\bheadlights? off\b/],
    ['on', /\b(lights?|headlights?)\b/],
  ],
  time: [
    ['morning', /\b(morning|sunrise|dawn)\b/],
    ['midday', /\b(midday|noon|daytime)\b/],
    ['sunset', /\b(sunset|dusk|evening)\b/],
    ['night', /\b(night|night time|midnight)\b/],
  ],
  rain: [
    ['off', /\b(no|stop the|stop|turn off the) rain(ing)?\b|\brain off\b/],
    ['on', /\brain(ing|y)?\b/],
  ],
  camera: [['next', /\bcamera\b/]],
};

/**
 * The plain version: look for known words and ignore everything else. It is easy
 * to fool ("don't stop" stops the car), which is the score a trained model must beat.
 */
export const wordMatcher: Brain = {
  name: 'word matching',
  async read(text) {
    const sentence = text.toLowerCase();
    const command: Record<Slot, string> = { ...NOTHING };
    for (const [slot, rules] of Object.entries(RULES) as [Slot, [string, RegExp][]][]) {
      command[slot] = rules.find(([, words]) => words.test(sentence))?.[0] ?? 'none';
    }
    return Object.values(command).some((value) => value !== 'none') ? (command as Command) : null;
  },
};
