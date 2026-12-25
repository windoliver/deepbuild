# Acceptance tests for #5516: a pad lost while it is held, and its slot used again

Written blind from the issue, `docs/canvas-primitives.md` and `docs/adr/0037-the-actions-control.md`, at the base commit in this folder. Each file exports one small piece with `deep-show`, plays it in headless Chrome with WebGPU, and reads the track and the logic state through the player's `probe()`. The page gives the player its pads through `navigator.getGamepads` and its display frames at 30, 60 and 120 Hz on a clock the page steps itself, so the poll that enters at a step sees the same pads at every rate. The key is a real browser key event, its time stamp read on the same clock. Without Chrome or a WebGPU adapter the run is `BLOCKED`.

| Criterion | File | Planted program |
| --- | --- | --- |
| 1 `#5516.306d44a1` | `ac1-lost-pad.test.ts` | `missing-slot-skipped` |
| 2 `#5516.5824dccc` | `ac2-other-devices.test.ts` | `loss-resets-every-device` |
| 3 `#5516.8036bf17` | `ac3-reused-slot.test.ts` | `missing-slot-skipped` |

## Expected values

"Actions", "Held actions", "Logic", "Input track" and "Time" are the sections "Control: actions, key repeat and gamepads", "Control: actions: held actions and fine sticks", "Logic `logic@1`", "Input track" and "Time and the flick" of `docs/canvas-primitives.md`. "ADR 0037" is `docs/adr/0037-the-actions-control.md`.

| Expected value | Used in | Where it comes from |
| --- | --- | --- |
| A frame that shows step s has run step s, so its first step not yet run is s + 1 | all | Logic, Semantics: "Step k runs at k times the step length"; "A frame at t reads the arrays as the last step at or before t left them" |
| A pad change first polled after the frame at step s is stamped at s + 1 | all | ADR 0037: "The web backend reads pads after the frame." "A reading is stamped at the first step not yet run" |
| A key sent after the frame at step s, a quarter step past it, is stamped at s + 2: 9 gives 11, 49 gives 51 | ac2 | Input track, Semantics: "The stamp is the first step or sample at or after that position plus the input lead, or the first step not yet run or sample not yet written, whichever is later. The lead is one step while silent". The piece has no sound. s + 1.25 rounds up to s + 2, later than s + 1. Held actions: a release is "stamped as a press is" |
| The pad is first missing at step 30, at each display rate: the poll whose first step not yet run is 30 | ac1, ac2, ac3 | Issue, criterion 1: "First observe the pad missing at step 30. The track at 30 contains". Issue, Proof: "Keep the observation step fixed across 30, 60 and 120 Hz display schedules." |
| At step 30: one release of `fire`, left stick (0, 0), right trigger 0 | ac1 | Issue, criterion 1: "The track at 30 contains one release for that action, one left-stick (0, 0) and one right-trigger 0." |
| No entry after step 30 | ac1 | Issue, criterion 1: "No repeats from that press occur later. Another empty poll adds nothing." |
| The focus never moves | ac1 | Issue, criterion 1: "With focus unchanged" |
| A press is the action's index with repeat 0; `fire`, `guard`, `walk` are 0, 1, 2 | all | Actions, Values: "an action's index in `actions` by name, in code-point order", "with `repeat: u16` (0 for the press)" |
| A release names the action's index | all | Held actions, Values: "a release, the index of the action its press recorded" |
| Full tilt right is (64, 0) | ac1, ac3 | Actions, Semantics: "A coarse stick maps each axis outside `dead_zone` to round(64 × its value)"; "A stick's +x is right" |
| A full pull is 32,767 | ac1 | Actions, Semantics: "round(32,767 × its value) outside the dead zone" |
| One repeat, repeat 1, before the loss | ac1 | Actions, Semantics: "for each time the press's flick + delay + (k − 1) ÷ rate that comes before its release". A hold of 26 steps at 60 a second is about 0.433 s; with delay 0.4 s and rate 10 only the first time comes before the release |
| `guard` is released only at step 40 and `walk` only at step 51 | ac2 | Issue, criterion 2: "Both survive the removal of pad 0 until their own releases." The steps are the stamping rules above |
| No entry at step 44, when pad 1 goes missing at rest | ac2 | Issue, criterion 2: "Removing an already neutral pad adds no entry." |
| At step 40: one press and the tilt (64, 0); no entry after | ac3 | Issue, criterion 3: "Its first sample produces one fresh press and the new tilt. Unchanged subsequent samples produce no new press." The run ends about 0.37 s after that sample, before the 0.4 s delay, so no repeat is due |
| Held 1 and tilt (64, 0) at step 21, held 0 and (0, 0) at step 37, held 1 and (64, 0) at step 51 | ac3 | Held actions, Semantics: "Logic reads a held action as the fold of its presses and releases, a level", over the entries above |
| The replay's levels and logic step hash equal the recorded ones at each step | ac3 | Issue, criterion 3: "Replay without controllers reaches the same held levels and logic state at each recorded step." |

