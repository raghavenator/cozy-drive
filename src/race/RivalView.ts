import { settings } from '../core/settings';
import { onTap } from '../ui/onTap';
import { type Choice, CHOICES, type Rival, SENSES, type Thought } from './RivalBrain';

const WIDTH = 520;
const HEIGHT = 262;
const FOR = '#6fe0df';
const AGAINST = '#ff7d8c';
const DOING: Record<Choice, string> = { wait: 'Keep going', boost: 'Boost', overtake: 'Overtake', block: 'Block' };
/** While it keeps going: the move it liked next best, and left alone. */
const LEAVING: Record<Choice, string> = { wait: '', boost: 'Saving its boost', overtake: 'Not overtaking', block: 'Not blocking' };
/** Decisions for which a move stays on show, so it can be read. */
const HOLD = 5;

/** Short enough to stand beside the network, one for each input. */
const INPUT_NAMES = [
  'gap', 'gap, close up', 'speed difference', 'own speed', 'distance left', 'finish is near', 'own boosts', 'their boosts',
  'boosting', 'they boost', 'passing', 'they pass', 'they block', 'which side',
];

/** The rival's network, drawn live: what it sees on the left, its favourite move on the right, and the reason below. */
export class RivalView {
  readonly root = document.createElement('div');
  private readonly canvas = document.createElement('canvas');
  private readonly moves: HTMLElement[];
  private readonly decision: HTMLElement;
  private readonly why: HTMLElement;
  private readonly toggle: HTMLButtonElement;
  private weights: number[] = [];
  private paint = '#ffffff';
  /** The newest decision, and the one on show. */
  private latest: Thought | null = null;
  private last: Thought | null = null;
  /** The last move it made, and how many more decisions to keep showing it. */
  private held: { why: string; choice: Choice; left: number } | null = null;

  constructor(onToggle: () => void) {
    this.root.className = 'thinking';
    this.root.innerHTML = `<button type="button" class="toggle"></button><p class="decision"></p><p class="why"></p><div class="moves">${CHOICES.map((c) => `<span>${DOING[c]}</span>`).join('')}</div>`;
    this.toggle = this.root.querySelector('button')!;
    this.moves = [...this.root.querySelectorAll<HTMLElement>('.moves span')];
    this.decision = this.root.querySelector('.decision')!;
    this.why = this.root.querySelector('.why')!;
    this.canvas.setAttribute('role', 'img');
    this.canvas.setAttribute('aria-label', "The rival's network");
    this.root.append(this.canvas);
    // Leaves the player's text box focused.
    this.toggle.addEventListener('mousedown', (e) => e.preventDefault());
    onTap(this.toggle, onToggle);
    this.showOpen();
  }

  start(rival: Rival | null, paint: string): void {
    this.weights = rival?.weights ?? [];
    this.paint = paint;
    this.held = this.latest = this.last = null;
  }

  /** `early` is a look before the start, when nothing has been done yet. */
  show(thought: Thought, early = false): void {
    // Asked far more often than the rival decides.
    if (thought === this.latest) return;
    this.latest = thought;
    const { choice, instead, reason, scores, can } = thought;
    if (choice !== 'wait' && !early) this.held = { choice, left: HOLD, why: reason ? `Why: ${reason}` : '' };
    // Keep the whole picture still after a move, so there is time to see why it was made.
    else if (this.held && --this.held.left > 0) return;
    else this.held = null;
    this.last = thought;
    this.decision.textContent = early ? `First idea: ${DOING[choice].toLowerCase()}` : this.held ? `${DOING[this.held.choice]}!` : DOING.wait;
    this.decision.classList.toggle('move', !early && this.held !== null);
    this.why.textContent = early ? 'Ready to race' : this.held?.why ?? (instead ? `${LEAVING[instead]}. Why: ${reason ?? 'nothing stands out'}` : 'No move to choose from right now');
    const shares = this.shares(scores, can);
    this.moves.forEach((move, i) => {
      const on = CHOICES[i] === (this.held?.choice ?? choice);
      move.classList.toggle('on', on);
      move.classList.toggle('off', !can[CHOICES[i]] && !on);
      move.style.setProperty('--share', `${Math.round(shares[i] * 100)}%`);
    });
    this.draw();
  }

  showOpen(): void {
    this.root.classList.toggle('closed', !settings.thoughts);
    this.toggle.textContent = settings.thoughts ? 'Hide' : 'Show its thinking';
    this.toggle.setAttribute('aria-expanded', String(settings.thoughts));
    this.draw();
  }

