# 0106: the app's window plays a game shell in a process of its own

Status: accepted (#5960). The design states the outcome under Recipe: shell@1 game shell (`docs/canvas-primitives.md`). The decisions below are the ones written nowhere else.

## Where the game runs

- **The app can't hold the logic engine.** #4382 caps the app's stripped binary at 26,214,400 bytes. It reads 25,913,976, and the logic module on its own, with the engine that runs a level's program, reads 12,270,920 (both stripped, the `dist` profile).
- **The hub's canvas core doesn't play it either.** The core answers one canvas call at a time, so a check or a render that takes seconds would hold up a game that has to step 60 times a second.
- **So the panel starts the core's own binary once a game, as `deep-show game`**, and holds it by its pipes. The presented revision names the binary beside the document's hash, so the app never looks for one, and a game and the revision it came from are from the same build. The process ends when its panel lets go of it.
- **It plays through the web player's host** (`deep_player::shell`), which already runs one step at a time on one input. The app and the web page therefore take a key, a pad press and a touch by the same code, and the shell's rules stay in `deep_logic::shell` alone.

## What crosses the pipe

- **One JSON line a frame each way**: the step to play to and the inputs since the last one, then the last step run. The drawn frame follows as raw BGRA bytes, only when it changed.
- **The app owns the clock and nothing else of the game's.** A late frame moves it by at most 0.25 s, as in the web player, and it stops while the panel isn't painted. Focus, the glyph of a prompt and the device stay in the host, outside the shell's state.

## Where its progress is kept

- **Carry and profile records are files named by their hash in `saves/<document>`, beside the evidence store**, in the form the replica writes. The newest profile opens the game, and the newest carry record of each layout is offered to a level as the run's own are.
- **The game's process writes them**, after the step that gave them and before it answers the app, so a window that closes loses no finished level.
