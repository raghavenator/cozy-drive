/** Play money for one race. It is worth nothing, and only the best win is remembered. */
export const START_BUX = 100;
/** A bet always has something to win, and something to lose. */
const SURE = 0.98;

/**
 * A tiny prediction market. A share in a car pays 1 BUX if that car wins and nothing if it loses, so its price is the
 * car's chance of winning. Shares can be sold again at today's price.
 */
export class Bets {
  bux = START_BUX;
  /** For each car: shares held, and BUX paid for them. */
  readonly shares: number[];
  readonly paid: number[];
  readonly price: number[];
  /** The winning car, once the race is decided. */
  winner: number | null = null;
  /** Bets placed this race. */
  placed = 0;

  constructor(cars = 2) {
    this.shares = Array(cars).fill(0);
    this.paid = Array(cars).fill(0);
    this.price = Array(cars).fill(1 / cars);
  }

  /** BUX won so far, or lost if below 0. */
  get won(): number {
    return this.bux - START_BUX;
  }

  /** Every car's chance of winning. Together they make 1. */
  setChances(chances: number[]): void {
    if (this.winner !== null) return;
    // Mixed with an even race, just enough that nobody drops below the least.
    const least = 1 - SURE;
    const low = Math.min(...chances);
    const even = 1 / chances.length;
    const mix = low < least ? (least - low) / (even - low) : 0;
    chances.forEach((chance, car) => (this.price[car] = chance + (even - chance) * mix));
  }

  /** What a bet would pay if the car wins. */
  pays(car: number, stake: number): number {
    return Math.round(stake / this.price[car]);
  }

  bet(car: number, stake: number): boolean {
    if (this.winner !== null || stake <= 0 || stake > this.bux) return false;
    this.bux -= stake;
    this.shares[car] += stake / this.price[car];
    this.paid[car] += stake;
    this.placed++;
    return true;
  }

  /** What a car's shares would sell for now. */
  value(car: number): number {
    return Math.round(this.shares[car] * this.price[car]);
  }

  cashOut(car: number): void {
    if (this.winner !== null) return;
    this.bux += this.value(car);
    this.shares[car] = this.paid[car] = 0;
  }

  settle(winner: number): void {
    if (this.winner !== null) return;
    this.winner = winner;
    this.bux += Math.round(this.shares[winner]);
  }
}
