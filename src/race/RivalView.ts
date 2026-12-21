import { saveSettings, settings } from '../core/settings';
import { onTap } from '../ui/onTap';
import { type Choice, CHOICES, type Rival, SENSES, type Thought } from './RivalBrain';

const WIDTH = 420;
const HEIGHT = 206;
const FOR = '#6fe0df';
const AGAINST = '#ff7d8c';
const DOING: Record<Choice, string> = { wait: 'Waiting', boost: 'Boost', overtake: 'Overtake', block: 'Block' };
/** Decisions for which a move stays on show, so it can be read. */
const HOLD = 5;

/** Short enough to stand beside the network, one for each input. */
const INPUT_NAMES = [
  'gap', 'gap, close up', 'speed difference', 'own speed', 'distance left', 'finish is near', 'own boosts', 'your boosts',
  'boosting', 'you boosting', 'passing', 'you passing', 'you blocking', 'which side',
];

/** The rival's network, drawn live: what it sees on the left, its favourite move on the right, and the reason below. */
export class RivalView {
  readonly root = document.createElement('div');
  private readonly canvas = document.createElement('canvas');
  private readonly moves: HTMLElement[];
  private readonly why: HTMLElement;
  private readonly toggle: HTMLButtonElement;
  private weights: number[] = [];
  private paint = '#ffffff';
  private last: Thought | null = null;
  /** The last move it made, and how many more decisions to keep showing it. */
  private held: { text: string; choice: Choice; left: number } | null = null;

  constructor() {
    this.root.className = 'thinking';
    this.root.innerHTML = `<button type="button" class="toggle"></button><div class="moves">${CHOICES.map((c) => `<span>${DOING[c]}</span>`).join('')}</div><p class="why"></p>`;
    this.toggle = this.root.querySelector('button')!;
    this.moves = [...this.root.querySelectorAll<HTMLElement>('.moves span')];
    this.why = this.root.querySelector('.why')!;
    this.canvas.setAttribute('role', 'img');
    this.canvas.setAttribute('aria-label', "The rival's network");
    this.toggle.after(this.canvas);
    // Leaves the player's text box focused.
    this.toggle.addEventListener('mousedown', (e) => e.preventDefault());
    onTap(this.toggle, () => {
      settings.thoughts = !settings.thoughts;
      saveSettings();
      this.showOpen();
    });
    this.showOpen();
  }

  start(rival: Rival | null, paint: string): void {
    this.weights = rival?.weights ?? [];
    this.paint = paint;
    this.held = this.last = null;
  }

  /** `early` is a look before the start, when nothing has been done yet. */
  show(thought: Thought, early = false): void {
    // Asked far more often than the rival decides.
    if (thought === this.last) return;
    this.last = thought;
    const { choice, instead, reason, scores, can } = thought;
    if (choice !== 'wait' && !early) this.held = { choice, left: HOLD, text: `${DOING[choice]}!${reason ? ` Main reason: ${reason}.` : ''}` };
    else if (this.held && --this.held.left < 1) this.held = null;
    this.why.textContent = early ? `First idea: ${DOING[choice].toLowerCase()}.` : this.held?.text ?? (instead ? `No ${instead} yet. Main reason: ${reason ?? 'nothing stands out'}.` : 'No move to choose from right now.');
    const shares = this.shares(scores, can);
    this.moves.forEach((move, i) => {
      move.classList.toggle('off', !can[CHOICES[i]]);
      move.style.setProperty('--share', `${Math.round(shares[i] * 100)}%`);
    });
    this.draw();
  }

  private showOpen(): void {
    this.root.classList.toggle('closed', !settings.thoughts);
    this.toggle.textContent = settings.thoughts ? 'Hide its thinking' : 'See what it thinks';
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
    const [left, middle, right] = [118, 216, 306];

    // A line is a signal: colour for or against, width and brightness for how strong it is right now.
    const line = (x1: number, y1: number, x2: number, y2: number, signal: number) => {
      const strength = Math.min(Math.abs(signal), 1.5) / 1.5;
      if (strength < 0.06) return;
      g.globalAlpha = 0.08 + strength * 0.75;
      g.strokeStyle = signal > 0 ? FOR : AGAINST;
      g.lineWidth = 0.5 + strength * 2;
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
      dot(left, y, 4, value);
      const main = reason.includes(i);
      g.globalAlpha = main ? 1 : 0.72;
      g.fillStyle = main ? '#ffd98a' : '#fff6e6';
      g.font = `${main ? 800 : 600} 11px "Nunito Variable", sans-serif`;
      g.textAlign = 'right';
      g.fillText(INPUT_NAMES[i], left - 9, y);
    });
    hidden.forEach((value, h) => dot(middle, row(h, hidden.length), 5, value));

    const picked = this.held?.choice ?? last.choice;
    this.shares(scores, can).forEach((share, c) => {
      const y = row(c, scores.length);
      const choice = CHOICES[c];
      const on = choice === picked;
      g.globalAlpha = can[choice] || on ? 1 : 0.35;
      g.fillStyle = on ? this.paint : '#4a4150';
      g.beginPath();
      g.arc(right, y, 8, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = '#fff6e6';
      g.lineWidth = on ? 2.5 : 1;
      g.stroke();
      g.fillStyle = '#fff6e6';
      g.textAlign = 'left';
      g.font = `${on ? 800 : 600} 13px "Nunito Variable", sans-serif`;
      g.fillText(DOING[choice], right + 15, y - 6);
      g.fillStyle = 'rgba(255, 246, 230, 0.18)';
      g.fillRect(right + 15, y + 5, 88, 5);
      g.fillStyle = FOR;
      g.fillRect(right + 15, y + 5, 88 * share, 5);
    });
    g.globalAlpha = 1;
  }
}