Constants of the piece and the page:

| Constant | Where it comes from |
| --- | --- |
| A step is 11,760,000 flicks | Time: "705,600,000 ÷ r for a step rate", at 60 a second |
| Pad button 0 is south, 1 east, 7 the right trigger; axes 0 and 1 are the left stick | Actions, Semantics: "buttons 0 to 15 are south, east, west, north, l1, r1, l2, r2"; "axes 0 and 1 are the left stick" |
| `delay` 0.4 s, `rate` 10, dead zones 0.2 and 0.05 | Actions, Fields: the defaults |
| Tags 0, 1 and 3 for an action, a stick and a release | Actions and Held actions, Fields: the read region |
| The first value is at byte 16 of the read region and entries are 24 bytes apart | Logic, Semantics: "a u32 count and 4 zero bytes, then each entry as a u32 player, 4 zero bytes and its value", a value being 16 bytes |

The clock starts a quarter step past step 1, so a 30 Hz display shows only odd steps and its polls enter at even ones, 30 among them, as some poll does at 60 and 120 Hz. `entersAt` in a pad schedule is that step: the first not yet run at the poll that first sees the change. The other steps are this suite's choice: pads press at 4, the second pad lets go at 40 and goes missing at 44, the replacement enters at 40, the key is sent after the frames at 9 and 49, and the last frame shows 61.

## What each planted program gets wrong

Both are line edits of `crates/deep-player/web/element.js`.

- `missing-slot-skipped`: the poll skips a missing slot and tells the player nothing, as the issue's Proof plants. In ac1 the track at step 30 lacks the release and both neutral readings, and the repeats go on. In ac3 the replacement's first sample equals the stale one, so step 40 has no fresh press and no tilt. Criterion 3 names no program; this is the simplest that breaks it.
- `loss-resets-every-device`: a missing slot ends every pad's holds and the held keys, the issue's "A global reset wrongly releases pad 1". In ac2 `guard` and `walk` are released when pad 0 goes missing, before their own releases.

## What is not settled

- **The base stamps differently from the rule above.** Its player stamps pads and keys at the step the shown time has reached (`step_at` in `crates/deep-player/src/play.rs`), which by the Logic section has already run. So these tests are expected to fail on the base by their step numbers, on every criterion, whatever it does about a lost pad, and a planted program proves nothing until the unplanted one passes. The expected steps follow the design and were not fitted to the code. Whether the code or the design's wording is wrong is for the owner to decide.
- Two rules could stamp a pad. Input track adds a one-step lead to an event's own time; ADR 0037 stamps a polled pad at the first step not yet run and names no lead. The tests take the ADR for pads, as the narrower rule, and Input track for keys.
- The base commit already ends a missing pad's inputs (`Pads::gone` in `crates/deep-player/src/pads.rs`, `pad_gone` in `page.rs`, and the poll in `element.js`). Looking for the surfaces, I read that code and the unit tests in `pads.rs`, which hold values for the same case. Every value above is traced to the issue or the design.
- The design gives an entry's values but not all of its JSON keys. `release`, `trigger` and `value`, and `probe()`'s `entries`, come from the code and the player's README.
- The design gives the write region's order but not its spacing. The program puts its three i32 arrays 8 bytes apart, as #291's fixture does.
- The issue doesn't say in what order the entries of one step are written, so the tests sort them.
- The step a repeat is stamped at depends on the press's own flick inside its step, which the design doesn't fix for a polled pad. ac1 asks only that the one repeat comes before the loss.
- The pads are page-level stand-ins. Unplugging a physical controller, the issue's last Proof line, isn't covered.
- Nothing has been run: not the tests, the type check or the planted programs.

## Run

```sh
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/5516 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/5516/tsconfig.json
```

Chrome is found at its default macOS path or `CHROME_BIN`. `deep-show` is built through #172's helpers, which this suite imports and doesn't change, and which also own the file server and Chrome.
