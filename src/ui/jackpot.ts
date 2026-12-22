/** Milliseconds. */
export const JACKPOT = 1100;

type Shape = 'coin' | 'spark' | 'streak' | 'flame' | 'arrow' | 'brick' | 'star';
/** Pixels from the middle of the button, where a bit starts, turns and ends. */
type Path = [from: [number, number], peak: [number, number], to: [number, number]];

interface Show {
  /** The two colours of bulbs, and seconds for a bulb to reach the next of its colour. */
  bulbs: [string, string];
  pace: number;
  shapes: Shape[];
  colours: string[];
  count: number;
  /** Turning speed of the bits, in turns. */
  spin: number;
  /** `w` and `h` are half the button's size, `t` runs 0..1 over the bits. */
  path(w: number, h: number, t: number): Path;
  /** How the button itself moves. */
  move: Keyframe[];
}

const spread = (size: number) => (Math.random() * 2 - 1) * size;
const pop: Keyframe[] = [{ scale: 1 }, { scale: 0.93 }, { scale: 1.1 }, { scale: 0.98 }, { scale: 1 }];

/** Out of the edge all the way round, then falling. */
const burst = (w: number, h: number, t: number): Path => {
  const angle = t * Math.PI * 2;
  const far = 26 + Math.random() * 34;
  const [cx, cy] = [Math.cos(angle), Math.sin(angle)];
  return [[cx * w, cy * h], [cx * (w + far), cy * (h + far) - 14], [cx * (w + far * 1.25), cy * (h + far) + 32]];
};

const shows = {
  /** Everything else: a jackpot of coins. */
  coins: {
    bulbs: ['#ffd24a', '#ff5d73'], pace: 0.32, shapes: ['coin', 'spark', 'spark'], colours: ['#ffd24a', '#ff5d73', '#6fe0df', '#ffffff'],
    count: 22, spin: 1.5, path: burst, move: pop,
  },
  /** Streaks shoot off to the right. */
  fast: {
    bulbs: ['#6fe0df', '#ffffff'], pace: 0.14, shapes: ['streak'], colours: ['#6fe0df', '#ffffff', '#8fb8ff'], count: 18, spin: 0,
    path: (w, h, t) => {
      const y = (t * 2 - 1) * (h + 12);
      const start = -w + Math.random() * w;
      return [[start, y], [start + w + 40 + Math.random() * 50, y], [start + w * 2 + 130, y]];
    },
    move: [{ translate: '0' }, { translate: '-5px' }, { translate: '9px' }, { translate: '0' }],
  },
  /** Flames roar up from the button. */
  boost: {
    bulbs: ['#ff7a1a', '#ffe14a'], pace: 0.2, shapes: ['flame', 'flame', 'spark'], colours: ['#ff7a1a', '#ffc933', '#ff4530'], count: 26, spin: 0,
    path: (w, h, t) => {
      const x = (t * 2 - 1) * w;
      const up = 24 + Math.random() * 40;
      return [[x, h], [x + spread(6), -h - up * 0.6], [x + spread(16), -h - up * 1.5]];
    },
    move: [{ translate: '0' }, { translate: '-2px 1px' }, { translate: '2px -3px' }, { translate: '-2px -2px' }, { translate: '2px 0' }, { translate: '0' }],
  },
  /** Arrows swing round the outside and off past the end. */
  overtake: {
    bulbs: ['#7dff9a', '#ffd24a'], pace: 0.22, shapes: ['arrow'], colours: ['#7dff9a', '#ffd24a', '#ffffff'], count: 12, spin: 0,
    path: (w, h, t) => {
      const side = t < 0.5 ? -1 : 1;
      const lag = (t % 0.5) * 2 * 60;
      return [[-w - lag, side * (h + 4)], [0, side * (h + 16)], [w + 80 - lag, side * (h + 5)]];
    },
    move: [{ translate: '0' }, { translate: '0 -5px' }, { translate: '7px -5px' }, { translate: '7px 0' }, { translate: '0' }],
  },
  /** Bricks slam in from both sides and stay put. */
  block: {
    bulbs: ['#ff4545', '#ffffff'], pace: 0.6, shapes: ['brick'], colours: ['#ff4545', '#ffffff'], count: 12, spin: 0,
    path: (w, _, t) => {
      const side = t < 0.5 ? -1 : 1;
      const row = Math.round((t % 0.5) * 12) - 2.5;
      const at: [number, number] = [side * (w + 13), row * 8];
      return [[side * (w + 80), row * 8], at, at];
    },
    move: [{ scale: '1 1' }, { scale: '1 1', offset: 0.3 }, { scale: '0.88 1.12' }, { scale: '1.04 0.97' }, { scale: '1 1' }],
  },
  /** Stars drift up and twirl. */
  stars: {
    bulbs: ['#b9a4ff', '#ffffff'], pace: 0.45, shapes: ['star'], colours: ['#ffffff', '#ffe9a0', '#b9a4ff'], count: 18, spin: 0.7,
    path: (w, h, t) => {
      const [from, [x, y]] = burst(w, h, t);
      return [from, [x, y - 6], [x + spread(10), y - 34]];
    },
    move: pop,
  },
} satisfies Record<string, Show>;

