import { type Brain, type Command, NOTHING, type Reading } from './commands';
import type { FromWorker, ToWorker } from './modelWorker';

/** The trained model, running in a background worker. Falls back to `backup` while loading or if it breaks. */
export class ModelBrain {
  state: 'waiting' | 'loading' | 'ready' | 'failed' = 'waiting';
  /** Percent downloaded. */
  private progress = 0;
  private readonly watchers: (() => void)[] = [];
  private worker: Worker | null = null;
  private nextId = 0;
  private readonly waiting = new Map<number, { text: string; answer(reading: Reading | Promise<Reading>): void }>();

  constructor(private readonly backup: Brain) {}

  /** Runs `onChange` whenever the state or the download progress changes. */
  watch(onChange: () => void): void {
    this.watchers.push(onChange);
  }

  /** What to tell the player about the state of the model. */
  get note(): string {
    if (this.state === 'loading') return `Learning English, ${this.progress}%. You can already use simple words.`;
    return this.state === 'failed' ? 'The language model could not load, so simple words work best.' : '';
  }

  private onChange(progress: number): void {
    this.progress = progress;
    for (const watcher of this.watchers) watcher();
  }

  get name(): string {
    return this.state === 'ready' ? 'trained model' : this.backup.name;
  }

  /** Starts the download, once. About 23 MB for the model and 4 MB for the code that runs it. */
  load(): void {
    if (this.state !== 'waiting') return;
    this.state = 'loading';
    try {
      this.worker = new Worker(new URL('./modelWorker.ts', import.meta.url), { type: 'module' });
      this.worker.onmessage = ({ data }: MessageEvent<FromWorker>) => this.receive(data);
      this.worker.onerror = (e) => this.fail(e.message);
      this.send({ load: new URL('talk/', document.baseURI).href });
      this.onChange(0);
    } catch (error) {
      this.fail(String(error));
    }
  }

  /** Never empty. A command with nothing in it means the sentence was not understood. */
  read(text: string): Promise<Reading> {
    if (this.state !== 'ready') return this.simple(text);
    return new Promise((answer) => {
      const id = this.nextId++;
      this.waiting.set(id, { text, answer });
      this.send({ id, text });
    });
  }

  /** Word matching is never in doubt. */
  private async simple(text: string): Promise<Reading> {
    return [(await this.backup.read(text)) ?? NOTHING];
  }

  private send(message: ToWorker): void {
    this.worker!.postMessage(message);
  }

  private receive(message: FromWorker): void {
    if ('progress' in message) this.onChange(message.progress);
    else if ('ready' in message) {
      this.state = 'ready';
      this.onChange(100);
    } else if ('failed' in message) this.fail(message.failed);
    else {
      this.waiting.get(message.id)?.answer(message.commands.map((command) => ({ ...NOTHING, ...command }) as Command));
      this.waiting.delete(message.id);
    }
  }

  private fail(reason: string): void {
    console.warn('The language model is not available, using word matching instead.', reason);
    this.state = 'failed';
    this.worker?.terminate();
    this.worker = null;
    for (const { text, answer } of this.waiting.values()) answer(this.simple(text));
    this.waiting.clear();
    this.onChange(0);
  }
}
