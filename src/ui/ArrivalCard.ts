export type NextDrive = 'newRoute' | 'again' | 'explore' | 'title';

/** The gentle "You made it" message, then a choice of what to do next. */
export class ArrivalCard {
  private readonly root: HTMLElement;
  private readonly title: HTMLElement;
  private readonly place: HTMLElement;
  private readonly again: HTMLElement;
  private readonly explore: HTMLElement;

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
    this.title = this.root.querySelector('h1')!;
    this.again = this.root.querySelector('[data-next=again]')!;
    this.explore = this.root.querySelector('[data-next=explore]')!;
    this.place = this.root.querySelector('p')!;
    this.root.addEventListener('click', (e) => {
      const next = (e.target as HTMLElement).dataset.next as NextDrive | undefined;
      if (next) onChoose(next);
    });
    parent.append(this.root);
  }

  show(destination: string): void {
    this.open('You made it', `Welcome to ${destination}. Stay as long as you like.`, false);
  }

  showRace(winner: string, details: string): void {
    this.open(`${winner} wins!`, details, true);
  }

  private open(title: string, text: string, race: boolean): void {
    this.title.textContent = title;
    this.place.textContent = text;
    this.again.textContent = race ? 'Rematch' : 'Same drive again';
    this.explore.hidden = race;
    this.root.inert = false;
    this.root.classList.add('shown');
  }

  hide(): void {
    this.root.inert = true;
    this.root.classList.remove('shown');
    (document.activeElement as HTMLElement | null)?.blur();
  }
}
