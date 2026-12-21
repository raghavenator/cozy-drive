"""When should the car ask "Did you mean ...?" instead of guessing?

Run:  training/.venv/Scripts/python training/check_doubt.py

For each slot the model gives every choice a probability. The gap is how far the best one is ahead of the next.
A small gap in any slot means doubt, and the car then offers the likeliest whole commands. This script tries limits for
the gap on half of the validation sentences and reports the other half, so the limit is not marked on its own homework.
"""
import torch

from build_dataset import SLOTS
from common import HERE, SIZES, describe, forgive, load, load_minilm, load_real
from export_model import run_file

NAMES = list(SLOTS)
LIMITS = (0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9)


def candidates(row, limit, most):
    """The best command, then the same command with one doubtful slot changed, most doubtful first."""
    parts = [part.softmax(0) for part in row.split(SIZES)]
    best = torch.stack([part.argmax() for part in parts])
    swaps = []
    for slot, part in enumerate(parts):
        top = part.topk(2)
        swaps.append((float(top.values[0] - top.values[1]), slot, int(top.indices[1])))
    options = [best]
    for gap, slot, choice in sorted(swaps):
        if gap >= limit or len(options) == most:
            break
        other = best.clone()
        other[slot] = choice
        # "Go" on top of another order changes nothing, so it is not worth a question.
        if not any(same(other, option) for option in options):
            options.append(other)
    return options


def same(a, b):
    return bool((forgive(a[None]) == forgive(b[None])).all())


def report(name, scores, answers, limit, most):
    right = asked_right = asked_wrong = rescued = 0
    for row, answer in zip(scores, answers):
        options = candidates(row, limit, most)
        fine, ask = same(options[0], answer), len(options) > 1
        right += fine
        asked_right += fine and ask
        asked_wrong += (not fine) and ask
        rescued += (not fine) and ask and any(same(option, answer) for option in options[1:])
    n, wrong = len(answers), len(answers) - right
    print(f"  {name:12} limit {limit:.1f} options {most}: right alone {right / n:.1%}, asks {(asked_right + asked_wrong) / n:.1%} "
          f"(when right {asked_right}/{right}, when wrong {asked_wrong}/{wrong}), right after asking {(right + rescued) / n:.1%}")


def main():
    tokenizer, _ = load_minilm()
    model = HERE.parent / "public" / "talk" / "model.onnx"
    texts, answers = load("validation.jsonl")
    scores = run_file(model, tokenizer, texts)
    order = torch.randperm(len(texts), generator=torch.Generator().manual_seed(1))
    tune, test = order[: len(order) // 2], order[len(order) // 2:]
    for most in (2, 3):
        for limit in LIMITS:
            report("tuning half", scores[tune], answers[tune], limit, most)
    for most in (2, 3):
        for limit in LIMITS:
            report("other half", scores[test], answers[test], limit, most)
    real, want, _ = load_real()
    found = run_file(model, tokenizer, real)
    for limit in LIMITS:
        report("real person", found, want, limit, 3)
    for text, row, answer in zip(real, found, want):
        options = candidates(row, 0.8, 3)
        if len(options) > 1 or not same(options[0], answer):
            print("   ", text, "| want", describe(answer), "| offers", " / ".join(describe(o) for o in options))


if __name__ == "__main__":
    main()
