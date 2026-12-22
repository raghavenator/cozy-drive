# The win predictor

Before and during an AI race, the game shows each car's chance of winning, and you can bet pretend points called BUX on it.
The chance comes from a small network that learned by watching races.

## How it learned

1. **Watch.** 9,000 practice races between hard rivals, easy rivals and stand-in players, on all six trails. Every two
   seconds it noted what the race looked like, and at the end, who won.
2. **Learn.** The network has 416 numbers. It scores each car's position in the race, and the difference between the two
   scores becomes a chance. The two chances always add up to 100%.
3. **Test.** 6,300 races to learn from, 900 to decide when to stop, and 1,800 it never saw for the results below.

This is supervised learning: every example comes with the right answer. The rival learned differently, by
[trying things and keeping what won](../rival/README.md).

## Results on the 1,800 unseen races

| Moment in the race | Picks the winner | Guessing "whoever is ahead" |
|---|---|---|
| At the start | 76% | 51% |
| First quarter | 80% | 54% |
| Second quarter | 84% | 60% |
| Third quarter | 87% | 66% |
| Last quarter | 92% | 80% |
| All moments | 86% | 65% |

For betting, the percentage matters more than the pick. When it says 75%, that car should win about 75 times in 100:

| It says | 55% | 65% | 75% | 86% | 97% |
|---|---|---|---|---|---|
| Won, all races | 55% | 63% | 79% | 88% | 97% |
| Won, with a player | 53% | 62% | 74% | 86% | 97% |
| Won, hard against hard | 56% | 72% | 81% | 90% | 96% |

- Two easy rivals are the hardest to call: 66%.
- Between two hard rivals the odds often move early, to 90% or so before halfway. The table shows that is mostly earned: a
  car that far ahead does usually win.
- **The players were programs.** How good the odds are when a real person drives has not been measured.

## How the betting works

You start each race with 100 BUX, and none carry over. The game only remembers your best win. A share in a car
pays 1 BUX if it wins. Its price is the car's chance, kept between 2% and 98%. So 25 BUX on a car with a 50% chance pays 50. You can sell before the finish at the
current price. There is no house cut, and your bets do not move the price.

`src/race/Odds.ts` is the network, `Bets.ts` the rules, `BetPanel.ts` the screen and `OddsChart.ts` the chart.

## Run it

```
npx rolldown training/predictor/train.ts --platform node -f esm -o training/models/predictor.mjs
node training/models/predictor.mjs watch 9000
node training/models/predictor.mjs learn
```

`learn` prints the results and writes `src/race/odds.json`. Run both again whenever the rivals or race speeds change.
