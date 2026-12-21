"""Turns phrases.txt into train.jsonl and validation.jsonl.

Run:  python training/build_dataset.py

The hand-written sentences are split into two groups first, and only then
multiplied into variations. So nothing in the validation set is a reworded copy
of something the model trained on.
"""
import json
import random
from collections import Counter, defaultdict
from pathlib import Path

HERE = Path(__file__).parent
SLOTS = {  # Must match src/talk/commands.ts
    "drive": ["none", "go", "stop", "turnBack"],
    "destination": ["none", "landmark", "start", "viewpoint"],
    "speed": ["none", "slow", "normal", "fast", "slower", "faster"],
    "direction": ["none", "forward", "reverse"],
    "move": ["none", "left", "right", "drift", "driftLeft", "driftRight"],
    "tactic": ["none", "boost", "overtake", "block"],
    "headlights": ["none", "on", "off"],
    "time": ["none", "morning", "midday", "sunset", "night"],
    "rain": ["none", "on", "off"],
    "camera": ["none", "next"],
}
VALIDATION_SHARE = 0.18
# Extra versions of each sentence.
VARIATIONS = 2
# Sentences with two or three commands, for training.
COMBINATIONS = 1400
SEED = 7

# Ways to dress up an order, any sentence, and an order with small talk in front.
ASK = ["can you {}", "could you {}", "please {}", "{} please", "would you {}", "i want you to {}", "{} for me",
       "could you please {}", "just {}", "{} now", "you should {}", "i'd like you to {}"]
ANY = ["hey car, {}", "ok {}", "okay, {}", "um {}", "{} mate", "hey pip, {}", "hey juniper {}", "biscuit, {}",
       "so {}", "right, {}", "well, {}", "{} buddy", "alright {}", "oh {}"]
CHAT = ["what a lovely day, {}", "this is fun, {}", "sorry, {}", "haha {}", "i changed my mind, {}", "good job, now {}",
        "thanks, now {}", "wow, {}", "hmm, {}", "nice view, now {}", "i'm bored, {}"]
# "Can you" only fits in front of these.
VERBS = set("""accelerate activate add back be beat begin block boost bring brighten burn cancel carry change clear climb come complete continue
crank crawl cruise cut cycle deactivate drift decelerate decrease defend dial disable do double drive drop ease enable end engage fast find finish flick
flip floor follow get give go gun halt have head hit hurry hang hold illuminate increase jump keep kill let lift light look lose lower make
move navigate open overtake park pass pause pick protect pull punch push put quit race raise reduce reset resume retrace return reverse roll send set shine show
shut skid skip slide slow speed spend spin sprint squeeze start stay steer step stop swerve swing switch take toggle try turn use veer visit wait wake""".split())
JOIN = ["{} and {}", "{} and {}", "{}, {}", "{} then {}", "{} and then {}", "{} and also {}", "{}, and {}", "{}. {}"]


def read_phrases():
    label, rows = None, []
    for number, line in enumerate((HERE / "phrases.txt").read_text(encoding="utf8").splitlines(), 1):
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        if line.startswith("["):
            label = line[1:-1]
            continue
        text, answer = line, "" if label == "none" else label
        if label == "mixed":
            text, answer = line.split(" => ")
        command = dict(pair.split("=") for pair in answer.split())
        for slot, value in command.items():
            assert value in SLOTS[slot][1:], f"line {number}: {slot}={value} is not a known command"
        rows.append({"text": text.lstrip("~"), "command": command, "order": not text.startswith("~"), "group": label})
    return rows


def typo(text, rng):
    """One slip of the fingers, inside a word so it stays readable."""
    spots = [i for i in range(1, len(text) - 1) if text[i - 1:i + 2].isalpha()]
    if len(text) < 7 or not spots:
        return text
    i = rng.choice(spots)
    return rng.choice([
        text[:i] + text[i + 1:],                          # missing letter
        text[:i] + text[i] + text[i:],                    # doubled letter
        text[:i] + text[i + 1] + text[i] + text[i + 2:],  # swapped letters
    ])


def can_ask(text):
    words = text.lower().split()
    # "Slow and steady" and "fast as possible" start like orders but are not.
    return words[0] in VERBS and (len(words) == 1 or words[1] not in ("and", "as", "speed", "pace", "please"))


