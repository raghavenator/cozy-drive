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
  private sides: HTMLButtonElement[] = [];
  private held: HTMLButtonElement[] = [];
  private readonly result: HTMLElement;
  private readonly go: HTMLButtonElement;
  private readonly chart = new OddsChart();
  private names: string[] = [];
  /** This race's bets won more than any before. */
  private record = false;
  /** BUX per bet, or null for everything. */
  private stake: number | null = STAKES[1];

  constructor(parent: HTMLElement, onStart: () => void) {
    this.root.className = 'bets';
    this.root.setAttribute('aria-label', 'Bets');
    this.root.innerHTML = `
      <header><b>Who will win?</b><small></small><span class="purse"></span></header>
      <div class="odds" role="img"></div>
      <div class="stakes" role="group" aria-label="BUX per bet">${[...STAKES, 'All'].map((s) => `<button type="button">${s}</button>`).join('')}</div>
      <div class="sides"></div>
      <div class="held"></div>
      <p role="status"></p>
      <button type="button" class="go">Start the race</button>`;
    this.root.querySelector('.odds')!.after(this.chart.canvas);
    this.purse = this.root.querySelector('.purse')!;
    this.best = this.root.querySelector('header small')!;
    this.bar = this.root.querySelector('.odds')!;
    this.stakes = [...this.root.querySelectorAll<HTMLButtonElement>('.stakes button')];
    this.result = this.root.querySelector('p')!;
    this.go = this.root.querySelector('.go')!;
    // Leaves a message box focused.
    this.root.addEventListener('mousedown', (e) => e.preventDefault());
    this.stakes.forEach((button, i) => onTap(button, () => {
      this.stake = STAKES[i] ?? null;
      this.show();
    }));
    onTap(this.go, onStart);
    parent.append(this.root);
    this.setVisible(false);
  }

  /** A button per car, with its picture. */
  private buttons(row: string, cars: VehicleConfig[], press: (car: number, button: HTMLButtonElement) => void): HTMLButtonElement[] {
    const buttons = cars.map((config, car) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.style.setProperty('--car', config.colors.body);
      button.innerHTML = `${vehicleTile(config)}<span><b></b><small></small></span>`;
      onTap(button, () => press(car, button));
      return button;
    });
    this.root.querySelector(row)!.replaceChildren(...buttons);
    return buttons;
  }

  /** A fresh purse for a new race. */
  start(cars: VehicleConfig[]): void {
    this.bets = new Bets(cars.length);
    this.root.classList.toggle('many', cars.length > 2);
    this.sides = this.buttons('.sides', cars, (car, button) => {
      if (!this.bets.bet(car, this.amount)) return;
      this.chart.mark(car, false, this.bets.price[car]);
      jackpot(button);
      this.show();
    });
    this.held = this.buttons('.held', cars, (car) => {
      this.bets.cashOut(car);
      this.chart.mark(car, true, this.bets.price[car]);
      this.show();
    });
    // One stretch of the bar per car. With only two there is room for their pictures too.
    this.bar.innerHTML = cars.map((car, i) => `<span style="--car: ${car.colors.body}">${cars.length > 2 ? '<b></b>' : i ? `<b></b>${vehicleTile(car)}` : `${vehicleTile(car)}<b></b>`}</span>`).join('');
    this.record = false;
    this.names = cars.map(({ name }) => name);
    this.chart.start(cars);
    this.show();
  }

  /** `waiting` shows the start button, for races nobody else sets off. `at` is how far the race is, 0..1, or null before the start. */
  update(chances: number[], waiting: boolean, at: number | null): void {
    this.go.hidden = !waiting;
    this.bets.setChances(chances);
    if (at !== null) this.chart.add(at, [...this.bets.price]);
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
    this.chart.add(1, this.names.map((_, car) => (car === winner ? 1 : 0)));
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
    const percent = percentages(bets.price);
    put(this.purse, `${bets.bux} BUX`);
    put(this.best, settings.bestWin > 0 ? `Best win +${settings.bestWin}` : '');
    this.root.classList.toggle('over', over);
    this.bar.setAttribute('aria-label', names.map((name, i) => `${name} ${percent[i]}%`).join(', '));
    ([...this.bar.children] as HTMLElement[]).forEach((part, i) => {
      const share = over ? (bets.winner === i ? 100 : 0) : percent[i];
      part.style.flexGrow = String(share);
      // Too narrow for its number, which the car's button has as well.
      part.classList.toggle('slim', names.length > 2 && share < 14);
      put(part.querySelector('b')!, over ? (share ? 'Winner!' : '') : `${share}%`);
    });
    this.stakes.forEach((button, i) => button.setAttribute('aria-pressed', String((STAKES[i] ?? null) === this.stake)));
    this.sides.forEach((button, car) => {
      button.disabled = over || amount <= 0 || amount > bets.bux;
      const pays = bets.pays(car, amount);
      label(button, amount > 0 ? `Bet ${amount}` : 'No BUX', names.length > 2 ? `${percent[car]}% · ${amount > 0 ? `win ${pays}` : 'left'}` : amount > 0 ? `win ${pays}` : 'left', `Bet ${amount} BUX on ${names[car]}, pays ${pays} if it wins`);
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

/** Whole percentages that still add up to 100. */
function percentages(shares: number[]): number[] {
  const whole = shares.map((share) => Math.floor(share * 100));
  const left = 100 - whole.reduce((a, b) => a + b);
  const order = shares.map((share, i) => ({ i, rest: share * 100 - whole[i] })).sort((a, b) => b.rest - a.rest);
  for (const { i } of order.slice(0, left)) whole[i]++;
  return whole;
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