/** Picks the show from the words on the button. The racing moves come first: "Boost and go fast" is about the boost. */
export function showFor(text: string): keyof typeof shows {
  if (/boost/i.test(text)) return 'boost';
  if (/block/i.test(text)) return 'block';
  if (/overtake/i.test(text)) return 'overtake';
  if (/night|light|sunset|morning|view/i.test(text)) return 'stars';
  return /fast|speed up/i.test(text) ? 'fast' : 'coins';
}

/** Casino lights: bulbs race round the button and bits fly out of it, to suit what it says. Drawn on top, so nothing cuts it off. */
export function jackpot(button: HTMLElement, kind = showFor(button.textContent!)): void {
  const { left, top, width, height } = button.getBoundingClientRect();
  if (!width) return;
  const show: Show = shows[kind];
  const root = document.createElement('div');
  root.className = 'jackpot';
  root.setAttribute('aria-hidden', 'true');
  root.style.cssText = `left:${left}px;top:${top}px;width:${width}px;height:${height}px;--a:${show.bulbs[0]};--b:${show.bulbs[1]};--pace:${show.pace}s`;
  const radius = Math.min(parseFloat(getComputedStyle(button).borderRadius) || 12, height / 2) + 3;
  const bulbs = `x="4" y="4" width="${width + 6}" height="${height + 6}" rx="${radius}"`;
  root.innerHTML = `<svg width="${width + 14}" height="${height + 14}"><rect ${bulbs}/><rect ${bulbs}/></svg>`;
  document.body.append(root);
  // The car's reply can move the button, so the lights go with it.
  const until = performance.now() + JACKPOT;
  const follow = (now: number) => {
    if (now > until) return root.remove();
    if (button.isConnected) {
      const at = button.getBoundingClientRect();
      root.style.left = `${at.left + (at.width - width) / 2}px`;
      root.style.top = `${at.top + (at.height - height) / 2}px`;
    }
    requestAnimationFrame(follow);
  };
  requestAnimationFrame(follow);

  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  button.animate(show.move, { duration: 380, easing: 'ease-out' });
  for (let i = 0; i < show.count; i++) {
    const bit = document.createElement('i');
    const shape = show.shapes[i % show.shapes.length];
    bit.className = shape;
    if (shape !== 'coin') bit.style.background = show.colours[i % show.colours.length];
    root.append(bit);
    const [from, peak, to] = show.path(width / 2, height / 2, i / show.count);
    const place = ([x, y]: [number, number], turns: number, scale: number) =>
      `translate(${x + width / 2}px, ${y + height / 2}px) ${shape === 'coin' ? 'rotateY' : 'rotate'}(${turns}turn) scale(${scale})`;
    const turns = show.spin * (0.6 + Math.random());
    bit.animate([
      { transform: place(from, 0, 0.4), opacity: 1, easing: 'cubic-bezier(0.1, 0.8, 0.3, 1)' },
      { transform: place(peak, turns, 1), opacity: 1, offset: 0.55, easing: 'ease-in' },
      { transform: place(to, turns * 1.6, 0.7), opacity: 0 },
    ], { duration: 700 + Math.random() * 350, fill: 'both' });
  }
}
