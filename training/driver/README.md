# The AI driver

In the game, the AI picks the racing moves and an ordinary hand-written autopilot does the driving. This is a small network
that does the driving itself: steering and pedal, 20 times a second. **It is an experiment and not in the game yet.**

It copies the autopilot, which is called imitation learning. The network has 1,570 numbers.

- **It sees** where the trail goes at seven points from 6 to 70 metres ahead (as angles, not pictures), how far it is from
  the middle, its speed, sideways slide and spin, whether the finish is near, and whether this is a rocky climb.
- **It answers** with steering and pedal.
- **It aims** for one speed on straights, 24 m/s, because that is what its teacher did.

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

The best one is kept in `driver.json`, chosen on other drives than these. Average times, 6 drives per trail:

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

## What this does not show

- It copies its teacher, so it cannot be expected to beat it. That needs practice with a reward.
- It drove alone: no other car, lanes, boosts or overtaking, and only one speed.
- Practice drives have no trees. On normal drives on the game's trails it stayed within 3.3 metres of the middle, but a shoved car could hit one.

## Run it

```
npx rolldown training/driver/train.ts --platform node -f esm -o training/models/driver-train.mjs
node training/models/driver-train.mjs learn
node training/models/driver-train.mjs exam
```

Each takes a minute or so on a 16-thread PC, because runs and tests happen side by side. `brain.ts` is the network and what it
sees, `track.ts` the practice drive, and `train.ts` the learning and the exam.
