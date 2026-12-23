# Acceptance test for #6296: a piece with a race shows on the canvas

Written blind from issue #6296 and the base commit `0f03ae920f` (main, "Merge pull request #6287"), by a job that never
saw an implementation: no other branch, worktree, pull request or session was read. The implementing agent doesn't edit
these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- The issue (`gh issue view 6296`, title and body), AGENTS.md, and `race.lib@1`'s section of `docs/canvas-primitives.md`
  (Logic: library interfaces, with its As built paragraph for #5990). The issue links no design section.
- At the base, for call shapes only: `crates/deep-show/src/{frames,export,query}.rs` and `hub/revise.rs` (the replies of
  `deep_show`, `eval` and `export`), `piece_of` in `crates/deep-logic/src/module.rs` and `play.rs`, `race.rs`'s
  `parts` and `build`, `packs/racelib-1.0.0/LAYOUT.md`, `crates/deep-play/tests/roads_document.rs`, and suites `5990`,
  `923`, `251`, `190`, `416`, `535`, `945`, `1181`, `1183`, `1834`, `1918`, `3604`, `5984` and `6199`.

## Run it

```sh
npm ci                                                                  # once, if node_modules is missing
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 RUSTC_WRAPPER= \
  node scripts/throttle.mjs test --wait 60 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/6296 --testTimeout=600000 --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/6296/tsconfig.json
```

The file builds `deep-show` (the full set, #535's helpers), `deep-logic` (#190's) and #416's assembler with cargo, so
`lane.json` runs the folder alone (`binary`). It starts no hub and waits on nothing but process exits.

## The surface

One `deep-show run` scenario of four calls: `deep_show` of the lone car's document, `eval` of its frame at 2 s reading
two marks' positions, `export` of the still at 2 s (`video: {codec: "png_seq"}`, `range: {still: {t}}`), and `deep_show`
of the planted document. Then `deep-logic`'s `check` of the planted document's piece, for the refusal's reason.

The race, world, line, program and library are #5990's own, through its `raceDocument(LONE(0.8), QUERY)`: `c0` at rest
on the oval's first point, heading up its first straight (+Z, 50 m), where the distance along the line is the car's z.
*Mine*, around it, in `helpers.ts`:

- the envelope: a 4 s, 640 × 360 scene whose `requires` names scene3d, logic and physics, and a camera;
- `car`, a box the size of the chassis, whose pose is a world output of `c0`: the car's place as the physics has it;
- `pacer`, a post whose z the driver `paces` sets to `rivals.along[0]`. `eval`'s `arrays` answers a logic array of one
  element only, and `along` has 16, so a mark's driver is how a frame's own `along` is read.

## The criterion and its test

`ac1-canvas.test.ts`, one test, `#6296.184f929f` (`scripts/proof-change.mjs`'s rule over the criterion's text):

| The criterion says | What the test holds |
|---|---|
| shows on the canvas | `deep_show` presents the document |
| exports a still with no issue from `logic.step` | `export` answers `exported` and writes one 640 × 360 PNG; neither it, the `deep_show` nor the `eval` of the still's frame holds an issue from `logic.step` |
| `along` in that frame is above 0 | the `pacer`'s z is above 0, and within 1 m of the `car`'s own z once the car has driven more than 1 m, so a constant fails |
| the same document before the fix is refused, naming the race's line | the base run `BASE-FAILURE.txt` still owes; and the planted twin below, on every build |

**The planted twin** is the same document with `race.line: "kerb"`, which names no item. `deep_show` refuses it with an
error at `rivals`, and the logic module's `check` of its piece says which line, `kerb`. A canvas that merely stops
refusing races presents it, and fails. It sits in the one test, since the base already refuses it: a test of its own
would pass there and prove nothing.

## Readings where the issue leaves a choice

- "Refused, naming the race's line": the canvas's refusal carries the code `logic_refused` and the item, `rivals`; the
  line is named by the logic module's `check`, as the issue shows. The test asks each surface for what it says, and does
  not ask `deep_show` to name the line.
- "In that frame": `eval` at the still's own time, since an export's reply holds no array.

## At the base

See `BASE-FAILURE.txt`: INCONCLUSIVE, since no grant came in this job's 30 minutes. The suite has not run on any build.
