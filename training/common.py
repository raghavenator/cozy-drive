"""Shared by the training scripts: loading sentences, running MiniLM, and marking answers."""
import json
from pathlib import Path

import torch
from transformers import AutoModel, AutoTokenizer

from build_dataset import SLOTS

HERE = Path(__file__).parent
MODEL = "sentence-transformers/all-MiniLM-L6-v2"
# Every choice for every slot, laid end to end. The answer layer scores them all at once.
SIZES = [len(values) for values in SLOTS.values()]


def load(name):
    """Sentences, and for each one the number of the right choice in every slot."""
    rows = [json.loads(line) for line in (HERE / name).read_text(encoding="utf8").splitlines()]
    answers = [[values.index(row["command"][slot]) for slot, values in SLOTS.items()] for row in rows]
    return [row["text"] for row in rows], torch.tensor(answers)


def load_minilm():
    cache = HERE / ".cache"
    return AutoTokenizer.from_pretrained(MODEL, cache_dir=cache), AutoModel.from_pretrained(MODEL, cache_dir=cache)


def embed(tokenizer, model, texts):
    """One list of 384 numbers per sentence: the average over its words."""
    batch = tokenizer(texts, padding=True, truncation=True, max_length=64, return_tensors="pt")
    words = model(**batch).last_hidden_state
    real = batch["attention_mask"].unsqueeze(-1)  # 0 for padding, which must not count
    return (words * real).sum(1) / real.sum(1)


def embed_all(tokenizer, model, texts, size=64):
    model.eval()
    with torch.no_grad():
        return torch.cat([embed(tokenizer, model, texts[i:i + size]) for i in range(0, len(texts), size)])


def loss_of(scores, answers):
    """How wrong the scores are, added up over the slots."""
    parts = scores.split(SIZES, dim=1)
    return sum(torch.nn.functional.cross_entropy(part, answers[:, i]) for i, part in enumerate(parts))


def choose(scores):
    """The highest scoring choice in every slot."""
    return torch.stack([part.argmax(1) for part in scores.split(SIZES, dim=1)], dim=1)


def forgive(answers):
    """"Go" says nothing extra once a place or a speed is given, so both answers count."""
    drive, destination, speed = (list(SLOTS).index(slot) for slot in ("drive", "destination", "speed"))
    out = answers.clone()
    extra = (out[:, drive] == SLOTS["drive"].index("go")) & ((out[:, destination] > 0) | (out[:, speed] > 0))
    out[extra, drive] = 0
    return out


def mark(chosen, answers):
    """Which sentences are completely right, and the share right for each kind of sentence."""
    right = (forgive(chosen) == forgive(answers)).all(1)
    filled = (answers > 0).sum(1)
    kinds = {"all": filled >= 0, "one": filled == 1, "several": filled > 1, "none": filled == 0}
    return right, {kind: right[rows].float().mean().item() for kind, rows in kinds.items()}


def describe(answer):
    named = [f"{slot}={SLOTS[slot][i]}" for slot, i in zip(SLOTS, answer.tolist()) if i]
    return " ".join(named) or "nothing"
