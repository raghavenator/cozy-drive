# Talk to the car: a small language model inside a browser game

You type "slow down and turn the lights on", and the car does both. The model that reads the sentence was trained for
this game and runs in the player's own browser. There is no server, no API key and no cost per message.

![Typing to the car](images/talk.jpg)

Try it by picking **AI mode** on the title screen, then a single drive or an AI race. The first time, the browser downloads
about 23 MB for the model and 15 MB for the engine that runs it (about 4 MB compressed). Single player
downloads neither.

## How it works

1. **MiniLM** turns the sentence into numbers that capture its meaning. It is a free, open model with 22.7 million
   parameters: [all-MiniLM-L6-v2](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2), Apache 2.0 licence.
2. **An answer layer** trained for this game turns those numbers into choices from fixed lists: ten slots such as speed,
   destination and lights. The tags under each reply show what it chose.
3. **Ordinary game code** does the driving. The model never touches the steering wheel, so a wrong answer can only be a
   wrong choice from the list, never something the game cannot handle.

The model does not chat. It sorts sentences into commands, which is why it can be this small.

## How it was trained

| Step | What happened |
|---|---|
| 1. Baseline | Plain word matching, so there was something to beat |
| 2. Examples | 1,452 hand-written sentences with their commands. A script mixes them into 4,640 for training and 954 for checking |
| 3. Answer layer only | Trained on top of MiniLM without changing MiniLM |
| 4. Fine-tuning | Trained MiniLM and the answer layer together, on an ordinary PC without a graphics card |
| 5. Into the browser | Stored the numbers in 8 bits, which took it from 90 MB to 23 MB, and ran it with ONNX Runtime Web |

## Results

Share of sentences where **every** slot is right. These sentences were kept out of training.

| | Word matching | Model used in the game |
|---|---|---|
| Check sentences | 40% (384 of 954) | **79.9%** |
| Sentences from a real person | 19 of 30 | **28 of 30** |

One sentence takes 10 to 21 ms on a desktop PC. [training/README.md](../training/README.md) has every version and run.

What these numbers do not show:

- The target was 90%, and this misses it.
- The game uses the best of three training runs. On average they got 80.3% of the check sentences before shrinking, and
  26 of the 30 real ones.
- The 30 real sentences shaped the command list, and some examples were added because of mistakes on them. So 28 of 30
  is flattering. A fair final test needs sentences from people who have never seen the game.
- The check sentences come from the same author as the training ones, so real players will be harder to understand.
- Speed on phones has not been measured.

## Asking when unsure

The model scores every choice, not only the winner. When the top two in a slot are close, the car asks "Which one did you
mean?" and offers up to three commands to tap. Nothing was retrained for this.

The limit for "close" was picked on half of the check sentences and measured on the other half (477 sentences):

| | Share |
|---|---|
| Right without asking | 79.7% |
| How often the car asks | 15.5% |
| Wrong answers it catches by asking | 46% (45 of 97) |
| Right answers it interrupts | 8% (29 of 380) |
| Right after asking, if the player taps the right one | up to 85.3% |

The other half of the mistakes are confident ones, which asking cannot catch. On the 30 real sentences the car asks
about 7: both wrong ones, and 5 it already had right.

## AI race

![Two cars racing](images/race.jpg)

Two to four cars with the same engine, which can boost, overtake or block. You command yours by typing or tapping, and the race
does not start until you have. The others are rivals that make their own moves, or yours to command as well. You can also
let rivals race each other and just watch. In a bigger race, a rival thinks about the car just ahead of it, or the one
just behind when it leads.

The rival is a second, much smaller model: 232 numbers that learned by racing 46,080 times, with nobody telling it which
moves are good. It worked out that boosts are best saved for the end. In new races at equal speed it beats the best
hand-written driver about six times out of ten. During a race you can watch its network
decide, with the main reason for each choice. [How it learned, and all the results](../training/rival/README.md).

A third model, 464 numbers, watched 14,000 races and predicts who will win. Its percentages are the odds when you bet BUX,
the game's pretend points. In the second half of a race it picks the winner 87% of the time with two cars, and 79% with four.
[How it learned, and how honest its percentages are](../training/predictor/README.md).

## Decisions worth explaining

- **A small model that picks from a list, not a chatbot.** The game needs a command, not a conversation.
- **A baseline first.** Without word matching, 80% would mean nothing.
- **Real sentences changed the plan.** The first tester asked to reverse, turn and drift, which the car could not do. Those
  were added and the model was retrained.
- **The simpler of two designs.** Letting each slot focus on its own words scored no better over three runs, so it was
  dropped.
- **A way out when it fails.** If the model cannot download, the game uses word matching and says so.
- **Asking instead of guessing.** The limit trades caught mistakes against needless questions, so it was measured, not guessed.
- **Two ways of learning.** Reading sentences has right answers, so that model learned from examples. Racing has none, only
  winners, so the rival learned by trying.
- **Cutting a feature.** Races first had slippery bends that made fast cars slide. It felt fake in play, so it was removed.

## Built with Claude Code

The code, the training scripts and the example sentences were written with [Claude Code](https://claude.com/claude-code).
The project's author chose the idea and the direction, supplied the real test sentences, played each version and decided
what to add and what to cut.
