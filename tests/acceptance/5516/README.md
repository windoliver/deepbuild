# Acceptance tests for #5516: a web gamepad that disconnects ends its active inputs, and its reused slot starts cleanly

Written first, blind, from issue #5516 (its Scope, its three acceptance criteria and its Proof line), the three design
sections it links (`docs/canvas-primitives.md`: Control: actions, key repeat and gamepads; Control: actions: held
actions and fine sticks; Export: web player) and base commit `24996ee784`, by a job that never saw an implementation;
none existed, and no other worktree, branch, pull request or session was read. The implementing agent doesn't edit
these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding). One file per
criterion, each test's name starting `AC<n> #5516.<id>`, each file quoting its criterion in full in the string its
tests' names are made from.

## The surface under test

The Proof line names "the web player's test boundary". At the base that is the page itself: the exported bundle's
`<deep-player>`, played in headless Chrome with WebGPU, with `navigator.getGamepads`, `requestAnimationFrame` and
`performance.now` replaced before the page loads (`web.ts`, cut down from `tests/acceptance/541/web.ts`), and read
through `probe()` (`entries`, `track_hash`, `step_hash`). The fixture presents standard pads by slot, a missing slot
as `null` with a `gamepaddisconnected` event, and a replacement with a new `id` in the same slot with a
`gamepadconnected` event. Pad changes are scheduled by logic step, never by frame, and the page's frame callback runs
at 30, 60 or 120 Hz, so pad 0 is first observed missing at step 30 on every schedule (frame 15, 30 and 60). The
keyboard key of criterion 2 reaches the page as Chrome's own trusted input (`Input.dispatchKeyEvent`, code `KeyW`),
after a click on the player's view.

The document (`fixtures.ts`) holds one actions control, `moves`: `jump` on south with `release: true` and
`key_repeat {delay: 0.15 s, rate: 10 Hz}` (repeats at steps 15, 21 and 27 for a press at step 6, the next one due at
33, after the loss), `guard` on east with `release: true`, `walk` on `KeyW` with `release: true`, both sticks with a
0.2 dead zone and both triggers with a 0.05 dead zone; and one logic item, `rules`, whose program folds the moves
region into levels (each action's held level, each stick's pair, r2's value), so its step hash is the logic state.

## Files

- `ac1-pad-lost-while-held.test.ts`: pad 0 holds south, the left stick at (1, 0) and r2 at 1 from step 6 and is
  missing from step 30. At 30, 60 and 120 Hz the track at step 30 holds exactly a release of jump, a left stick
  (0, 0) and an r2 trigger 0; jump repeated before 30 and never after; the empty polls up to step 90 write nothing;
  the three tracks are equal.
- `ac2-other-holds-survive.test.ts`: beside pad 0, pad 1 holds east (guard) from step 6 to 50, W (walk) is held from
  step 8 to 54, and pad 2's right stick moves and returns to neutral before pad 2 goes missing at step 40. Guard is
  released once, at step 50; walk once, at or after 54; step 40 holds no entry.
- `ac3-reused-slot.test.ts`: slot 0 is lost at step 30 and taken at step 60 by a new pad already pressing south with
  the left stick at (1, 0). At 30, 60 and 120 Hz step 60 holds exactly a press of jump (repeat 0) and a left stick
  (64, 0), and no later press, release, stick or trigger entry follows; the three tracks are equal. The second test
  records the live track at 60 Hz, probing every step, exports it as the bundle's track and plays it with no pad:
  at each step the live track records an entry, the logic item's step hash and the held levels folded from the
  entries are the same live and replayed; live, the levels are neutral at step 59 and held again at 60.

## The planted twins

The Proof line names two. A planted skip of the missing slot is the base itself: the base's poll skips `null`
slots, so criteria 1 and 3 fail there for the stale state the twin leaves (no release, stick or trigger at step 30;
no fresh press or tilt at step 60, since the replacement's first sample equals the lost pad's last). A global reset
that releases every device at a loss fails criterion 2 at its guard and walk releases (written at step 30 instead of
50 and 54). Neither twin is named in a `twins.json`: a twin is a find-and-replace on the implementation's lines, which
a blind job can't see.

## Where the issue and the design part

- **Disconnects are not in the design.** None of the three sections says what a pad that goes missing writes. The
  held-actions section's "It can never: write a release ... without a gesture of yours and its serial" reads against
  the issue's release at a loss, which no gesture of yours carries; the tests take the issue's word and check no
  serial or writer on the entries written at a loss.
- **The keyboard path of the web player.** At the base the web player reads no key for an actions control (its key
  listeners serve the measure tool and the net prompt only), while criterion 2 needs a key held there. The test
  sends the key as trusted Chrome input after a click on the view; it fails at the base for that alone as well as
  for the missing loss handling.
- **"Focus unchanged".** The design's rule for a release while the piece lacks keyboard focus ("written at your next
  input in the piece") is not exercised: no test changes focus.
- **"Same held levels and logic state".** The design names no readout of a logic item's arrays in `probe()`; the
  tests compare the logic item's `step_hash` (its state) and the levels folded from `probe().entries`.

## What was read

The issue (`gh issue view 5516`); `node scripts/design-section.mjs --issue 5516` (the three sections in full);
AGENTS.md; at the base, for surfaces only: `crates/deep-player/web/element.js` (`#pads()`, `#tick`, `probe()`, its
key listeners), `crates/deep-player/src/pads.rs`, `page.rs` (`pad`), `play.rs` (`probe`), `crates/deep-canvas-input/src/actions.rs`
(`Live::due`), `crates/deep-logic/src/piece.rs` (an actions slot's layout), `crates/deep-show/build.rs` (the player
sets), `scripts/proof-change.mjs` (criterion ids), `scripts/lanes.mjs` (lane files), and the suite
`tests/acceptance/541/` (its web driver, fixtures, programs and README), whose code was copied, not imported.

## Run

```sh
npm ci                                                   # once, in a fresh worktree
git fetch origin 'refs/player/*:refs/player/*'           # or deep-show's build script stops BLOCKED
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/5516 --no-file-parallelism
```

Chrome is `CHROME_BIN`, else Google Chrome at its macOS path or `/usr/bin/google-chrome`. No Chrome, no DevTools port
or no WebGPU adapter is `BLOCKED:`, never a pass. The base run is in `BASE-FAILURE.txt`.
