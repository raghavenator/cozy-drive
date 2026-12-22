import { jackpot, JACKPOT } from './jackpot';

/** How a player's bets went in one race. */
export interface BetResult {
  /** BUX won, or lost if below 0. */
  won: number;
  /** The most ever won in one race, this one included. */
  best: number;
  /** This race set a new best. */
  record: boolean;
}

/** "+145 BUX" */
export function signed(bux: number): string {
  return `${bux > 0 ? '+' : bux < 0 ? '−' : ''}${Math.abs(bux)} BUX`;
}

/** Milliseconds until the finish card can be seen, and to count up to the winnings. */
const WAIT = 2700;
const COUNT = 1300;

/** The BUX won, in big numbers that count up, with coins for a win and more of them for a new best. */
export class Winnings {
  readonly root = document.createElement('section');
  private readonly amount: HTMLElement;
  private readonly note: HTMLElement;
  private timers: ReturnType<typeof setTimeout>[] = [];
  private frame = 0;

  constructor() {
    this.root.className = 'winnings';
    this.root.innerHTML = '<b role="img"></b><small></small>';
    this.amount = this.root.querySelector('b')!;
    this.note = this.root.querySelector('small')!;
    this.root.hidden = true;
  }

  show(result: BetResult | null): void {
    this.stop();
    this.root.hidden = !result;
    if (!result) return;
    const { won, best, record } = result;
    this.root.classList.toggle('won', won > 0);
    this.root.classList.toggle('record', record);
    this.amount.setAttribute('aria-label', won < 0 ? `You lost ${-won} BUX` : `You won ${won} BUX`);
    this.note.textContent = record ? 'Your best win ever!' : best > 0 ? `Best win: ${signed(best)}` : 'No wins yet. Try again?';
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.amount.textContent = signed(won > 0 && !still ? 0 : won);
    if (won <= 0) return;
    this.after(WAIT, () => {
      if (!still) this.count(won);
    });
    // The lights go round once it has counted up.
    for (let i = 0; i < (record ? 3 : 1); i++) this.after(WAIT + COUNT + i * JACKPOT, () => jackpot(this.root, i === 1 ? 'stars' : 'coins'));
  }

  stop(): void {
    this.timers.forEach(clearTimeout);
    this.timers = [];
    cancelAnimationFrame(this.frame);
  }

  private after(delay: number, action: () => void): void {
    this.timers.push(setTimeout(action, delay));
  }

  private count(won: number): void {
    const start = performance.now();
    const next = (now: number) => {
      const t = Math.min(Math.max((now - start) / COUNT, 0), 1);
      this.amount.textContent = signed(Math.round(won * (1 - (1 - t) ** 3)));
      if (t < 1) this.frame = requestAnimationFrame(next);
    };
    next(start);
  }
}
