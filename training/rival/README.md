# The rival that learned to race

In an AI race the other car can drive itself. Every half second a tiny neural network (232 numbers) looks at the race and
picks one: wait, boost, overtake or block. It sees only what the player can see: the gap, speeds, distance left, boosts
left and what the other car is doing. The autopilot still does the steering.

## How it learned

Nobody told it what a good move is. Each round of `train.ts`:

1. makes 48 copies of the network, each with small random changes,
2. races every copy in the same 12 practice races,
3. moves the network toward the changes that did better.

This is called an evolution strategy. Its opponents were hand-written stand-ins for a player and earlier versions of
itself. `practice.ts` runs the game's real cars, physics and trails without drawing, with ground heights remembered on a
half-metre grid. That takes about 0.1 s a race instead of 0.7, and the winner matched in 74 of 78 test races.

One run is 34,560 races and takes about 9 minutes on 8 processor threads.

## Results

Share of 40 check races won during training (run 0):

| Practice races | Random moves | Every move at once | Saves its boosts for the end |
|---|---|---|---|
| 0 | 57% | 85% | 0% |
| 5,760 | 85% | 100% | 3% |
| 17,280 | 98% | 100% | 33% |
| 23,040 | 100% | 100% | 63% |
| 34,560 | 100% | 100% | 65% |

Final exam (`exam.ts`): new races on the game's exact ground, at equal speed, on the five trails it practised on.

| Opponent | Run 0, used in the game | Run 1 | Run 2 |
|---|---|---|---|
| Never makes a move | 60/60 | 60/60 | 60/60 |
| Random moves | 60/60 | 60/60 | 59/60 |
| Every move at once | 60/60 | 60/60 | 60/60 |
| Saves its boosts for the end, the best one written by hand | 41/60 | 39/60 | 41/60 |
| Copycat, never met in training | 60/60 | 60/60 | 60/60 |

On the desert climb, which it never practised on, run 0 won 37 of 40. (It was 32 of 40 when
boulders lay on that trail. AI mode now clears them.)

- It found out by itself that boosts are worth most at the end.
- An untrained network already beats the weaker opponents fairly often, because almost any moves beat none.
- The opponents are programs. How it does against people has not been measured.

## Looking inside

During a race the game draws the network live: what it sees on the left, its moves on the right, and lines for the
signals between them. Aqua pushes for, red against. The bars show how much it favours each move it could make.

The "main reason" is measured, not guessed. The game swaps one thing the rival sees for its average value and checks how
much of the winning move's lead over the runner-up disappears. The thing that takes away the most is the main reason. It
looks at one thing at a time, so it can miss reasons that only work together.

`reasons.ts` counts this over 40 races for each level:

| | Hard | Easy |
|---|---|---|
| Boosts used | 80 | 80 |
| Main reason for boosting | distance left, 80 of 80 | its own boosts left (48%), whether it is passing already (33%), the gap (20%) |
| Metres to go when boosting, middle value | 130 | 970 |
| Earliest and latest boost, metres to go | 175 and 47 | 1,578 and 432 |

So the extra training taught it one thing above all: when to boost.

## Easy and hard

| Level | Network | Cruising speed |
|---|---|---|
| Easy | run 0 after 5,760 races | 17 m/s |
| Hard | run 0 after 34,560 races | 23 m/s, the most a player can ask for |

So the levels differ in speed as well as in skill. With the player at the usual "go fast" (19 m/s), easy won 14 of 24
against random moves and 1 of 24 against saved boosts. Hard won 23 of 24 against saved boosts at that speed, and 17 of 24
when the player also went flat out.

## Two rivals

The game can also let both cars drive themselves. They then race at the same speed, 21 m/s give or take 0.4, so only their
thinking differs. In 160 such races on five trails (`duel.ts`), hard beat easy 156 times. Hard against itself is close to
a coin toss: the first car won 46 of 80.

## Run it

```
npx rolldown training/rival/train.ts --platform node -f esm -o training/models/rival-train.mjs
node training/models/rival-train.mjs 0 60
npx rolldown training/rival/exam.ts --platform node -f esm -o training/models/rival-exam.mjs
node training/models/rival-exam.mjs 0 training/models/rival-0.json:-1
```

The game reads the two chosen networks from `src/race/rival.json`.
