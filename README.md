# Cozy Drive

A calm 3D driving game for the browser. No damage, no fail states, and no timers unless you choose to race.

**Play it:** https://raghavenator.github.io/cozy-drive/

Pick one of six places and three cars, then drive a trail from A to a landmark at B, or wander off anywhere. Every route is generated from a seed.

## Talk to it

![Typing to the car](docs/images/talk.jpg)

Pick **AI mode** on the title screen. In a **single drive** you type what you want: "take it slow", "make it sunset", "do a drift". In an **AI race** you pick two to four cars. Command one against rivals that taught themselves to race, command several, or watch the rivals race and see what each one is thinking. Each car can be steered by ordinary code or by [an AI driver that learned to drive](training/driver/README.md). You can also bet BUX, pretend points, on who wins, with live odds from [a network that watched 14,000 races](training/predictor/README.md). A small language model, trained for this game, reads the messages in your browser, with no server and no cost per message. [How it was built, and how well it works](docs/talk-to-the-car.md).

## Run it

Needs Node 20.19 or newer.

```
npm install
npm run dev
```

Then open http://localhost:5173. `npm test` runs the physics and world tests and `npm run build` makes a production build.

## Controls

| Key | Action |
| --- | --- |
| Up / Down | Accelerate / brake, then reverse |
| Left / Right | Steer |
| Space | Handbrake |
| R | Gently put the car back on its wheels |
| C | Chase or hood camera. In an AI race: follow all the cars, or one of them |
| H | Headlights |
| M | Mute |
| P | Photo mode: freezes the car, drag to orbit, scroll to zoom |
| ` | Tuning panel |
| Esc | Menu: change place or car, day and night, rain, sound, graphics quality |

On a phone or tablet, push the on-screen stick where you want to go (down brakes, then reverses) and hold the round button with the parking brake symbol for the handbrake. The headlights button is above it. Reset, camera, photo mode and the menu are at the top right. Prefer steering with your right thumb? Turn on **Joystick right** in the menu and everything swaps sides. The stick's feel is set in `src/config/touch.ts`.

## Where to tweak things

| File | What it holds |
| --- | --- |
| `src/vehicle/configs/*.ts` | One file per vehicle: engine, suspension, tyres, steering, shape, colours |
| `src/config/driving.ts` | Gravity, input smoothing, driving assists |
| `src/config/camera.ts` | Chase and hood camera |
| `src/config/surfaces.ts` | Grip, drag, spray, tyre tracks and sound per surface |
| `src/config/dayNight.ts` | Length of a day and the sky colours through it |
| `src/config/quality.ts` | Low, medium and high graphics presets |
| `src/config/audio.ts` | Sound levels, and paths for your own music or ambience files |
| `src/environments/*.ts` | One file per environment: land shape, trail, plants, landmarks, lakes or coast, wildlife, light, aurora, stars, snow, fog, wind, colour grade |

Changes in the tuning panel are live but not saved. Use "Copy settings as JSON" to keep them.

## Architecture

- `src/Game.ts` wires the modules together and runs the frame loop.
- `src/core` has keyboard input, math helpers and the fixed 120 Hz physics clock. Rendering interpolates between steps.
- `src/vehicle` splits each car in three: `DriveInput` (smooths keys), `VehiclePhysics` (suspension rays and tyre forces, no rendering) and `VehicleModel` (meshes, no physics).
- `src/world` builds one place from an environment and a seed. `Terrain` is the pure height function, `Route` is the trail, `TerrainChunks` and `Foliage` draw what is near the car, and `World` ties them together. Physics only sees the `Ground` interface, a single `raycast` method. Rapier can implement that later without changing the suspension or tyre code. Trees, rocks and buildings are simple circles that nudge the car away through `VehiclePhysics.pushFrom`.
- `src/talk` is **Talk to the car**, the single drive of AI mode. A `Brain` turns a typed sentence into a `Command` from the fixed list in `commands.ts`, and `Autopilot` and `TalkMode` carry it out. `ModelBrain` runs the trained model in a worker and falls back to `wordMatcher` if it cannot load. `examples.ts` has the messages to tap. Speeds and distances are in `src/config/autopilot.ts`.
- `src/race` is the **AI race**: two to four cars on one trail. `RivalBrain` is the rival's small network and `rival.json` its trained numbers ([how it learned](training/rival/README.md)). The steering is done by the autopilot, which is ordinary code, or by `DriverBrain`, [a small network that learned to drive by copying it](training/driver/README.md). `Odds` is the win predictor and `Bets` the betting rules. `Race` has the rules and the racing moves, tuned in `src/config/race.ts`.
- `training` has the Python scripts and sentences behind the model.
- `src/environments` holds environment configs. `trail` in each one sets the route: its seed, length, bends and where B lies. Adding `trail.climb` turns it into an off-road climb, as in Desert Sunset Mesas: total height, number of steep pitches, how often obstacles come and how tough they are. `src/world/Climb.ts` shapes the ledges, humps, slabs, dips, leaning stretches, loose sand and boulders. AI mode clears the boulders, which only held the cars up.
- `src/sky` has the dome, stars and moon. `AuroraMap` draws the aurora into a small texture of the upper sky, and the dome, the snow and the lake ice all read from it, so the reflections always match.
- `src/sky/DayNight.ts` works out the light for any hour and weather. Each place blends its signature light in around its own hour.
- `src/effects` has snow, leaves, rain, fireflies, butterflies and gulls (grouped by `Atmosphere`), tyre spray and tracks, and post-processing.
- On the coast, `Terrain.edgeSolid` gently turns cars back at the cliff fence.
- `src/audio` synthesizes everything (engine, tyres, wind, surf, birds, music), so there are no sound files to load.
- `src/camera`, `src/ui` and `src/debug` each do what they say.

## Phases

1. **Driving feel** (done): one car, cameras, tuning panel.
2. **The drive** (done): chunked noise terrain, trail, A to B, arrival moment.
3. **Northern Lights Tundra** (done): aurora, stars, snow, frozen lakes, post-processing, sound, pause menu and quality presets.
4. **More** (done): SUV, pickup, four more environments, title screen, day/night cycle and soft rain.
5. **Talk to the car** (done): typed commands read by a small model, and AI race mode.

## Deploying

Every push to `main` runs the tests, builds, and publishes to GitHub Pages.
