export type NextDrive = 'newRoute' | 'again' | 'explore' | 'title';

/** The gentle "You made it" message, then a choice of what to do next. */
export class ArrivalCard {
  private readonly root: HTMLElement;
  private readonly place: HTMLElement;

  constructor(parent: HTMLElement, onChoose: (choice: NextDrive) => void) {
    this.root = document.createElement('section');
    this.root.className = 'arrival';
    this.root.setAttribute('aria-live', 'polite');
    this.root.inert = true;
    this.root.innerHTML = `
      <h1>You made it</h1>
      <p></p>
      <div>
        <button data-next="newRoute">New route</button>
        <button data-next="again">Same drive again</button>
        <button data-next="explore">Keep exploring</button>
        <button data-next="title">Somewhere else</button>
      </div>`;
    this.place = this.root.querySelector('p')!;
    this.root.addEventListener('click', (e) => {
      const next = (e.target as HTMLElement).dataset.next as NextDrive | undefined;
      if (next) onChoose(next);
    });
    parent.append(this.root);
  }

  show(destination: string): void {
    this.place.textContent = `Welcome to ${destination}. Stay as long as you like.`;
    this.root.inert = false;
    this.root.classList.add('shown');
  }

  hide(): void {
    this.root.inert = true;
    this.root.classList.remove('shown');
    (document.activeElement as HTMLElement | null)?.blur();
  }
}
