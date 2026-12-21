"""Step 3: train only the answer layer. MiniLM itself is not changed.

Run:  training/.venv/Scripts/python training/train_answer_layer.py
"""
import time

import torch

from common import HERE, SIZES, choose, describe, embed_all, load, load_minilm, loss_of, mark

# More than this and it memorises: training loss keeps falling while validation loss climbs.
PASSES = 20
BATCH = 64
LEARNING_RATE = 0.003
SEEDS = 5


def one_layer():
    return torch.nn.Linear(384, sum(SIZES))


def two_layers():
    return torch.nn.Sequential(torch.nn.Linear(384, 128), torch.nn.ReLU(), torch.nn.Dropout(0.2), torch.nn.Linear(128, sum(SIZES)))


def train(build, seed, train_x, train_y, check_x, check_y, show=False):
    torch.manual_seed(seed)
    layer = build()
    optimiser = torch.optim.AdamW(layer.parameters(), lr=LEARNING_RATE, weight_decay=0.01)
    for step in range(1, PASSES + 1):
        layer.train()
        for rows in torch.randperm(len(train_x)).split(BATCH):
            loss = loss_of(layer(train_x[rows]), train_y[rows])  # how wrong was it?
            optimiser.zero_grad()
            loss.backward()   # which way should each number move?
            optimiser.step()  # move them all a little
        if show and step in (1, 2, 5, 10, PASSES):
            layer.eval()
            with torch.no_grad():
                a, b = layer(train_x), layer(check_x)
            print(f"  pass {step:3}   loss {loss_of(a, train_y):5.2f} / {loss_of(b, check_y):5.2f}"
                  f"   fully right {mark(choose(a), train_y)[1]['all']:4.0%} / {mark(choose(b), check_y)[1]['all']:4.0%}")
    layer.eval()
    return layer


def main():
    torch.use_deterministic_algorithms(True)
    train_text, train_y = load("train.jsonl")
    check_text, check_y = load("validation.jsonl")
    tokenizer, minilm = load_minilm()
    start = time.time()
    train_x, check_x = embed_all(tokenizer, minilm, train_text), embed_all(tokenizer, minilm, check_text)
    print(f"MiniLM read {len(train_text) + len(check_text)} sentences in {time.time() - start:.0f} s")

    best = None
    for name, build in (("one layer", one_layer), ("two layers", two_layers)):
        start = time.time()
        print(f"\n{name}: {sum(p.numel() for p in build().parameters()):,} numbers to train (training / validation)")
        scores = []
        for seed in range(SEEDS):
            layer = train(build, seed, train_x, train_y, check_x, check_y, show=seed == 0)
            with torch.no_grad():
                right, score = mark(choose(layer(check_x)), check_y)
            scores.append(score)
            if seed == 0:
                first = (name, layer, right)
        average = {kind: sum(s[kind] for s in scores) / SEEDS for kind in scores[0]}
        print("  average of", SEEDS, "runs:", "  ".join(f"{kind} {value:.1%}" for kind, value in average.items()))
        print(f"  lowest and highest: {min(s['all'] for s in scores):.1%} to {max(s['all'] for s in scores):.1%}, {time.time() - start:.0f} s")
        if best is None or average["all"] > best[0]:
            best = (average["all"], *first)

    _, name, layer, right = best
    (HERE / "models").mkdir(exist_ok=True)
    torch.save(layer.state_dict(), HERE / "models" / "answer_layer.pt")
    with torch.no_grad():
        chosen = choose(layer(check_x))
    wrong = (~right).nonzero().flatten().tolist()
    print(f"\nsaved {name}. Some of its {len(wrong)} mistakes:")
    for i in wrong[:: max(len(wrong) // 25, 1)]:
        print(f"  {check_text[i]}  | want {describe(check_y[i])} | got {describe(chosen[i])}")


if __name__ == "__main__":
    main()
