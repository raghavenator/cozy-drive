import type { VehiclePhysics } from '../vehicle/VehiclePhysics';
import type { World } from '../world/World';
import type { Autopilot } from './Autopilot';
import type { Command, Destination, Tactic } from './commands';

/** Hour of day for each time the car can be asked for. */
const HOURS = { morning: 7.5, midday: 12, sunset: 17.8, night: 22 };

/** What a command can reach, for one car. */
export interface CarHooks {
  car: VehiclePhysics;
  world(): World;
  setHeadlights(on: boolean): void;
  setHour(hour: number): void;
  /** False if it never rains here. */
  setRain(on: boolean): boolean;
  /** Tries a racing move and says how it went. */
  tactic(tactic: Tactic): string;
  /** False if the camera cannot change now. */
  nextCamera(): boolean;
}

/** Carry out every filled slot, and describe what is happening. */
export function obey(command: Command, pilot: Autopilot, hooks: CarHooks): string {
  const { car, world } = hooks;
  const here = world();
  const { terrain, env } = here;
  const done: string[] = [];

  pilot.setSpeed(command.speed);
  const reverse = command.direction === 'reverse';
  // Anything new is done nose first unless the player says otherwise.
  if (command.destination !== 'none' || command.drive === 'turnBack') pilot.backwards = reverse;
  if (command.drive === 'stop') {
    pilot.mode = 'parked';
    done.push('stopping here');
  } else if (command.destination !== 'none') {
    const place = nameOf(command.destination, here);
    done.push(pilot.goTo(command.destination, car, terrain) ? `heading for ${place}` : `we're already at ${place}`);
  } else if (command.drive === 'turnBack') {
    const leaving = pilot.turnBack(car, terrain);
    done.push(leaving ? 'turning back' : `we're already at ${nameOf(pilot.destination, here)}`);
  } else if (command.direction !== 'none') {
    pilot.drive(reverse, car, terrain);
  } else if (command.drive === 'go' || (pilot.mode !== 'driving' && command.speed !== 'none' && command.speed !== 'slower')) {
    const { destination } = pilot;
    done.push(pilot.resume(car, terrain) ? `heading for ${nameOf(destination, here)}` : `we're already at ${nameOf(destination, here)}`);
  }

  if (command.direction !== 'none') done.push(reverse ? 'driving backwards' : 'driving forwards');
  if (command.move !== 'none') {
    pilot.perform(command.move, car, terrain);
    done.push({ left: 'turning left', right: 'turning right', drift: 'time to drift', driftLeft: 'drifting left', driftRight: 'drifting right' }[command.move]);
  }
  if (command.speed !== 'none') {
    done.push({ slow: 'taking it slow', normal: 'normal speed', fast: 'going fast', slower: 'a bit slower', faster: 'a bit faster' }[command.speed]);
  }
  if (command.tactic !== 'none') done.push(hooks.tactic(command.tactic));
  if (command.headlights !== 'none') {
    hooks.setHeadlights(command.headlights === 'on');
    done.push(`lights ${command.headlights}`);
  }
  if (command.time !== 'none') {
    hooks.setHour(HOURS[command.time]);
    done.push(`changing to ${command.time}`);
  }
  if (command.rain !== 'none') {
    const can = hooks.setRain(command.rain === 'on');
    done.push(can ? `rain ${command.rain}` : `it never rains in ${env.name}`);
  }
  if (command.camera !== 'none') {
    done.push(hooks.nextCamera() ? 'new camera view' : 'the camera is staying on the race');
  }
  return `Okay, ${done.join(', ')}.`;
}

export function nameOf(place: Destination, { env }: World): string {
  return { landmark: env.destination, start: 'the start', viewpoint: 'a spot with a view' }[place];
}
