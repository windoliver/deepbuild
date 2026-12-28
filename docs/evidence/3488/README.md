# Evidence for #3488

- `ready-test-before.txt`: `cargo test --locked -p deep-replica --bin deep-live`, run with `ready()` stubbed to take every window as ready (its body was `let _ = (active, key, appkit, app); Ok(())`). The test fails at its first wrong case: `GPUI says active false, AppKit says key true`.
- `ready-test-after.txt`: the same command with `ready()` as committed: 1 passed.
- On Linux the macOS module is compiled out. Only `ready()` and its test build, so the wiring in `settle` is proven only by the Mac round.

## How deep-live waits (moved here from comments, under live.rs's comment ceiling, #3454)

- `ready()`: deep-live captures only when GPUI says the window is active, AppKit says it is key, and AppKit's focused element is the one the app focused. AppKit reports no focused element for a window that isn't key, and GPUI learns that a window left key a task later than AppKit does. A capture taken on either's word alone could record no focus where the window has one: #2690's retake under load, and #3488's review. Its `Err` says what it waits for.
- Past the 8 settling frames, deep-live asks to be activated again every `REACTIVATE` frames until `ready()` holds.
- A watch on the clock, not on frames, ends the run after `WAIT`: a window that is covered, or on a locked screen, gets no frames at all.
  - `WAITING` holds what the last frame waited for, for the watch to say.
  - `CAPTURING` is set once a capture starts, so the watch never ends a run that is writing its tree.
- A window not yet at the reference size, as after a display change, is waited for too.
- The tree is written whole or not at all: to a `.partial` file beside it, then renamed over it.

## Mac rounds r4 and r5

- `mac-r4-858be136d/`: r4 at 858be136d (2026-11-29 PST). Plain PASS; hide-show and kept-hidden INCONCLUSIVE, no try counted (the hide came after the file). See its `RESULT.txt` and `RULE.txt`.
- `mac-r5-11b1ca39c/`: r5 at 11b1ca39c (2026-11-30 PST), rule fixed before the run (`RULE.txt`). Step VALID; hide-show and kept-hidden INCONCLUSIVE, no try counted in 3 each (a deep-live window was on screen for 0.07-0.16 s right after the first hide in every try). See its `RESULT.txt`.
- Captures: every deep-live and replica capture of a round was byte-identical, so each folder keeps one and lists all of them in `captures.sha256` (the hashes of the files as the Mac wrote them).
- r4's `idle.txt` has 11 HID samples from 22:25:35 to 22:25:46: 22:25:39 is missing and sampling stops before the step's end (22:25:53), so RULE 1's "every 1 s from start to end" holds only for 22:25:35–22:25:46. The counted plain try is inside it.
- r4's `exits.txt` lines 1–2 named the owner's front app at clone time; it is redacted to "another app".
