# Teaching the car to understand people

The model reads a sentence and fills in the command form from `src/talk/commands.ts`.

| File | What it is |
|---|---|
| `phrases.txt` | Sentences written by hand (drafted with Claude Code), grouped by the right answer. The answer rules are at the top. |
| `build_dataset.py` | Splits them, then adds politeness, typos and combined commands. |
| `train_answer_layer.py`, `common.py` | Train the answer layer on top of an unchanged MiniLM. |
| `train.jsonl`, `validation.jsonl` | The result. Not committed, because the script rebuilds them exactly. |

```
python -m venv training/.venv
training/.venv/Scripts/python -m pip install -r training/requirements.txt
training/.venv/Scripts/python training/build_dataset.py
training/.venv/Scripts/python training/train_answer_layer.py
```

MiniLM (about 90 MB) downloads into `training/.cache` on the first run.

## The three sets

- **Training**: what the model learns from.
- **Validation**: checked while building, to compare versions. Its hand-written sentences are kept out of training, but the same author wrote both, so scores here will look better than real life.
- **Test**: written by real people who have not seen `phrases.txt`, and used only for the final comparison. Still to be collected.

A sentence only counts as right if every slot is right. "Go" is optional when a place or a speed is given.

## Results

| Version | Validation, all | One command | Several commands | Not a command |
|---|---|---|---|---|
| Word matching | 44% (292/657) | 46% | 27% | 80% |
| MiniLM + one layer | 62.5% | 72% | 41% | 69% |
| MiniLM + two layers | 64.9% | 75% | 43% | 72% |

MiniLM rows are the average of five runs from different random starts (62.1 to 62.9% and 62.9 to 67.0%). The number of
passes was chosen by looking at validation, so these are slightly flattering.

What step 3 showed:

- MiniLM's numbers help a lot even though MiniLM has never seen this game.
- The two-layer version reaches 99% on training sentences but about 65% on new ones, so it is overfitting.
- It is worse than word matching at declining things that are not commands.
- Typical mistakes: mixing up on and off, slow and slower, and losing one of several commands. One average for the
  whole sentence blurs those details.
