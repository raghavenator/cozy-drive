# Cozy Drive

A calm 3D driving game for the browser. No timers, no damage, no fail states.

**Play it:** https://raghavenator.github.io/cozy-drive/

**Status: Phase 1.** One car on a test ground, for tuning the driving feel.

## Run it

Needs Node 20.19 or newer.

```
npm install
npm run dev
```

Then open http://localhost:5173. `npm test` runs the physics tests and `npm run build` makes a production build.

## Controls

| Key | Action |
| --- | --- |
| Up / Down | Accelerate / brake, then reverse |
| Left / Right | Steer |
| Space | Handbrake |
| R | Gently put the car back on its wheels |
| C | Chase or hood camera |
| H | Headlights |
| P | Photo mode: freezes the car, drag to orbit, scroll to zoom |
| ` | Tuning panel |

## Where to tweak things

| File | What it holds |
| --- | --- |
| `src/vehicle/configs/*.ts` | One file per vehicle: engine, suspension, tyres, steering, shape, colours |
| `src/config/driving.ts` | Gravity, input smoothing, driving assists |
| `src/config/camera.ts` | Chase and hood camera |
| `src/config/surfaces.ts` | Grip and drag per surface |
| `src/config/testGround.ts` | Test ground light, sky and fog |

Changes in the tuning panel are live but not saved. Use "Copy settings as JSON" to keep them.

## Architecture

- `src/Game.ts` wires the modules together and runs the frame loop.
- `src/core` has keyboard input, math helpers and the fixed 120 Hz physics clock. Rendering interpolates between steps.
- `src/vehicle` splits each car in three: `DriveInput` (smooths keys), `VehiclePhysics` (suspension rays and tyre forces, no rendering) and `VehicleModel` (meshes, no physics).
- `src/world` provides the ground. Physics only sees the `Ground` interface, a single `raycast` method. Rapier can implement that later without changing the suspension or tyre code. Collisions with trees and rocks will need forces fed into `VehiclePhysics`.
- `src/camera`, `src/sky`, `src/ui` and `src/debug` each do what they say.

## Phases

1. **Driving feel** (this one): test ground, one car, cameras, tuning panel.
2. **The drive:** chunked noise terrain, trail, A to B, arrival moment.
3. **Northern Lights Tundra:** `src/environments` and `src/audio`, aurora, stars, snow, post-processing, sound.
4. **More:** SUV, pickup, the other four environments, title screen, pause menu and quality presets.
