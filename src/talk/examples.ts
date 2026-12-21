/** Messages to tap instead of typing. They go through the same model as typed ones. */

/** Shown a few at a time. A used one makes room for the next, to show how much the car understands. */
export const TALK_EXAMPLES = [
  'Take me to the landmark', 'Make it night', 'Do a drift',
  'Slow down a bit', 'Turn the lights on', 'Find a nice view',
  'Go backwards', 'Go fast and make it sunset', 'Take me back to the start', 'Stop here',
];

/** Ways to start a race. It waits until each car has been given one, or something typed. */
export const START_EXAMPLES = [
  'Go as fast as you can', 'Boost and go fast', 'Go fast and block them', 'Overtake them', 'Start slowly',
];

/** Always the same ones, so they are quick to hit in a race. */
export const RACE_EXAMPLES = ['Go faster', 'Boost', 'Overtake', 'Block'];
