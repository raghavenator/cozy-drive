import { type Command, isEmpty, NOTHING, phrase } from '../talk/commands';
import { jackpot } from './jackpot';
import { onTap } from './onTap';

const YES = /^(yes|yeah|yep|yup|y|correct|exactly)\b[\s!.]*$/i;
const NO = /^(no|nope|nah|n|neither|none)\b[\s!.]*$/i;

/** Message box for "Talk to the car": what it said last, what it understood, examples to tap and a place to type. */
export class TalkBox {
  private readonly root = document.createElement('form');
  private readonly line: HTMLElement;
  private readonly heard: HTMLElement;
  private readonly examples: HTMLElement;
  private readonly loading: HTMLElement;
  private readonly input: HTMLInputElement;
  private readonly choices: HTMLElement;
  /** The answers on offer while the car is asking something. */
  private question: { yes(): void; no(): void } | null = null;
  private visible = false;

  /** Tab in the text box calls this, when set. */
  onTab: (() => void) | null = null;

  constructor(parent: HTMLElement, private readonly onSend: (text: string) => void, private readonly label = 'the car') {
    this.root.className = 'talk';
    this.root.inert = true;
    this.root.setAttribute('aria-label', `Talk to ${label}`);
    this.root.innerHTML = `
      <p role="status"></p>
      <div class="heard"></div>
      <small class="note"></small>
      <div class="examples choices" role="group" aria-label="What you meant"></div>
      <div class="examples" role="group" aria-label="Examples to tap"></div>
      <div class="message">
        <input type="text" aria-label="Message to ${this.label}" placeholder="Find a nice view" maxlength="160" autocomplete="off" enterkeyhint="send">
        <button type="submit">Send</button>
      </div>`;
    parent.append(this.root);
    this.line = this.root.querySelector('p')!;
    this.heard = this.root.querySelector('.heard')!;
    this.examples = this.root.querySelector('.examples:not(.choices)')!;
    this.choices = this.root.querySelector('.choices')!;
    this.loading = this.root.querySelector('.note')!;
    this.input = this.root.querySelector('input')!;
    const button = this.root.querySelector<HTMLButtonElement>('.message button')!;
    this.root.addEventListener('submit', (e) => {
      e.preventDefault();
      this.send();
    });
    // The submit event covers Enter. A tap may come while a thumb is on the joystick.
    button.type = 'button';
    onTap(button, () => this.send());
    this.input.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') this.input.blur();
      if (e.key === 'Tab' && this.onTab) {
        e.preventDefault();
        this.onTab();
      }
    });
  }

  setVisible(visible: boolean): void {
    if (visible === this.visible) return;
    this.visible = visible;
    this.root.inert = !visible;
    this.root.classList.toggle('shown', visible);
    if (!visible) this.input.blur();
  }

  /** The car's reply. `heard` is the player's message and `understood` what the model made of it. */
  say(text: string, heard = '', understood: string[] = []): void {
    this.closeQuestion();
    this.line.textContent = text;
    this.heard.replaceChildren();
    if (!heard) return;
    const quote = document.createElement('q');
    quote.textContent = heard;
    this.heard.append(quote);
    for (const part of understood.length ? understood : ['no command found']) {
      const tag = document.createElement('b');
      tag.textContent = part;
      this.heard.append(tag);
    }
  }

  /** Not sure what `heard` means: offer the possible commands, and `pick` one. An empty command means none of them. */
  ask(heard: string, commands: Command[], pick: (command: Command) => void): void {
    const real = commands.filter((command) => !isEmpty(command));
    this.say(real.length > 1 ? 'Which one did you mean?' : 'Did you mean this?', heard, ['not sure']);
    const answers = [...real, NOTHING].map((command) => () => {
      this.closeQuestion();
      pick(command);
    });
    this.question = { yes: answers[0], no: answers[answers.length - 1] };
    this.choices.replaceChildren(...answers.map((answer, i) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = i < real.length ? phrase(real[i]) : 'Something else';
      button.addEventListener('mousedown', (e) => e.preventDefault());
      onTap(button, () => {
        // No prize for "Something else".
        if (i < real.length) jackpot(button);
        answer();
      });
      return button;
    }));
    this.root.classList.add('asking');
  }

  private closeQuestion(): void {
    this.question = null;
    this.choices.replaceChildren();
    this.root.classList.remove('asking');
  }

  /** Offer messages to tap, `count` at a time. A used one is swapped for the next in line. `wrap` shows them all where there is room. */
  offer(messages: readonly string[], count = messages.length, wrap = false): void {
    this.examples.classList.toggle('wrap', wrap);
    this.examples.scrollLeft = 0;
    let next = count;
    this.examples.replaceChildren(...messages.slice(0, count).map((message) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = message;
      // Leaves the text box focused, or a phone's keyboard closed.
      button.addEventListener('mousedown', (e) => e.preventDefault());
      onTap(button, () => {
        jackpot(button);
        this.onSend(button.textContent!);
        if (count < messages.length) button.textContent = messages[next++ % messages.length];
      });
      return button;
    }));
  }

  /** False takes the box out of the row. */
  setUsed(on: boolean): void {
    this.root.hidden = !on;
  }

  /** Of several boxes on a small screen, only the picked one shows. */
  setPicked(on: boolean): void {
    this.root.classList.toggle('picked', on);
  }

  /** False leaves only the car's own words: nothing to type or tap. */
  setListening(on: boolean): void {
    this.root.classList.toggle('quiet', !on);
  }

  /** Where the box ends, in pixels from the top of the screen. */
  get bottom(): number {
    return this.visible ? this.root.getBoundingClientRect().bottom : 0;
  }

  get top(): number {
    return this.root.getBoundingClientRect().top;
  }

  /** Put something above the reply, such as whose box this is. */
  prepend(element: HTMLElement): void {
    this.root.prepend(element);
  }

  /** Put something at the bottom of the box. */
  append(element: HTMLElement): void {
    this.root.append(element);
  }

  setPlaceholder(text: string): void {
    this.input.placeholder = text;
  }

  get focused(): boolean {
    return document.activeElement === this.input;
  }

  /** A quiet line under the reply, such as download progress. */
  note(text: string): void {
    this.loading.textContent = text;
  }

  focus(): void {
    this.input.focus({ preventScroll: true });
  }

  private send(): void {
    const text = this.input.value.trim();
    if (!text) return;
    this.input.value = '';
    // Ready for the next message. A tap on the button takes the focus away.
    this.focus();
    if (this.question && YES.test(text)) this.question.yes();
    else if (this.question && NO.test(text)) this.question.no();
    else this.onSend(text);
  }
}
