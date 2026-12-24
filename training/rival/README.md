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

| Opponent | Run 0, the game's first hard rival | Run 1 | Run 2 |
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

## More practice at today's speeds

The game's races later became faster, so run 0 carried on for 11,520 more races at 22 to 26 m/s (`train.ts` with `more`).
More than that did not help: of 40 check races against saved boosts it won 19 at the start, 24 after 11,520 races and 23 after 23,040.
The new network against the old one, 200 races on each trail (`compare.ts`):

| | New | Old |
|---|---|---|
| Against each other, all six trails | 651 of 1,200 | 549 of 1,200 |
| Against saved boosts, the five practice trails | 621 of 1,000 | 589 of 1,000 |
| Against saved boosts, the desert | 100 of 200 | 133 of 200 |

So it is a little better where it practised and worse on the desert, which it never sees in practice. It is now the hard
rival. With 16 races a trail the two looked the same: small differences need many races.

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
| Main reason for boosting | distance left, 80 of 80 | its own boosts left (34%), if it is already passing (30%), the gap (36%) |
| Metres to go when boosting, middle value | 145 | 827 |
| Earliest and latest boost, metres to go | 181 and 58 | 1,552 and 226 |

So the extra training taught it one thing above all: when to boost.

## Easy and hard

| Level | Network | Cruising speed |
|---|---|---|
| Easy | run 0 after 5,760 races | 21 m/s |
| Hard | run 0 after 46,080 races | 26 m/s, the most a player can ask for |

So the levels differ in speed as well as in skill. Races on five trails:

| | Random moves | Saved boosts |
|---|---|---|
| Easy, player at "go fast" (23 m/s) | 27 of 60 | 2 of 60 |
| Hard, player at "go fast" | 60 of 60 | 52 of 60 |
| Hard, player flat out too (26 m/s) | 54 of 60 | 32 of 60 |

Easy practised at 19 to 23 m/s, before race speeds went up.

## Why those speeds

An overtake adds 4 m/s, costs nothing and can be used again and again. At the old "go fast" of 19 m/s, a car that only
overtook beat one cruising at 21 in 32 of 32 races. Now a car going flat out and one going fast with overtakes are close:
36 wins to 44. At 28 m/s the engine has too little left to pass with, and on one trail the car in front halfway won all
16 races. At equal speed, overtaking still beats doing nothing.

## Two rivals

The game can also let every car drive itself. They then race at the same speed, 24 m/s give or take 0.4, so only their
thinking differs. In 160 such races on five trails (`duel.ts`), hard beat easy 154 times. When hard raced itself, the first
car won 49 of 80.

The rival only ever trained against one other car. In races between three or four it looks at the car just ahead, or the
one just behind when it leads. In 72 races between two hard and two easy rivals, a hard one won 70.

## Run it

```
npx rolldown training/rival/train.ts --platform node -f esm -o training/models/rival-train.mjs
node training/models/rival-train.mjs 0 60
npx rolldown training/rival/exam.ts --platform node -f esm -o training/models/rival-exam.mjs
node training/models/rival-exam.mjs 0 training/models/rival-0.json:-1
```

`node training/models/rival-train.mjs 10 40 more` carries on from the hard rival in the game.

The game reads the two chosen networks from `src/race/rival.json`.
