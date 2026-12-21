const START = 101;
const END = 102;
const UNKNOWN = 100;
/** The longest message the model was trained to read, in word pieces. */
const MAX_PIECES = 64;

/**
 * Turns a sentence into the numbers MiniLM reads, one per word or piece of a word.
 * It must match the training code exactly: same words, same numbers.
 */
export class Tokenizer {
  private readonly ids: Map<string, number>;

  /** `vocab` is MiniLM's word list, one per line. The line number is the word's number. */
  constructor(vocab: string) {
    this.ids = new Map(vocab.trimEnd().split(/\r?\n/).map((word, i) => [word, i]));
  }

  encode(text: string): number[] {
    const plain = text
      .replace(/[\t\n\r]/g, ' ')
      .replace(/[\p{C}\uFFFD]/gu, '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/\p{Mn}/gu, '');
    // Punctuation, symbols and Chinese characters each stand alone.
    const words = plain.replace(/[\p{P}$+<=>^`|~\p{Script=Han}]/gu, ' $& ').split(/\s+/).filter(Boolean);
    const pieces = words.flatMap((word) => this.split(word));
    return [START, ...pieces.slice(0, MAX_PIECES - 2), END];
  }

  /** Longest known piece first, then the longest that continues it, and so on. */
  private split(word: string): number[] {
    const letters = [...word];
    if (letters.length > 100) return [UNKNOWN];
    const out: number[] = [];
    let from = 0;
    while (from < letters.length) {
      let to = letters.length;
      let id: number | undefined;
      for (; to > from; to--) {
        id = this.ids.get((from ? '##' : '') + letters.slice(from, to).join(''));
        if (id !== undefined) break;
      }
      if (id === undefined) return [UNKNOWN];
      out.push(id);
      from = to;
    }
    return out;
  }
}
