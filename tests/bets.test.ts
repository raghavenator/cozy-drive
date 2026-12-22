import { describe, expect, it } from 'vitest';
import { environments } from '../src/environments';
import { Bets, START_BUX } from '../src/race/Bets';
import { chance, ODDS_WEIGHTS } from '../src/race/Odds';
import odds from '../src/race/odds.json';
import { Race, raceCar } from '../src/race/Race';
import { vehicles } from '../src/vehicle';
import { VehiclePhysics } from '../src/vehicle/VehiclePhysics';
import { Terrain } from '../src/world/Terrain';

describe('bets', () => {
  it('pays more for the less likely car, and nothing for the loser', () => {
    const bets = new Bets();
    bets.setChance(0.8);
    expect([bets.pays(0, 20), bets.pays(1, 20)]).toEqual([25, 100]);
    bets.bet(0, 20);
    bets.bet(1, 20);
    expect(bets.bux).toBe(60);
    bets.settle(1);
    expect(bets.bux).toBe(160);
    expect(bets.won).toBe(60);
  });

  it('sells for what the shares are worth now', () => {
    const bets = new Bets();
    bets.setChance(0.5);
    bets.bet(0, 40);
    expect(bets.value(0)).toBe(40);
    bets.setChance(0.75);
    expect(bets.value(0)).toBe(60);
    bets.cashOut(0);
    expect(bets.bux).toBe(START_BUX + 20);
    bets.settle(0);
    expect(bets.bux).toBe(START_BUX + 20);
  });

  it('never spends more than there is, or takes bets after the finish', () => {
    const bets = new Bets();
    expect(bets.bet(0, START_BUX + 1)).toBe(false);
    expect(bets.bet(0, START_BUX)).toBe(true);
    expect(bets.bet(1, 10)).toBe(false);
    bets.settle(0);
    bets.settle(0);
    expect(bets.bux).toBe(2 * START_BUX);
    expect(bets.bet(1, 10)).toBe(false);
  });

  it('always leaves something to win', () => {
    const bets = new Bets();
    bets.setChance(1);
    expect(bets.price[0]).toBeLessThan(1);
    expect(bets.price[1]).toBeGreaterThan(0);
  });
});

describe('win predictor', () => {
  const terrain = new Terrain(environments[0], environments[0].trail.seed);
  const line = (held = false) => {
    const race = new Race([0, 1].map((i) => new VehiclePhysics(raceCar(vehicles[i]), terrain.ground)) as [VehiclePhysics, VehiclePhysics]);
    for (const racer of race.racers) racer.self = true;
    race.start(terrain);
    race.held = held;
    return race;
  };

  it('has the right size, and expects hard to beat easy from either side', () => {
    expect(odds).toHaveLength(ODDS_WEIGHTS);
    expect(chance(odds, line(), ['hard', 'easy'], terrain)).toBeGreaterThan(0.8);
    expect(chance(odds, line(), ['easy', 'hard'], terrain)).toBeLessThan(0.2);
  });

  it('is sure of a car far in front near the finish', () => {
    const race = line();
    const { route, goal } = terrain;
    for (const [i, left] of [[0, 60], [1, 260]]) race.racers[i].car.placeAt(route.xAt(goal.z - left), goal.z - left, 0);
    expect(chance(odds, race, ['hard', 'hard'], terrain)).toBeGreaterThan(0.95);
  });

  it('holds the start until the bets are in', () => {
    const race = line(true);
    for (let i = 0; i < 1200; i++) race.step(1 / 120, terrain, () => {});
    expect(race.waiting).toBe(true);
    expect(race.clock).toBe(-3);
    race.held = false;
    for (let i = 0; i < 480; i++) race.step(1 / 120, terrain, () => {});
    expect(race.clock).toBeGreaterThan(0);
  });
});
