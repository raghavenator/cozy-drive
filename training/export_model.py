"""Step 5: pack the trained model into one small file the browser can run.

Run:  training/.venv/Scripts/python training/export_model.py training/models/average-0.pt

Writes public/talk/: model.onnx (weights stored in 8 bits instead of 32), vocab.txt and slots.json,
and the answers for tests/tokenizer.test.ts.
"""
import json
import shutil
import sys
import tempfile
from pathlib import Path

import numpy as np
import onnxruntime as ort
import torch
from onnxruntime.quantization import QuantType, quantize_dynamic
from onnxruntime.quantization.shape_inference import quant_pre_process

from common import HERE, choose, load, load_minilm, load_real, mark
from fine_tune import Understander, predict, tokenise

OUT = HERE.parent / "public" / "talk"


def run_file(path, tokenizer, texts):
    """One sentence at a time, the way the game does it."""
    options = ort.SessionOptions()
    options.intra_op_num_threads = 2
    session = ort.InferenceSession(str(path), options)
    rows = []
    for text in texts:
        batch = tokenise(tokenizer, [text])
        rows.append(session.run(None, {name: batch[name].numpy() for name in ("input_ids", "attention_mask")})[0])
    return torch.tensor(np.concatenate(rows))


def main():
    torch.set_num_threads(2)
    tokenizer, minilm = load_minilm()
    model = Understander(minilm, "average")
    model.load_state_dict(torch.load(sys.argv[1], map_location="cpu"))
    model.eval()

    OUT.mkdir(parents=True, exist_ok=True)
    small = OUT / "model.onnx"
    example = tokenise(tokenizer, ["go to the lighthouse", "stop"])
    shape = {0: "sentences", 1: "words"}
    with tempfile.TemporaryDirectory() as folder:
        full, ready = Path(folder) / "full.onnx", Path(folder) / "ready.onnx"
        torch.onnx.export(
            model, (example["input_ids"], example["attention_mask"]), str(full), dynamo=False, opset_version=17,
            input_names=["input_ids", "attention_mask"], output_names=["scores"],
            dynamic_axes={"input_ids": shape, "attention_mask": shape, "scores": {0: "sentences"}},
        )
        quant_pre_process(str(full), str(ready), skip_symbolic_shape=True)
        quantize_dynamic(str(ready), str(small), weight_type=QuantType.QInt8, per_channel=True)
        print(f"full {full.stat().st_size / 1e6:.1f} MB -> small {small.stat().st_size / 1e6:.1f} MB")

    from build_dataset import SLOTS
    (OUT / "slots.json").write_text(json.dumps(SLOTS), encoding="utf8")
    vocab = next((HERE / ".cache").glob("models--sentence-transformers--all-MiniLM-L6-v2/snapshots/*/vocab.txt"))
    shutil.copyfile(vocab, OUT / "vocab.txt")

    # The game splits sentences with its own code, so give its test some answers to match.
    odd = ["", "   ", "Café to the LIGHTHOUSE!!", "don't stop, it's rainin'", "go→left 🚗 now", "naïve—drive", "$5 <fast> ^_^ `x` ~a|b", "向左转 left", "x" * 120, "go " * 80, "tab\there\nnewline", "unbelievablyfastest zzzqx"]
    cases = [{"text": text, "ids": tokenise(tokenizer, [text])["input_ids"][0].tolist()} for text in odd + load_real()[0]]
    (HERE.parent / "tests" / "tokenizerCases.json").write_text(json.dumps(cases), encoding="utf8")

    # Did shrinking it change any answers?
    texts, answers = load("validation.jsonl")
    real_texts, real_answers, _ = load_real()
    for name, some, want in (("validation", texts, answers), ("real person", real_texts, real_answers)):
        before, after = choose(predict(model, tokenizer, some)), choose(run_file(small, tokenizer, some))
        same = (before == after).all(1).float().mean().item()
        print(f"{name}: full {mark(before, want)[1]['all']:.1%}, small {mark(after, want)[1]['all']:.1%}, same answer {same:.1%}")


if __name__ == "__main__":
    main()
