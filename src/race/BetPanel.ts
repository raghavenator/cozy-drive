import { saveSettings, settings } from '../core/settings';
import { vehicleTile } from '../ui/cardArt';
import { jackpot } from '../ui/jackpot';
import { onTap } from '../ui/onTap';
import type { BetResult } from '../ui/Winnings';
import type { VehicleConfig } from '../vehicle/types';
import { Bets } from './Bets';
import { OddsChart } from './OddsChart';

const STAKES = [10, 25, 50];

/** The win predictor's live odds, and a market to bet BUX on them. */
export class BetPanel {
  bets = new Bets();
  private readonly root = document.createElement('section');
  private readonly purse: HTMLElement;
  private readonly best: HTMLElement;
  private readonly bar: HTMLElement;
  private readonly stakes: HTMLButtonElement[];
  private readonly sides: HTMLButtonElement[];
  private readonly held: HTMLButtonElement[];
  private readonly result: HTMLElement;
  private readonly go: HTMLButtonElement;
  private readonly chart = new OddsChart();
  private names = ['', ''];
  /** This race's bets won more than any before. */
  private record = false;
  /** BUX per bet, or null for everything. */
  private stake: number | null = STAKES[1];

  constructor(parent: HTMLElement, onStart: () => void) {
    this.root.className = 'bets';
    this.root.setAttribute('aria-label', 'Bets');
    this.root.innerHTML = `
      <header><b>Who will win?</b><small></small><span class="purse"></span></header>
      <div class="odds" role="img"><i data-car="0"></i><b></b><b></b><i data-car="1"></i></div>
      <div class="stakes" role="group" aria-label="BUX per bet">${[...STAKES, 'All'].map((s) => `<button type="button">${s}</button>`).join('')}</div>
      <div class="sides"><button type="button"></button><button type="button"></button></div>
      <div class="held"><button type="button"></button><button type="button"></button></div>
      <p role="status"></p>
      <button type="button" class="go">Start the race</button>`;
    this.root.querySelector('.odds')!.after(this.chart.canvas);
    const all = (selector: string) => [...this.root.querySelectorAll<HTMLButtonElement>(`${selector} button`)];
    this.purse = this.root.querySelector('.purse')!;
    this.best = this.root.querySelector('header small')!;
    this.bar = this.root.querySelector('.odds')!;
    this.stakes = all('.stakes');
    this.sides = all('.sides');
    this.held = all('.held');
    for (const button of [...this.sides, ...this.held]) button.innerHTML = '<i></i><span><b></b><small></small></span>';
    this.result = this.root.querySelector('p')!;
    this.go = this.root.querySelector('.go')!;
    // Leaves a message box focused.
    this.root.addEventListener('mousedown', (e) => e.preventDefault());
    this.stakes.forEach((button, i) => onTap(button, () => {
      this.stake = STAKES[i] ?? null;
      this.show();
    }));
    this.sides.forEach((button, car) => onTap(button, () => {
      if (!this.bets.bet(car, this.amount)) return;
      this.chart.mark(car, false, this.bets.price[0]);
      jackpot(button);
      this.show();
    }));
    this.held.forEach((button, car) => onTap(button, () => {
      this.bets.cashOut(car);
      this.chart.mark(car, true, this.bets.price[0]);
      this.show();
    }));
    onTap(this.go, onStart);
    parent.append(this.root);
    this.setVisible(false);
  }

  /** A fresh purse for a new race. */
  start(cars: VehicleConfig[]): void {
    this.bets = new Bets();
    this.record = false;
    this.names = cars.map(({ name }) => name);
    this.chart.start(cars);
    cars.forEach((car, i) => {
      this.root.style.setProperty(`--car${i}`, car.colors.body);
      for (const spot of [this.bar.querySelector(`[data-car="${i}"]`)!, this.sides[i].children[0], this.held[i].children[0]]) spot.innerHTML = vehicleTile(car);
    });
    this.show();
  }

  /** `waiting` shows the start button, for races nobody else sets off. `at` is how far the race is, 0..1, or null before the start. */
  update(chance: number, waiting: boolean, at: number | null): void {
    this.go.hidden = !waiting;
    this.bets.setChance(chance);
    if (at !== null) this.chart.add(at, this.bets.price[0]);
    this.show();
  }

  finish(winner: number): void {
    this.bets.settle(winner);
    const { won, placed } = this.bets;
    this.record = placed > 0 && won > settings.bestWin;
    if (this.record) {
      settings.bestWin = won;
      saveSettings();
    }
    this.chart.add(1, winner ? 0 : 1);
    this.go.hidden = true;
    this.show();
    if (won > 0) jackpot(this.result, 'coins');
  }

  /** Pixels it takes from the bottom of a phone's screen. */
  get height(): number {
    return this.root.inert ? 0 : window.innerHeight - this.root.getBoundingClientRect().top;
  }

  setVisible(visible: boolean): void {
    this.root.classList.toggle('shown', visible);
    this.root.inert = !visible;
  }

  /** How the bets went, or null if there were none. */
  get outcome(): BetResult | null {
    const { won, placed } = this.bets;
    return placed ? { won, best: settings.bestWin, record: this.record } : null;
  }

  private get amount(): number {
    return this.stake ?? this.bets.bux;
  }

  private show(): void {
    const { bets, names, amount } = this;
    const over = bets.winner !== null;
    const first = Math.round(bets.price[0] * 100);
    const percent = [first, 100 - first];
    put(this.purse, `${bets.bux} BUX`);
    put(this.best, settings.bestWin > 0 ? `Best win +${settings.bestWin}` : '');
    this.root.classList.toggle('over', over);
    this.bar.style.setProperty('--share', `${over ? (bets.winner ? 0 : 100) : first}%`);
    this.bar.setAttribute('aria-label', names.map((name, i) => `${name} ${percent[i]}%`).join(', '));
    this.bar.querySelectorAll('b').forEach((label, i) => put(label, over ? (bets.winner === i ? 'Winner!' : '') : `${percent[i]}%`));
    this.stakes.forEach((button, i) => button.setAttribute('aria-pressed', String((STAKES[i] ?? null) === this.stake)));
    this.sides.forEach((button, car) => {
      button.disabled = over || amount <= 0 || amount > bets.bux;
      const pays = bets.pays(car, amount);
      label(button, amount > 0 ? `Bet ${amount}` : 'No BUX', amount > 0 ? `win ${pays}` : 'left', `Bet ${amount} BUX on ${names[car]}, pays ${pays} if it wins`);
    });
    this.held.forEach((button, car) => {
      button.hidden = over || bets.shares[car] <= 0;
      const pays = Math.round(bets.shares[car]);
      label(button, `Sell for ${bets.value(car)}`, `or win ${pays}`, `Sell your bet on ${names[car]} for ${bets.value(car)} BUX. It cost ${bets.paid[car]} and pays ${pays} if it wins`);
    });
    this.result.hidden = !over;
    if (over) put(this.result, bets.placed ? (bets.won < 0 ? `You lost ${-bets.won} BUX` : `You won ${bets.won} BUX${bets.won ? '!' : ''}`) : 'No bets this time.');
  }
}

/** The words beside a car's picture. `full` names the car, for screen readers. */
function label(button: HTMLElement, big: string, small: string, full: string): void {
  put(button.querySelector('b')!, big);
  put(button.querySelector('small')!, small);
  if (button.getAttribute('aria-label') !== full) button.setAttribute('aria-label', full);
}

/** Only touches the page when something changed. */
function put(element: Element, text: string): void {
  if (element.textContent !== text) element.textContent = text;
}
