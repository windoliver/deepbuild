# Blind redraft a for #1471: one input-track hash at 30, 60 and 120 fps

Written for one criterion, `#1471.69c289bd` ("A session replayed at 30, 60 and 120 fps gives one input-track hash"),
from issue #1471's body, the design sections it links (Pack: programs; Control: point), the fixed names of the pack,
its widget, its steps and its arrays, and the base commit `85e6785c48`, by a job that never saw an implementation; no
other worktree, branch, pull request or `tests/acceptance/1471*` folder was read. The implementing agent doesn't edit
these files (AGENTS.md, Proof); a dispute goes to a further blind redraft.

## What was read

- The issue, the two design sections and the names: the pack `deepbuild/ui` in `packs/ui-1.0.0`, the widget
  `ui.radial@1` with its input `options`, its derived controls `wheel.point` and `wheel.choice`, bearings clockwise
  from N with y down, a click as a press and a release 1/120 s apart.
- At the base, only for surfaces and conventions: AGENTS.md; `tests/acceptance/413/` (how a suite drives `deep-show
  run` with a pack, the figure document's form), `540/` and `541/` (pointer and key events), `543/` and `542/` (how the
  same criterion wording is tested for other controls), `1832/README.md` (a twin as its wrong lines);
  `crates/deep-show/src/main.rs` (the scenario's `clock.refresh_hz`, the `input` and `track` calls),
  `crates/deep-show/src/track_call.rs` (the `track` reply's `track` and `hash`), `crates/deep-show/src/input.rs` (event
  types).

## The surface

`deep-show run`, all of it existing at the base: one scenario per frame rate, the same in everything but
`clock.refresh_hz` (30, 60, 120), with `packs: [{id: "deepbuild/ui", dir: "packs/ui-1.0.0"}]`, a 480 × 240 px panel
and these calls:

1. `deep_show` of a 480 × 240 u figure (camera over the page, so page units are panel px) naming
   `deepbuild/ui@1.0.0`, with one item `wheel` of kind `ui.radial@1` at (240, 120) and the 8 options `W, E, S, N, NE,
   SE, SW, NW`.
2. `input` events, each call's `at` an odd count of 1/240 s so no stamp falls on a frame of any of the three rates: a
   click at bearing 90°, 60 px out; digit key 4; a click 5 px from the centre; a click at bearing 315°, 70 px out;
   digit key 7. A click's release and a key's `up` come 1/120 s after its press.
3. `track {doc}`, read for `track` and `hash`.

## What the test asserts (`ac4-one-hash.test.ts`, 1 test)

Each run's document is presented with no error; each run's track holds at least one entry of `wheel.point` and one of
`wheel.choice` (the session reached the wheel's own controls); and the three `hash` values are one. A difference names
the first entry whose control, stamp or value differs between 30 fps and the other rate.

At the base the pack folder doesn't exist, so the test fails at its first assertions: the scenario isn't answered ok,
or the document isn't presented. Not run at the base by this job (no build or suite run on the drafting machine).

## What it does not prove

Which option a click or key picks (`wheel.brain.picked`), the dead zone, the wheel's closing, a hold and flick with
moves between press and release, the web player, and the pack's own fixtures: other criteria's. It doesn't read the
frame rate of an export or of the document's transport; "replayed at a frame rate" is read as the display clock's
refresh rate in `deep-show run`.

## Planted twin (`twins.json`)

`radial_entries_stamped_at_frames`, supplied by the implementer as wrong lines (`twins/<twin>/lines.json`): an entry
of the wheel's controls is stamped at the start of the display frame it arrives in, not at its event's flick. The
session's stamps sit between frames, so they round to different flicks at 30, 60 and 120 fps; the three hashes differ
and the test fails naming the first entry whose stamp differs.

## Run it

```sh
npm ci
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/1471-redraft-a --testTimeout=1800000 --hookTimeout=3600000 --no-file-parallelism
npx tsc -p tests/acceptance/1471-redraft-a/tsconfig.json
```

`beforeAll` builds `deep-show` (`cargo build --locked --bin deep-show`, honoring `CARGO_TARGET_DIR`) and copies it to
a temporary folder; evidence stores are temporary and deleted. `lane.json` runs the folder alone for that build;
nothing in it is timed.
