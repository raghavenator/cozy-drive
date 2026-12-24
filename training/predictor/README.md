# The win predictor

Before and during an AI race, the game shows each car's chance of winning, and you can bet pretend points called BUX on it.
The chance comes from a small network that learned by watching races.

## How it learned

1. **Watch.** 14,004 practice races between two, three or four cars: hard rivals, easy rivals and stand-in players, on all
   six trails. Half the cars were steered by the autopilot and half by [the AI driver](../driver/README.md). Every two
   seconds it noted what the race looked like, and at the end, who won.
2. **Learn.** The network has 464 numbers. It compares two cars at a time. A car's score is the sum of its comparisons with
   all the others, and the scores become chances that add up to 100%. So one network works for any number of cars.
3. **Test.** 9,802 races to learn from, 1,401 to decide when to stop, and 2,801 it never saw for the results below.

This is supervised learning: every example comes with the right answer. The rival learned differently, by
[trying things and keeping what won](../rival/README.md).

## Results on the 2,801 unseen races

How often it picks the winner, next to guessing "whoever is ahead":

| Moment in the race | 2 cars | 3 cars | 4 cars |
|---|---|---|---|
| At the start | 77% (45%) | 63% (35%) | 55% (27%) |
| First half | 80% (55%) | 69% (43%) | 65% (38%) |
| Second half | 87% (73%) | 80% (66%) | 79% (67%) |
| All moments | 83% (64%) | 74% (54%) | 72% (52%) |

For betting, the percentage matters more than the pick. When it says 68%, that car should win about 68 times in 100:

| It says about | 2% | 17% | 32% | 50% | 68% | 83% | 97% |
|---|---|---|---|---|---|---|---|
| Won, 2 cars | 3% | 16% | 35% | 50% | 65% | 84% | 97% |
| Won, 3 cars | 3% | 20% | 36% | 48% | 64% | 78% | 95% |
| Won, 4 cars | 2% | 18% | 33% | 48% | 66% | 80% | 96% |

- With three or four cars it is a few points too sure of its favourites.
- The desert is the hardest trail to call: 68%.
- **It did not need to know who steers.** Trained again without that input, it did as well: 76.6% against 76.4%, with
  almost the same error (0.315 against 0.313). Speed and position already say enough.
- The first version had only watched two cars steered by the autopilot. On the new two-car races it picks as well, 83%, but
  its percentages are a little further off: an error of 0.240 against 0.228. It gave an AI driver 50% against an
  autopilot, where the AI driver won 55%.
- **The players were programs.** How good the odds are when a real person drives has not been measured.

"Error" is the Brier score: the squared distance between the chances and what happened, added up over the cars. Lower is
better.

## How the betting works

You start each race with 100 BUX, and none carry over. The game only remembers your best win. A share in a car
pays 1 BUX if it wins. Its price is the car's chance, kept between 2% and 98%. So 25 BUX on a car with a 50% chance pays 50. You can sell before the finish at the
current price. There is no house cut, and your bets do not move the price.

`src/race/Odds.ts` is the network, `Bets.ts` the rules, `BetPanel.ts` the screen and `OddsChart.ts` the chart.

## Run it

```
npx rolldown training/predictor/train.ts --platform node -f esm -o training/models/predictor.mjs
node training/models/predictor.mjs watch 14000
node training/models/predictor.mjs learn
node training/models/predictor.mjs learn blind
```

`learn` prints the results and writes `src/race/odds.json`. `learn blind` hides who steers, and only prints. Run both again whenever the rivals or race speeds change.
