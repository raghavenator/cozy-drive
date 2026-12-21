# Teaching the car to understand people

The model reads a sentence and fills in the command form from `src/talk/commands.ts`.

| File | What it is |
|---|---|
| `phrases.txt` | Sentences written by hand (drafted with Claude Code), grouped by the right answer. The answer rules are at the top. |
| `build_dataset.py` | Splits them, then adds politeness, typos and combined commands. |
| `train.jsonl`, `validation.jsonl` | The result. Not committed, because the script rebuilds them exactly. |

```
python training/build_dataset.py
```

## The three sets

- **Training**: what the model learns from.
- **Validation**: checked while building, to compare versions. Its hand-written sentences are kept out of training, but the same author wrote both, so scores here will look better than real life.
- **Test**: written by real people who have not seen `phrases.txt`, and used only for the final comparison. Still to be collected.

A sentence only counts as right if every slot is right. "Go" is optional when a place or a speed is given.

## Results

| Version | Validation, all | One command | Several commands | Not a command |
|---|---|---|---|---|
| Word matching | 44% (292/657) | 46% | 27% | 80% |
