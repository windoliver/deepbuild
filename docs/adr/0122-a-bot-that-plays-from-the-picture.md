# 0122: a bot that plays from the picture

Decisions in `packages/checks/playtest`, `packages/extension-host/src/seen-frames.ts`, `crates/deep-replica/src/drive/play/seen.rs` and `crates/deep-player/src/still.rs`, from #4297.

A model bot read the interface's values by name, so nothing in a playtest said whether a game can be played from what a player sees. With `sees: frame` it is given the frame in place of the values.

- **The web player's code draws the frame.** It is the one renderer here that draws a whole piece from its document and its track, and it is what a player gets. It plays the track from step 0 for each picture, so a run that starts from a save has none. The replica's own `frames` stay as they were: squares of the logic's bytes, made to tell states apart, not to be looked at.
- **The playtest never holds the picture.** It gets a hash and passes the hash on. The extension host adds the bytes to the ask and refuses a hash that no play of the running check drew. So a check can't read a frame as a value, and no package can send a picture of its own through the ask.
- **A frame that can't be drawn refuses the run.** The web player shows the empty ground when the canvas refuses a scene. A bot shown that would play blind, and its runs would say the picture can't be read when there was none.
- **A stuck frame bot fails nothing.** A values bot that ends stuck fails the check, because its track shows a spot no listed row leads out of. A frame bot also ends stuck when it can't make out the picture, and no check decides anything from a frame. Its run still lists `stuck`. A trap, a step over its budget and a broken rule are faults of the piece that its track proves, so they fail the check as before.
- **`build` is the code hash of the replica's binary.** The design's fingerprint names the build by a digest of its sources, which only the scene renderer's build makes today. The binary's code hash changes whenever those sources do and is read in microseconds.
- **A bot's tokens come from the answer.** Nothing counted them before, so a token budget never ended a run. A provider that counts a picture in its `usage` now has that count held to the budget.
- **A pass rests on the last play of a model bot's run.** The host asked for the track of the run's first play among the evidence. A model bot's first play is one step long and holds no entry, so a passing check with a model bot that had moved was turned into a failure.
