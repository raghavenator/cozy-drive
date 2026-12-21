/** Working out when the model is unsure, and what else the player may have meant. */

/** How far ahead of the runner-up a choice must be, 0..1, or the car asks. Picked with training/check_doubt.py. */
export const SURE = 0.6;
/** Most commands to offer. */
const OFFER = 3;

type Choices = Record<string, string>;

/** Orders that make a plain "go" say nothing extra. */
const ORDERS = ['destination', 'speed', 'direction', 'move', 'tactic'];

function sameOrder(a: Choices, b: Choices): boolean {
  const plain = (c: Choices, slot: string) =>
    slot === 'drive' && c.drive === 'go' && ORDERS.some((order) => (c[order] ?? 'none') !== 'none') ? 'none' : c[slot];
  return Object.keys(a).every((slot) => plain(a, slot) === plain(b, slot));
}

/**
 * The likeliest command first. When a slot was a close call, the same command with the runner-up in that slot follows,
 * closest call first. `scores` holds every choice of every slot, end to end.
 */
export function readings(scores: ArrayLike<number>, slots: [string, readonly string[]][]): Choices[] {
  const best: Choices = {};
  const doubts: { gap: number; slot: string; choice: string }[] = [];
  let from = 0;
  for (const [slot, choices] of slots) {
    const own = choices.map((choice, i) => ({ choice, score: scores[from + i] })).sort((a, b) => b.score - a.score);
    from += choices.length;
    const [first, second] = own;
    best[slot] = first.choice;
    // Turn the scores into shares that add up to 1, then compare the top two.
    const total = own.reduce((sum, { score }) => sum + Math.exp(score - first.score), 0);
    const gap = (1 - Math.exp(second.score - first.score)) / total;
    if (gap < SURE) doubts.push({ gap, slot, choice: second.choice });
  }
  const all = [best];
  for (const { slot, choice } of doubts.sort((a, b) => a.gap - b.gap)) {
    if (all.length === OFFER) break;
    const other = { ...best, [slot]: choice };
    if (!all.some((one) => sameOrder(one, other))) all.push(other);
  }
  return all;
}
