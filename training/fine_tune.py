"""Step 4: train MiniLM together with its answer layer.

Run:  training/.venv/Scripts/python training/fine_tune.py focus 0

First argument:  "average" reads one summary of the sentence for every slot.
                 "focus" lets each slot learn which words to look at.
Second argument: the random start, so a result can be repeated.
"""
import json
import sys
import time

import torch

from common import HERE, SIZES, choose, describe, load, load_minilm, load_real, loss_of, mark

PASSES = 8
BATCH = 32
# MiniLM already knows English, so it moves in much smaller steps than the new layer.
MINILM_RATE = 6e-5
LAYER_RATE = 2e-3
WARM_UP = 0.1


class Understander(torch.nn.Module):
    """Sentence in, a score for every choice in every slot out."""

    def __init__(self, minilm, pooling):
        super().__init__()
        self.minilm = minilm
        self.focus = torch.nn.Linear(384, len(SIZES)) if pooling == "focus" else None
        self.dropout = torch.nn.Dropout(0.1)
        self.answers = torch.nn.ModuleList(torch.nn.Linear(384, size) for size in SIZES)

    def forward(self, input_ids, attention_mask):
        words = self.minilm(input_ids=input_ids, attention_mask=attention_mask).last_hidden_state
        if self.focus is None:
            real = attention_mask.unsqueeze(-1).to(words.dtype)
            summary = (words * real).sum(1) / real.sum(1)
            summaries = [summary] * len(SIZES)
        else:
            # How much each slot looks at each word. Padding gets none.
            looks = self.focus(words).masked_fill(attention_mask.unsqueeze(-1) == 0, -1e4).softmax(1)
            summaries = torch.einsum("bws,bwd->sbd", looks, words).unbind(0)
        return torch.cat([layer(self.dropout(s)) for layer, s in zip(self.answers, summaries)], dim=1)


def tokenise(tokenizer, texts):
    return tokenizer(texts, padding=True, truncation=True, max_length=64, return_tensors="pt")


def predict(model, tokenizer, texts):
    model.eval()
    with torch.no_grad():
        out = []
        for i in range(0, len(texts), 64):
            batch = tokenise(tokenizer, texts[i:i + 64])
            out.append(model(batch["input_ids"], batch["attention_mask"]))
        return torch.cat(out)


def main():
    pooling, seed = sys.argv[1], int(sys.argv[2])
    assert pooling in ("average", "focus")
    torch.set_num_threads(4)  # leaves room to run two at once
    torch.manual_seed(seed)
    train_text, train_y = load("train.jsonl")
    check_text, check_y = load("validation.jsonl")
    tokenizer, minilm = load_minilm()
    model = Understander(minilm, pooling)

    fresh = [p for name, p in model.named_parameters() if not name.startswith("minilm.")]
    optimiser = torch.optim.AdamW([{"params": minilm.parameters(), "lr": MINILM_RATE}, {"params": fresh, "lr": LAYER_RATE}], weight_decay=0.01)
    steps = PASSES * -(-len(train_text) // BATCH)
    warm = WARM_UP * steps
    schedule = torch.optim.lr_scheduler.LambdaLR(optimiser, lambda s: min((s + 1) / warm, (steps - s) / (steps - warm)))

    print(f"{pooling}, seed {seed}: {sum(p.numel() for p in model.parameters()):,} numbers to train")
    start = time.time()
    for step in range(1, PASSES + 1):
        model.train()
        total = 0.0
        for rows in torch.randperm(len(train_text)).split(BATCH):
            batch = tokenise(tokenizer, [train_text[i] for i in rows])
            loss = loss_of(model(batch["input_ids"], batch["attention_mask"]), train_y[rows])
            optimiser.zero_grad()
            loss.backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            optimiser.step()
            schedule.step()
            total += loss.item() * len(rows)
        scores = predict(model, tokenizer, check_text)
        right, share = mark(choose(scores), check_y)
        print(f"  pass {step}   loss {total / len(train_text):5.2f} / {loss_of(scores, check_y):5.2f}   validation fully right {share['all']:.1%}   {time.time() - start:.0f} s", flush=True)

    # Always the last pass, never the luckiest one.
    print("  " + "  ".join(f"{kind} {value:.1%}" for kind, value in share.items()))
    name = f"{pooling}-{seed}"
    (HERE / "models").mkdir(exist_ok=True)
    torch.save(model.state_dict(), HERE / "models" / f"{name}.pt")
    chosen = choose(scores)
    wrong = [f"{check_text[i]}  | want {describe(check_y[i])} | got {describe(chosen[i])}" for i in (~right).nonzero().flatten().tolist()]

    real_text, real_y, seen = load_real()
    real_chosen = choose(predict(model, tokenizer, real_text))
    real_right, _ = mark(real_chosen, real_y)
    print(f"  real person: {real_right.sum()}/{len(seen)} fully right, {real_right[~seen].sum()}/{(~seen).sum()} on wording not in our examples")
    for i in (~real_right).nonzero().flatten().tolist():
        print(f"    {real_text[i]}  | want {describe(real_y[i])} | got {describe(real_chosen[i])}")
    (HERE / "models" / f"{name}.json").write_text(json.dumps({"score": share, "wrong": wrong}, indent=1, ensure_ascii=False), encoding="utf8")


if __name__ == "__main__":
    main()
