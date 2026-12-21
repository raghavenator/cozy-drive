import { TalkBox } from '../ui/TalkBox';
import type { DriveKeys } from '../vehicle/DriveInput';
import { Autopilot } from './Autopilot';
import { type Command, isEmpty, summarise } from './commands';
import type { ModelBrain } from './ModelBrain';
import { TALK_EXAMPLES } from './examples';
import { type CarHooks, nameOf, obey } from './obey';

/** "Talk to the car": reads what the player types and gets the car to do it. */
export class TalkMode {
  private readonly box: TalkBox;
  private readonly pilot = new Autopilot((at) => this.box.say(`Here we are, ${nameOf(at, this.hooks.world())}. Where to next?`));

  constructor(parent: HTMLElement, readonly brain: ModelBrain, private readonly hooks: CarHooks) {
    this.box = new TalkBox(parent, (text) => void this.hear(text));
    brain.watch(() => this.box.note(brain.note));
  }

  /** A fresh drive: parked and waiting to be told what to do. */
  reset(): void {
    this.pilot.reset(this.hooks.world().terrain);
    this.box.offer(TALK_EXAMPLES, 3);
    this.box.say(`Hi, I'm ${this.hooks.car.config.name}. Where shall we go?`);
  }

  setVisible(visible: boolean): void {
    // Nobody else pays for the download.
    if (visible) this.brain.load();
    this.box.setVisible(visible);
  }

  get bottom(): number {
    return this.box.bottom;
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
    const meanings = await this.brain.read(text);
    // Racing moves are never what is meant without a race.
    const possible = meanings.filter((command, i) => !i || command.tactic === 'none');
    if (possible.length > 1) this.box.ask(text, possible, (command) => this.act(text, command));
    else this.act(text, possible[0]);
  }

  private act(text: string, command: Command): void {
    if (!isEmpty(command)) this.box.say(obey(command, this.pilot, this.hooks), text, summarise(command));
    else this.box.say("Sorry, I didn't get that. Try \"go to the landmark\" or \"turn the lights on\".", text);
  }
}
