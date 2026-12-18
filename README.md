# Cozy Drive

A calm 3D driving game for the browser. No timers, no damage, no fail states.

**Play it:** https://raghavenator.github.io/cozy-drive/

**Status: Phase 3.** Drive through a snowy night under the northern lights, from a cabin (A) to a fire lookout (B), or wander off across the frozen lakes. A second place, Green Hills, is in the menu. Every route is generated from a seed.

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
| C | Chase or hood camera |
| H | Headlights |
| M | Mute |
| P | Photo mode: freezes the car, drag to orbit, scroll to zoom |
| Esc | Menu: change place, sound, graphics quality |
| ` | Tuning panel |

## Where to tweak things

| File | What it holds |
| --- | --- |
| `src/vehicle/configs/*.ts` | One file per vehicle: engine, suspension, tyres, steering, shape, colours |
| `src/config/driving.ts` | Gravity, input smoothing, driving assists |
| `src/config/camera.ts` | Chase and hood camera |
| `src/config/surfaces.ts` | Grip, drag, spray, tyre tracks and sound per surface |
| `src/config/quality.ts` | Low, medium and high graphics presets |
| `src/config/audio.ts` | Sound levels, and paths for your own music or ambience files |
| `src/environments/*.ts` | One file per environment: land shape, trail, plants, lakes, light, aurora, stars, snow, fog, wind, colour grade |

Changes in the tuning panel are live but not saved. Use "Copy settings as JSON" to keep them.

## Architecture

- `src/Game.ts` wires the modules together and runs the frame loop.
- `src/core` has keyboard input, math helpers and the fixed 120 Hz physics clock. Rendering interpolates between steps.
- `src/vehicle` splits each car in three: `DriveInput` (smooths keys), `VehiclePhysics` (suspension rays and tyre forces, no rendering) and `VehicleModel` (meshes, no physics).
- `src/world` builds one place from an environment and a seed. `Terrain` is the pure height function, `Route` is the trail, `TerrainChunks` and `Foliage` draw what is near the car, and `World` ties them together. Physics only sees the `Ground` interface, a single `raycast` method. Rapier can implement that later without changing the suspension or tyre code. Trees, rocks and buildings are simple circles that nudge the car away through `VehiclePhysics.pushFrom`.
- `src/environments` holds environment configs.
- `src/sky` has the dome, stars and moon. `AuroraMap` draws the aurora into a small texture of the upper sky, and the dome, the snow and the lake ice all read from it, so the reflections always match.
- `src/effects` has snowfall, tyre spray, tyre tracks and post-processing.
- `src/audio` synthesizes everything (engine, tyres, wind, music), so there are no sound files to load.
- `src/camera`, `src/ui` and `src/debug` each do what they say.

## Phases

1. **Driving feel** (done): one car, cameras, tuning panel.
2. **The drive** (done): chunked noise terrain, trail, A to B, arrival moment.
3. **Northern Lights Tundra** (done): aurora, stars, snow, frozen lakes, post-processing, sound, pause menu and quality presets.
4. **More:** SUV, pickup, the other four environments, title screen and day/night cycle.

## Deploying

Every push to `main` runs the tests, builds, and publishes to GitHub Pages.