  /** Scores as shares of 1 over the moves it may make. */
  private shares(scores: number[], can: Record<Choice, boolean>): number[] {
    const sizes = scores.map((score, i) => (can[CHOICES[i]] ? Math.exp(score) : 0));
    const total = sizes.reduce((a, b) => a + b);
    return sizes.map((size) => size / total);
  }

  private draw(): void {
    const { last, weights, canvas } = this;
    if (!last || !weights.length || !settings.thoughts) return;
    const scale = Math.min(window.devicePixelRatio, 2);
    if (canvas.width !== WIDTH * scale) [canvas.width, canvas.height] = [WIDTH * scale, HEIGHT * scale];
    const g = canvas.getContext('2d')!;
    g.setTransform(scale, 0, 0, scale, 0, 0);
    g.clearRect(0, 0, WIDTH, HEIGHT);
    const { seen, hidden, scores, can } = last;
    const row = (i: number, of: number) => 8 + ((i + 0.5) * (HEIGHT - 16)) / of;
    const [left, middle, right] = [138, 240, 336];

    // A line is a signal: colour for or against, width and brightness for how strong it is right now.
    const line = (x1: number, y1: number, x2: number, y2: number, signal: number) => {
      const strength = Math.min(Math.abs(signal), 1.5) / 1.5;
      // Weak signals would only blur the strong ones.
      if (strength < 0.15) return;
      g.globalAlpha = 0.1 + strength * 0.9;
      g.strokeStyle = signal > 0 ? FOR : AGAINST;
      g.lineWidth = 0.5 + strength * 3.5;
      g.beginPath();
      g.moveTo(x1, y1);
      g.lineTo(x2, y2);
      g.stroke();
    };
    // Each node's weights follow its own starting value.
    hidden.forEach((_, h) => seen.forEach((value, i) => {
      line(left, row(i, seen.length), middle, row(h, hidden.length), value * weights[h * (seen.length + 1) + 1 + i]);
    }));
    const second = hidden.length * (seen.length + 1);
    scores.forEach((_, c) => hidden.forEach((value, h) => {
      line(middle, row(h, hidden.length), right, row(c, scores.length), value * weights[second + c * (hidden.length + 1) + 1 + h]);
    }));

    const dot = (x: number, y: number, size: number, value: number) => {
      g.globalAlpha = 1;
      g.fillStyle = '#4a4150';
      g.beginPath();
      g.arc(x, y, size, 0, Math.PI * 2);
      g.fill();
      g.globalAlpha = Math.min(Math.abs(value), 1);
      g.fillStyle = value > 0 ? FOR : AGAINST;
      g.fill();
    };
    const reason = SENSES.find((sense) => sense.name === last.reason)?.inputs ?? [];
    g.textBaseline = 'middle';
    seen.forEach((value, i) => {
      const y = row(i, seen.length);
      dot(left, y, 5, value);
      const main = reason.includes(i);
      g.globalAlpha = main ? 1 : 0.85;
      g.fillStyle = main ? '#ffd98a' : '#fff6e6';
      g.font = `${main ? 900 : 600} ${main ? 15 : 13}px "Nunito Variable", sans-serif`;
      g.textAlign = 'right';
      g.fillText(INPUT_NAMES[i], left - 11, y);
    });
    hidden.forEach((value, h) => dot(middle, row(h, hidden.length), 6, value));

    const picked = this.held?.choice ?? last.choice;
    this.shares(scores, can).forEach((share, c) => {
      const y = row(c, scores.length);
      const choice = CHOICES[c];
      const on = choice === picked;
      g.globalAlpha = can[choice] || on ? 1 : 0.35;
      if (on) {
        g.fillStyle = 'rgba(255, 217, 138, 0.22)';
        g.beginPath();
        g.roundRect(right - 18, y - 27, WIDTH - right + 16, 54, 14);
        g.fill();
      }
      g.fillStyle = on ? this.paint : '#4a4150';
      g.beginPath();
      g.arc(right, y, 11, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = '#fff6e6';
      g.lineWidth = on ? 3 : 1.5;
      g.stroke();
      g.fillStyle = on ? '#ffd98a' : '#fff6e6';
      g.textAlign = 'left';
      g.font = `${on ? 900 : 700} ${on ? 21 : 18}px "Nunito Variable", sans-serif`;
      g.fillText(DOING[choice], right + 20, y - 9);
      g.fillStyle = 'rgba(255, 246, 230, 0.18)';
      g.fillRect(right + 20, y + 7, 148, 11);
      g.fillStyle = FOR;
      g.fillRect(right + 20, y + 7, 148 * share, 11);
    });
    g.globalAlpha = 1;
  }
}
