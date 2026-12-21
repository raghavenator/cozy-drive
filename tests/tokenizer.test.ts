import { expect, it } from 'vitest';
import vocab from '../public/talk/vocab.txt?raw';
import { Tokenizer } from '../src/talk/tokenizer';
import cases from './tokenizerCases.json';

// The expected numbers come from the training code's own tokeniser (training/export_model.py).
it('splits sentences exactly like the training code', () => {
  const tokenizer = new Tokenizer(vocab);
  for (const { text, ids } of cases) expect(tokenizer.encode(text), text).toEqual(ids);
});
