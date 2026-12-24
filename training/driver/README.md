# The AI driver

In an AI race, one small network picks the racing moves. The driving is done by an ordinary hand-written autopilot, or by this
second network: steering and pedal, 20 times a second. You choose for each car in the race menu.

It copies the autopilot, which is called imitation learning. The network has 1,666 numbers.

- **It sees** where the trail goes at seven points from 6 to 70 metres ahead (as angles, not pictures), how far it is from
  the middle, its speed, sideways slide and spin, whether the finish is near, and whether this is a rocky climb.
- **It answers** with steering and pedal.
- **It takes orders:** which side of the trail to keep to, how fast to go, and how much extra to push. Boosts, overtakes and
  blocks reach the autopilot in just the same way.
- **It does not see the other car.** Neither does the autopilot. The orders already say which side to go for.

## Step 1: one trail

Three ways of practising on autumn maples, three runs each, then 60 drives per run from starts used for nothing else.

| Way | Who drives while it learns | Finished | Time | Off the trail | Off the trail when shoved |
|---|---|---|---|---|---|
| Autopilot | | 60/60 | 80.7 s | 0.2% | 8.0% |
| Watch | Always the autopilot | all | 80.5 s | 0.2% | 11.3% |
| Coach | The student. The autopilot says what it would have done (known as DAgger) | all | 80.6 s | 0.4% | 10.1% |
| Shoved | Like coach, but half of the drives start off the trail and get shoved sideways | all | 80.7 s | 0.3% | **8.2%** |

Watching was enough for a normal drive, but a student that only watched good driving rarely saw how to get out of trouble. So
step 2 uses the shoved way. This driver managed four of the five other trails, but finished only 10 of 12 drives on the desert
climb: the autopilot slows down there, and the student could not see why. (Code: commit `05f4625`.)

## Step 2: all six trails

Three ways again, three runs each, 144 drives and about 266,000 moments per run. The tests are 36 normal drives, 36 with
shoves, and 36 on new roads, like the ones "New route" makes. "Apart" is how many seconds a drive differs from the autopilot's,
worked out for each trail and then averaged.

| Way | Apart, game's trails | Apart, new roads | Off the trail, new roads |
|---|---|---|---|
| Blind: not told that the desert is a climb | 1.7 s | **7.5 s** | 0.6% |
| Sees: told | 0.2 s | 0.2 s | 0.1% |
| Roads: told, and half of the practice is on new roads | 0.3 s | 0.2 s | 0.3% |

- **The blind one found a shortcut.** On the game's own trails it looked fine. On new roads it could not tell a climb from a
  hill: the first one took 113 s in the desert where the autopilot takes 137 s, and was up to 7 s too slow elsewhere.
- **One average hid it.** Too fast and too slow cancelled out, and the first version of the exam picked a blind driver as the
  best. Now every trail is compared by itself.
- **Practising on new roads made no difference.** Six trails were already varied enough.

The best one is kept in `alone.json`, chosen on other drives than these. Average times, 6 drives per trail:

| Trail | AI driver | Autopilot | New roads: AI driver | Autopilot |
|---|---|---|---|---|
| Northern lights | 85.0 s | 85.3 s | 91.1 s | 91.2 s |
| Autumn maples | 80.5 s | 80.7 s | 86.4 s | 86.3 s |
| Desert mesas | 140.4 s | 139.7 s | 137.3 s | 137.0 s |
| Coastal cliffs | 91.8 s | 91.9 s | 98.4 s | 98.3 s |
| Spring meadow | 69.2 s | 69.4 s | 74.4 s | 74.7 s |
| Green hills | 84.3 s | 84.5 s | 86.7 s | 86.9 s |

It finished all 108 of these drives. In 360 more with shoves it finished 359, and tipped over once in the desert. The autopilot finished
all 360.

(Code: commit `5ba50ea`.)

## Step 3: racing orders

Now it practised in real races, by the game's rules: two cars, bumps, changing lanes, boosts, and orders from the rivals and the
stand-in players. Some drives were alone, at any speed from 4 to 26 m/s. Three runs started from nothing and three from the step 2 driver, with
about 255,000 moments each. All six ended up about equally good, so the head start did not matter.

The one kept in `src/race/driver.json`, next to the autopilot on the same drives:

| Alone, three lanes and speeds of 10, 18 and 26 m/s | AI driver | Autopilot |
|---|---|---|
| Finished | 54/54 | 54/54 |
| Finished, when shoved | 36/36 | 36/36 |
| Time apart from the autopilot | 0.9% | |
| Metres from the lane it was told to keep | 1.23 | 1.23 |

| Against the game's autopilot | AI driver | Autopilot |
|---|---|---|
| Overtakes of a steady car that came off | 31% (133/431) | 38% (163/427) |
| Overtakes it held back by blocking | 86% (401/464) | 87% (412/476) |
| Races won with the same tactics, game's trails | 59% (227/384) | 44% (169/384) |
| Races won with the same tactics, new roads | 68% (260/384) | 50% (193/384) |

The last column is a check of the test itself: the autopilot, deciding 20 times a second, against the game's own at 120. It should win about half.

**Why does a copy beat its teacher?** Not by racing smarter. Across all six drivers and two kinds of tactics it won 59%. Without any
boosts or overtakes it won half. With the student driving only the last 125 metres it won 54.5%, and with the student driving only up to there, 54.9%. So
about half of it is the finish, where the autopilot brakes hard in order to park and the student brakes a little less. The rest
is small differences along the way that have not been pinned down. Copying mistakes that happen to help are still mistakes.

Races on one trail are close to repeats of each other, so 60 out of 64 on the coast says less than it seems to.

## In the game

`AiDriver` in `src/race/DriverBrain.ts` sits at the wheel. The autopilot takes over for five seconds if the car stands still for a
second or is more than 20 metres from the trail, and for anything the network never learned: turning, drifting, reversing or
stopping. The driving view (`DriverView.ts`) shows the seven points of road it is given, its steering wheel and its pedals,
and says when the autopilot is helping.

## What this does not show

- It copies its teacher, and its extra wins were not something it was taught or rewarded for.
- It passes a steady car a little less often than the autopilot.
- Practice drives have no trees, so a shoved car could hit one in the game.
- The win predictor learned from races between autopilots, so its odds would be off with this driver in a race.

## Run it

```
npx rolldown training/driver/train.ts --platform node -f esm -o training/models/driver-train.mjs
node training/models/driver-train.mjs learn
node training/models/driver-train.mjs exam
```

Each takes a minute or so on a 16-thread PC, because runs and tests happen side by side. `src/race/DriverBrain.ts` is the network and
what it sees, `track.ts` the practice drive, and `train.ts` the learning and the exam.
