# Acceptance tests for #5515: each gamepad keeps its own held button and repeats

I drafted these tests blind from issue #5515, `docs/technical-design.md` (Proof, Dogfooding, "Proven on the base"),
`docs/canvas-primitives.md` ("Control: actions, key repeat and gamepads", "Control: actions: held actions and fine
sticks", "Input track") and the code at the base `4fe5cbc5ec`. The implementing change doesn't edit them; a dispute goes
to a blind redraft.

## Criteria and their tests

| ID | Criterion (short) | Test |
|---|---|---|
| `#5515.5c796a10` | two pads, A in context 0 and B in context 1, both with releases: A down 10, B down 20, A up 30, B up 40, each once; reversed release order swaps only the ups | `two-pads.test.ts`: "the nonrepeat entries are A down at 10, ..." and "reversing release order swaps only the two up entries" |
| `#5515.92db4118` | B's repeat (delay 0.25 s, 10 Hz, 60 steps/s): first at step 35 with its press's serial, none after B's release, none for A | `two-pads.test.ts`: "in the first ordering B's first repeat is at step 35 ..." |
| `#5515.6a3ac8b4` | both pads on A in one context, no repeats: two press entries, one release entry at each release's step; the recorded track replayed with no pad gives the recorded actions | `one-action.test.ts`: "the two presses give two entries ..." and "the recorded track replayed in the web player with the pads absent ..." |

Every test name carries its ID.

## The surface

The issue's Proof: the real web player's gamepad boundary, driven with known slot samples, its input track, and the
actions a logic item reads. Each run:

1. builds `deep-show` (which embeds `crates/deep-player/web/element.js`) and the assembler of `tests/acceptance/544/wat`,
   through `tests/acceptance/541/helpers.ts`;
2. asks `deep-show run` for the logic item's region map with a stub program, then assembles a program that sets the
   i32 array `rules.mode` to 0 before step 15 and 1 from it, and appends each entry of `moves` it reads (step, tag,
   action index, repeat) to the count-1 arrays `rules.r0` to `rules.r7`, counting them in `rules.count`;
3. exports the piece with `video.codec web` and a given track, serves the bundle on loopback and opens it in headless
   Chrome with WebGPU, through `tests/acceptance/541/web.ts`, whose page fixture replaces `navigator.getGamepads`
   with two pads of mapping `standard` and steps frames of 1/60 s by hand;
4. plays 90 frames and reads `probe()`: `entries` (the input track) and `values` (the logic arrays).

Pad 0 holds south from frame 10; pad 1 from frame 20. The first ordering lets pad 0 go at frame 30 and pad 1 at 40;
the reversed one pad 1 at 30 and pad 0 at 40. Expected steps are the issue's, read as `t / (1/60 s)` in flicks.

The replay exports the run's recorded entries of `moves` (as `probe()` lists them, without `seq`) as the bundle's track
and plays the same 90 frames with no pad connected. It compares the replay's track with the recorded one (step and
value), the logic item's reads with the recorded sequence (tag, action, repeat, in order), and the reads with the
run's own (steps included).

## Run

On the Linux box that takes these runs, not on the coordinator's Mac:

```sh
npm ci
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 \
  CHROME_BIN=/path/to/chrome node node_modules/vitest/vitest.mjs run --root tests/acceptance/5515 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/5515/tsconfig.json
rm -rf tests/acceptance/5515/node_modules
```

Needs: the Rust toolchain; the web player's module set (`crates/deep-player/web/dist/sets.json` and the
`refs/player/*` commit it names, laid by the `deep-show` build); a Chrome at `CHROME_BIN` (default: the macOS path) that
gives a WebGPU adapter headless. A change to `pads.rs` or `deep-canvas-input` reaches the page only through a rebuilt
player module set. `lane.json` puts the suite alone: it shares the GPU and builds from `target/`.

**BLOCKED, never a pass.** No Rust toolchain, an assembler that doesn't build, no Chrome at `CHROME_BIN`, a Chrome
whose DevTools port doesn't open, and a Chrome with no WebGPU adapter each throw `BLOCKED: ...` from 541's helpers, so
the test fails with that word. Without web playback the replay comparison can't run and reads the same `BLOCKED`.

## Wrong programs

For a fix the merge base is the first wrong program: it releases by button alone, so I expect it to fail both `#5515.5c796a10`
tests, the `#5515.92db4118` test and the first `#5515.6a3ac8b4` test. Its replay test can pass there, since the base
replays its own track faithfully; a twin proves it. Twins are line twins of `crates/deep-player/web/element.js`, which
the `deep-show` build embeds, so they need no player module rebuild:

| Twin | Plants | Fails |
|---|---|---|
| `release-by-button-alone` | the issue's planted release by button alone, at the gamepad boundary: when any pad lets go of a button, every other pad holding it reads as let go until it really lets go | the four live tests (not the replay test): A up and B up both at 30, B's repeat at 35 lost; with both pads on A, two releases at 30 and none at 40; reversed, A's release a frame later |
| `replay-without-track` | the page loads an empty track in place of the bundle's | the replay test: the replay's track and the logic's reads hold nothing |

## What this suite does not prove

- That the stamps don't move by a step under another frame timing: the page fixture steps exact 1/60 s frames.
- The app's backends: only the web player's gamepad boundary is driven, as the Proof names.
- Focus changes (#301) and pads that disconnect mid-hold.

## Assumptions to check on the first run

- A press applied at frame k is stamped at step k (541's page fixture, and `probe().step` equal to the frames played).
- An action control's read slot is a `u32` count, 4 zero bytes, then 24 B an entry (`u32` player, 4 zero bytes, the
  16 B value), as `crates/deep-logic/src/piece.rs` lays it out.
- `probe().values` lists each count-1 logic array as a number.

If one is wrong, the test fails where it reads it and goes to a blind redraft.
