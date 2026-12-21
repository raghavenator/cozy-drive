# Teaching the car to understand people

The model reads a sentence and fills in the command form from `src/talk/commands.ts`.

| File | What it is |
|---|---|
| `phrases.txt` | Sentences written by hand (drafted with Claude Code), grouped by the right answer. The answer rules are at the top. |
| `build_dataset.py` | Splits them, then adds politeness, typos and combined commands. |
| `train_answer_layer.py`, `common.py` | Train the answer layer on top of an unchanged MiniLM. |
| `fine_tune.py` | Trains MiniLM and the answer layer together. |
| `export_model.py` | Shrinks the trained model and writes `public/talk/` for the game. |
| `check_doubt.py` | Measures when the car should ask instead of guess. The limit it led to is `SURE` in `src/talk/doubt.ts`. |
| `real_sentences.txt` | What a real person typed. Never trained on. |
| `train.jsonl`, `validation.jsonl` | The result. Not committed, because the script rebuilds them exactly. |

```
python -m venv training/.venv
training/.venv/Scripts/python -m pip install -r training/requirements.txt
training/.venv/Scripts/python training/build_dataset.py
training/.venv/Scripts/python training/train_answer_layer.py
training/.venv/Scripts/python training/fine_tune.py average 0
training/.venv/Scripts/python training/export_model.py training/models/average-0.pt
```

MiniLM (about 90 MB) downloads into `training/.cache` on the first run.

## The three sets

- **Training**: what the model learns from.
- **Validation**: checked while building, to compare versions. Its hand-written sentences are kept out of training, but the same author wrote both, so scores here will look better than real life.
- **Test**: written by real people who have not seen `phrases.txt`, and used only for the final comparison. Still to be collected.

A sentence only counts as right if every slot is right. "Go" is optional when a place, speed, direction, move or racing move is given.

## Results, first command list

| Version | Validation, all | One command | Several commands | Not a command |
|---|---|---|---|---|
| Word matching | 44% (292/657) | 46% | 27% | 80% |
| MiniLM + one layer | 62.5% | 72% | 41% | 69% |
| MiniLM + two layers | 64.9% | 75% | 43% | 72% |
| Fine-tuned, one average per sentence | **83.8%** | 87% | 77% | 83% |
| Fine-tuned, each slot picks its words | 82.1% | 84% | 79% | 81% |

MiniLM rows are the average of five runs from different random starts (62.1 to 62.9% and 62.9 to 67.0%). The number of
passes was chosen by looking at validation, so these are slightly flattering.

Fine-tuned rows are the average of three runs (82.2 to 84.8% and 81.7 to 82.3%). The simpler version was at least as
good, so that is the one used.

What step 3 showed:

- MiniLM's numbers help a lot even though MiniLM has never seen this game.
- The two-layer version reaches 99% on training sentences but about 65% on new ones, so it is overfitting.
- It is worse than word matching at declining things that are not commands.
- Typical mistakes: mixing up on and off, slow and slower, and losing one of several commands. One average for the
  whole sentence blurs those details.

## Results, with reverse, turns and drifts

A real person's 30 sentences showed that people ask for reversing, turning and drifting, so those were added and
everything was retrained. Validation is now 842 sentences and harder than before.

| Version | Validation, all | Real person |
|---|---|---|
| Word matching | 38% (323/842) | 19/30 |
| Fine-tuned, run 0 | 79.6% | 25/30 |
| Fine-tuned, run 1 | 81.0% | 26/30 |
| Fine-tuned, run 2 | 77.8% | 24/30 |
| Average of the three | 79.5% | 25/30 |
| Run 1 shrunk to 8 bits, as used in the game | 80.2% | 25/30 |

- This misses the 90% target.
- The game uses run 1, the best of the three on validation, so its own score is slightly flattering.
- The 30 sentences shaped the command list, so they are not a clean final exam. Five of them also appear in the examples.
- Shrinking takes the model from 90 MB to 23 MB and changes the answer on about 4% of sentences.
- In the browser it reads a sentence in 10 to 21 ms on a desktop PC. Phones have not been measured.
- Typical mistakes: sayings it never met ("pedal to the metal"), "don't" in front of a command, typos, and gears.

## Results, with race commands

AI race mode needed boost, overtake and block. Examples about gears and new places went in at the same time. Validation
is now 954 sentences, 110 of them with a racing move, so scores do not compare exactly with the table above.

| Version | Validation, all | Real person |
|---|---|---|
| Word matching | 40% (384/954) | 19/30 |
| Fine-tuned, run 0 | 80.8% | 27/30 |
| Fine-tuned, run 1 | 80.0% | 27/30 |
| Fine-tuned, run 2 | 80.1% | 25/30 |
| Average of the three | 80.3% | 26/30 |
| Run 0 shrunk to 8 bits, as used in the game | 79.9% | 28/30 |

- This still misses the 90% target.
- The game uses run 0, the best of the three on validation, so its own score is slightly flattering.
- Run 0 on sentences with a racing move: 83.6% fully right. On the 844 without one: 80.5%, with 2 racing moves imagined.
- The gear and place examples were added because of mistakes on the 30 real sentences, so that score is now flattering.
