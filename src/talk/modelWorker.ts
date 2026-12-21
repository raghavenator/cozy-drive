import * as ort from 'onnxruntime-web/wasm';
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import { Tokenizer } from './tokenizer';

/** Runs the trained model away from the main thread, so reading a sentence never drops a frame. */
export type ToWorker = { load: string } | { id: number; text: string };
export type FromWorker =
  | { progress: number }
  | { ready: true }
  | { failed: string }
  | { id: number; command: Record<string, string> | null };

const post = (message: FromWorker) => self.postMessage(message);
let tokenizer: Tokenizer;
let session: ort.InferenceSession;
let slots: [string, string[]][];

/** Only used to show progress. Compressed downloads do not report their real size. */
const MODEL_BYTES = 23e6;

async function get(url: string): Promise<Response> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  return response;
}

async function download(url: string): Promise<Uint8Array> {
  const reader = (await get(url)).body!.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  let shown = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.length;
    const progress = Math.min(Math.floor((size / MODEL_BYTES) * 100), 99);
    if (progress > shown) post({ progress: (shown = progress) });
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    all.set(chunk, at);
    at += chunk.length;
  }
  return all;
}

async function load(folder: string): Promise<void> {
  // More threads need special server headers, which GitHub Pages does not send.
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmPaths = { wasm: wasmUrl };
  const [model, vocab, choices] = await Promise.all([
    download(`${folder}model.onnx`),
    get(`${folder}vocab.txt`).then((r) => r.text()),
    get(`${folder}slots.json`).then((r) => r.json()),
  ]);
  tokenizer = new Tokenizer(vocab);
  slots = Object.entries(choices);
  session = await ort.InferenceSession.create(model, { executionProviders: ['wasm'] });
  await read('warm up');
}

async function read(text: string): Promise<Record<string, string> | null> {
  const ids = tokenizer.encode(text);
  const tensor = (values: number[]) => new ort.Tensor('int64', BigInt64Array.from(values, BigInt), [1, values.length]);
  const { scores } = await session.run({ input_ids: tensor(ids), attention_mask: tensor(ids.map(() => 1)) });
  const all = scores.data as Float32Array;
  // The scores for every choice of every slot lie end to end. Take the best in each slot.
  const command: Record<string, string> = {};
  let from = 0;
  for (const [slot, choices] of slots) {
    const own = all.subarray(from, (from += choices.length));
    command[slot] = choices[own.indexOf(Math.max(...own))];
  }
  return Object.values(command).some((choice) => choice !== 'none') ? command : null;
}

self.onmessage = async ({ data }: MessageEvent<ToWorker>) => {
  try {
    if ('load' in data) {
      await load(data.load);
      post({ ready: true });
    } else {
      post({ id: data.id, command: await read(data.text) });
    }
  } catch (error) {
    post({ failed: String(error) });
  }
};
