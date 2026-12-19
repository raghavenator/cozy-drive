/** Raw keyboard state plus one-shot key presses. No game logic here. */
export class Input {
  private readonly held = new Set<string>();
  private readonly handlers = new Map<string, () => void>();
  private static readonly captured = new Set([
    'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Backquote',
  ]);

  constructor(target: Window = window) {
    target.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || Input.isTyping(e.target)) return;
      // Space must still press a focused button or switch.
      const control = e.target instanceof HTMLButtonElement || e.target instanceof HTMLInputElement;
      if (Input.captured.has(e.code) && !control) e.preventDefault();
      this.held.add(e.code);
      if (!e.repeat) this.handlers.get(e.code)?.();
    });
    target.addEventListener('keyup', (e) => this.held.delete(e.code));
    // Without this, alt-tabbing mid-drive leaves a key stuck down.
    target.addEventListener('blur', () => this.held.clear());
  }

  isDown(code: string): boolean {
    return this.held.has(code);
  }

  /** -1, 0 or 1 from a pair of keys. */
  axis(negative: string, positive: string): number {
    return Number(this.isDown(positive)) - Number(this.isDown(negative));
  }

  onPress(code: string, handler: () => void): void {
    this.handlers.set(code, handler);
  }

  private static isTyping(target: EventTarget | null): boolean {
    return target instanceof HTMLInputElement && target.type !== 'checkbox';
  }
}
