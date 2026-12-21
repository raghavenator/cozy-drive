import { TalkBox } from '../ui/TalkBox';
import type { DriveKeys } from '../vehicle/DriveInput';
import type { VehiclePhysics } from '../vehicle/VehiclePhysics';
import type { World } from '../world/World';
import { Autopilot } from './Autopilot';
import { type Command, type Destination, summarise } from './commands';
import { ModelBrain } from './ModelBrain';
import { wordMatcher } from './wordMatcher';

/** Hour of day for each time the car can be asked for. */
const HOURS = { morning: 7.5, midday: 12, sunset: 17.8, night: 22 };

export interface TalkHooks {
  car: VehiclePhysics;
  world(): World;
  setHeadlights(on: boolean): void;
  setHour(hour: number): void;
  /** False if it never rains here. */
  setRain(on: boolean): boolean;
  nextCamera(): void;
}

/** "Talk to the car": reads what the player types and gets the car to do it. */
export class TalkMode {
  /** What turns words into commands. Word matching covers for the model until it has loaded. */
  readonly brain = new ModelBrain(wordMatcher, (progress) => this.showLoading(progress));
  private readonly box: TalkBox;
  private readonly pilot = new Autopilot((at) => this.box.say(`Here we are, ${this.nameOf(at)}. Where to next?`));

  constructor(parent: HTMLElement, private readonly hooks: TalkHooks) {
    this.box = new TalkBox(parent, (text) => void this.hear(text));
  }

  /** A fresh drive: parked and waiting to be told what to do. */
  reset(): void {
    this.pilot.reset(this.hooks.world().terrain);
    this.box.say(`Hi, I'm ${this.hooks.car.config.name}. Where shall we go?`);
  }

  setVisible(visible: boolean): void {
    // Nobody else pays for the download.
    if (visible) this.brain.load();
    this.box.setVisible(visible);
  }

  focus(): void {
    this.box.focus();
  }

  /** The player's own keys always win. Otherwise the autopilot drives. */
  keys(player: DriveKeys, dt: number): DriveKeys {
    if (player.pedal || player.steer || player.handbrake) {
      if (this.pilot.mode === 'driving') this.box.say('You have the wheel. Say "go" when you want me to drive.');
      this.pilot.mode = 'manual';
      return player;
    }
    const { car } = this.hooks;
    if (this.pilot.mode === 'driving' && car.flippedTime > 1.5) car.resetUpright();
    return this.pilot.keys(car, this.hooks.world().terrain, dt);
  }

  async hear(text: string): Promise<void> {
    const command = await this.brain.read(text);
    if (command) this.box.say(this.obey(command), `Understood: ${summarise(command)}`);
    else this.box.say("Sorry, I didn't get that. Try \"go to the landmark\" or \"turn the lights on\".");
  }

  /** Carry out every filled slot, and describe what is happening. */
  private obey(command: Command): string {
    const { car, world } = this.hooks;
    const { terrain, env } = world();
    const done: string[] = [];

    this.pilot.setSpeed(command.speed);
    const reverse = command.direction === 'reverse';
    // Anything new is done nose first unless the player says otherwise.
    if (command.destination !== 'none' || command.drive === 'turnBack') this.pilot.backwards = reverse;
    if (command.drive === 'stop') {
      this.pilot.mode = 'parked';
      done.push('stopping here');
    } else if (command.destination !== 'none') {
      const place = this.nameOf(command.destination);
      done.push(this.pilot.goTo(command.destination, car, terrain) ? `heading for ${place}` : `we're already at ${place}`);
    } else if (command.drive === 'turnBack') {
      const leaving = this.pilot.turnBack(car, terrain);
      done.push(leaving ? 'turning back' : `we're already at ${this.nameOf(this.pilot.destination)}`);
    } else if (command.direction !== 'none') {
      this.pilot.drive(reverse, car, terrain);
    } else if (command.drive === 'go' || (this.pilot.mode !== 'driving' && command.speed !== 'none' && command.speed !== 'slower')) {
      const { destination } = this.pilot;
      done.push(this.pilot.resume(car, terrain) ? `heading for ${this.nameOf(destination)}` : `we're already at ${this.nameOf(destination)}`);
    }

    if (command.direction !== 'none') done.push(reverse ? 'driving backwards' : 'driving forwards');
    if (command.move !== 'none') {
      this.pilot.perform(command.move, car, terrain);
      done.push({ left: 'turning left', right: 'turning right', drift: 'time to drift', driftLeft: 'drifting left', driftRight: 'drifting right' }[command.move]);
    }
    if (command.speed !== 'none') {
      done.push({ slow: 'taking it slow', normal: 'normal speed', fast: 'going fast', slower: 'a bit slower', faster: 'a bit faster' }[command.speed]);
    }
    if (command.headlights !== 'none') {
      this.hooks.setHeadlights(command.headlights === 'on');
      done.push(`lights ${command.headlights}`);
    }
    if (command.time !== 'none') {
      this.hooks.setHour(HOURS[command.time]);
      done.push(`changing to ${command.time}`);
    }
    if (command.rain !== 'none') {
      const can = this.hooks.setRain(command.rain === 'on');
      done.push(can ? `rain ${command.rain}` : `it never rains in ${env.name}`);
    }
    if (command.camera !== 'none') {
      this.hooks.nextCamera();
      done.push('new camera view');
    }
    return `Okay, ${done.join(', ')}.`;
  }

  private showLoading(progress: number): void {
    this.box.note({
      waiting: '',
      loading: `Learning English, ${progress}%. You can already talk to me in simple words.`,
      ready: '',
      failed: 'I could not load my language model, so simple words work best.',
    }[this.brain.state]);
  }

  private nameOf(place: Destination): string {
    return { landmark: this.hooks.world().env.destination, start: 'the start', viewpoint: 'a spot with a view' }[place];
  }
}
