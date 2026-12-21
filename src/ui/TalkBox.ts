import { onTap } from './onTap';

/** Message box for "Talk to the car": what it said last, what it understood, and a place to type. */
export class TalkBox {
  private readonly root = document.createElement('form');
  private readonly line: HTMLElement;
  private readonly understood: HTMLElement;
  private readonly loading: HTMLElement;
  private readonly input: HTMLInputElement;
  private visible = false;

  /** Tab in the text box calls this, when set. */
  onTab: (() => void) | null = null;

  constructor(parent: HTMLElement, private readonly onSend: (text: string) => void, private readonly label = 'the car') {
    this.root.className = 'talk';
    this.root.inert = true;
    this.root.setAttribute('aria-label', `Talk to ${label}`);
    this.root.innerHTML = `
      <p role="status"></p>
      <small></small>
      <small class="note"></small>
      <div>
        <input type="text" aria-label="Message to ${this.label}" placeholder="Find a nice view" maxlength="160" autocomplete="off" enterkeyhint="send">
        <button type="submit">Send</button>
      </div>`;
    parent.append(this.root);
    this.line = this.root.querySelector('p')!;
    this.understood = this.root.querySelector('small')!;
    this.loading = this.root.querySelector('.note')!;
    this.input = this.root.querySelector('input')!;
    const button = this.root.querySelector('button')!;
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

  say(text: string, understood = ''): void {
    this.line.textContent = text;
    this.understood.textContent = understood;
  }

  /** Put something above the reply, such as whose box this is. */
  prepend(element: HTMLElement): void {
    this.root.prepend(element);
  }

  setPlaceholder(text: string): void {
    this.input.placeholder = text;
  }

  /** Makes the box stand out while the car needs help. */
  setAlert(on: boolean): void {
    this.root.classList.toggle('alert', on);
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
    this.onSend(text);
  }
}
