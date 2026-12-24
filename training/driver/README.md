# The AI driver

In the game, the AI picks the racing moves and an ordinary hand-written autopilot does the driving. This is a small network
that does the driving itself: steering and pedal, 20 times a second. **It is an experiment and not in the game yet.**

## How it learned

It copied the autopilot, which is called imitation learning. The network has 1,538 numbers.

- **It sees** where the trail goes at seven points from 6 to 70 metres ahead (as angles, not pictures), how far it is from
  the middle, its speed, sideways slide and spin, and whether the finish is near.
- **It answers** with steering and pedal.
- **It practised** on one trail, autumn maples, aiming for one speed, 24 m/s. Every run recorded 96 drives, about 155,000 moments.

Three ways of practising were compared, three runs each:

| Way | Who drives while it learns |
|---|---|
| Watch | Always the autopilot. The student only looks on. |
| Coach | The student, after the first round. The autopilot says what it would have done (known as DAgger). |
| Shoved | Like coach, but half of the drives start off the trail and get shoved sideways. |

## Results

60 drives per run, from starts used for nothing else, on the game's exact ground. Averages of three runs.

| | Finished | Time | Off the trail | Off the trail when shoved |
|---|---|---|---|---|
| Autopilot | 60/60 | 80.7 s | 0.2% | 8.0% |
| Watch | all | 80.5 s | 0.2% | 11.3% |
| Coach | all | 80.6 s | 0.4% | 10.1% |
| Shoved | all | 80.7 s | 0.3% | **8.2%** |

- On a normal drive, just watching was enough. The differences there are too small to mean anything.
- Shoves show the difference. A student that only watched good driving rarely saw how to get out of trouble.
- All nine also finished every shoved drive.

The best shoved run is kept in `driver.json`. On trails it never practised, 12 drives each:

| Trail | AI driver | Autopilot |
|---|---|---|
| Northern lights | 12/12, 85.4 s | 85.3 s |
| Coastal cliffs | 12/12, 91.9 s | 91.9 s |
| Spring meadow | 12/12, 69.3 s | 69.5 s |
| Green hills | 12/12, 84.7 s | 84.5 s |
| Desert mesas | **10/12**, off the trail 15% of the time | 12/12, 139.7 s |

The desert climb goes wrong because the autopilot slows down there and follows a special line up the rocks. The student was
never shown either, and nothing it sees tells it that it is on a climb.

## What this does not show

- It copies its teacher, so it cannot be expected to beat it. That needs practice with a reward.
- It drove alone: no other car, lanes, boosts or overtaking, and only one speed.
- Practice drives have no trees. On normal drives it stayed within 3.4 metres of the middle, but a shoved car could hit one.

## Run it

```
npx rolldown training/driver/train.ts --platform node -f esm -o training/models/driver-train.mjs
node training/models/driver-train.mjs learn
node training/models/driver-train.mjs exam
```

Each takes about a minute on a 16-thread PC, because runs and tests happen side by side. `brain.ts` is the network and what it
sees, `track.ts` the practice drive, and `train.ts` the learning and the exam.