def dress(text, order, rng, chat=True):
    """The same request the way another person might type it."""
    roll = rng.random()
    if order and roll < 0.45 and can_ask(text):
        return rng.choice(ASK).format(text)
    if roll < 0.7:
        return rng.choice(ANY).format(text)
    if chat and roll < 0.8:
        return rng.choice(CHAT).format(text)
    return text


def finish(text, rng):
    """Typos, missing apostrophes, capitals and punctuation."""
    if rng.random() < 0.2:
        text = typo(text, rng)
    if rng.random() < 0.25:
        text = text.replace("'", "")
    roll = rng.random()
    if roll < 0.2:
        text = text[:1].upper() + text[1:]
    elif roll < 0.24:
        text = text.upper()
    if text[-1].isalnum() and rng.random() < 0.2:
        text += rng.choice([".", "!", "!!", "..."])
    return text


def clash(a, b):
    """Pairs that contradict each other or say the same thing twice."""
    if a.keys() & b.keys():
        return True
    both = {**a, **b}
    if "drive" in both and ("destination" in both or "direction" in both):
        return True
    if both.get("drive") == "stop" and ("speed" in both or "move" in both):
        return True
    if "tactic" in both and ("move" in both or "direction" in both or "drive" in both):
        return True
    return "direction" in both and "move" in both


def expand(rows, combinations, rng):
    out = {}

    def add(text, command):
        key = text.lower()
        if key in out and out[key][1] != command:
            raise SystemExit(f"Two answers for one sentence: {text!r}: {out[key][1]} and {command}")
        out[key] = (text, command)

    for row in rows:
        add(row["text"], row["command"])
        is_command = bool(row["command"])
        for _ in range(VARIATIONS):
            text = finish(dress(row["text"], row["order"] and is_command, rng, is_command), rng)
            if text.lower() not in out:
                add(text, row["command"])

    by_group = defaultdict(list)
    for row in rows:
        if row["command"] and row["group"] != "mixed" and row["order"] and len(row["text"].split()) <= 9:
            by_group[row["group"]].append(row)
    groups = list(by_group)
    made = 0
    while made < combinations:
        # Groups are picked evenly, so commands with fewer sentences are not left out.
        parts, command = [], {}
        for group in rng.sample(groups, 3 if rng.random() < 0.15 else 2):
            row = rng.choice(by_group[group])
            if not clash(command, row["command"]):
                parts.append(row["text"])
                command = {**command, **row["command"]}
        if len(parts) < 2:
            continue
        text = parts[0]
        for part in parts[1:]:
            text = rng.choice(JOIN).format(text, part)
        text = finish(dress(text, True, rng) if rng.random() < 0.4 else text, rng)
        if text.lower() not in out:
            add(text, command)
            made += 1
    rows = list(out.values())
    rng.shuffle(rows)
    return rows


def split(rows, rng):
    train, validation = [], []
    groups = defaultdict(list)
    for row in rows:
        groups[row["group"]].append(row)
    for group in groups.values():
        rng.shuffle(group)
        cut = round(len(group) * VALIDATION_SHARE)
        validation += group[:cut]
        train += group[cut:]
    return train, validation


def save(name, rows):
    with open(HERE / name, "w", encoding="utf8", newline="\n") as file:
        for text, command in rows:
            full = {slot: command.get(slot, "none") for slot in SLOTS}
            file.write(json.dumps({"text": text, "command": full}, ensure_ascii=False) + "\n")


def main():
    rng = random.Random(SEED)
    rows = read_phrases()
    repeated = [text for text, n in Counter(row["text"].lower() for row in rows).items() if n > 1]
    assert not repeated, f"Written twice: {repeated}"
    train_rows, validation_rows = split(rows, rng)
    train = expand(train_rows, COMBINATIONS, rng)
    validation = expand(validation_rows, round(COMBINATIONS * VALIDATION_SHARE), rng)
    seen = {text.lower() for text, _ in train}
    kept = [row for row in validation if row[0].lower() not in seen]
    save("train.jsonl", train)
    save("validation.jsonl", kept)

    print(f"{len(rows)} hand-written sentences -> {len(train)} for training, {len(kept)} for validation")
    print(f"dropped from validation because training has them too: {len(validation) - len(kept)}")
    print(f"not commands: {sum(not command for _, command in train)} of the training set")
    counts = Counter(f"{slot}={value}" for _, command in train for slot, value in command.items())
    for slot, values in SLOTS.items():
        print(f"  {slot:12}", "  ".join(f"{value} {counts[f'{slot}={value}']}" for value in values[1:]))


if __name__ == "__main__":
    main()
