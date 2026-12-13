# Acceptance tests for #3890: 2D separations print through shapes drawn over them

Written first, blind, from issue #3890 (its opening, Where, Scope and four acceptance criteria), the design sections it
leans on and base commit `2f4303fcdd` ("Merge pull request #5637 …"), by a job that never saw an implementation; none
existed. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this
job (design: Dogfooding).

## What was read

- Issue #3890; for the words it cites, #152's and #464's suites.
- `docs/canvas-primitives.md`: Look `look@1`: separations; Look `look@1`: print finishes; Pack: print@1 print and photo
  looks.
- At the base, for names and shapes only: AGENTS.md; `tests/acceptance/464/` (README, `helpers.ts`,
  `separations.test.ts`, `fixtures/look.json`); `tests/acceptance/152/` (README, `helpers.mjs`, `fixtures/scene.json`,
  `goldens/`, `lane.json`); `packs/print-1.0.0/pack.json`; `crates/deep-gpu-layer/src/print2d.rs` (`inks`, `role_of`),
  `marks2d.rs` (the printed frame's base and coverage draws), `film.rs` (`film2d`'s frame rows), `main.rs` (`Planted`
  and its parse); `crates/deep-canvas-marks/looks/clean.json`; `benchmarks/canvas.mjs` and `print-pack.mjs`;
  `scripts/benchmark.mjs` and `benchmark.d.mts` (`fingerprint`, `judgeMachine`, `judgeLimit`, `idleMark`,
  `idleSince`), `proof-change.mjs` (`criterionId`), `proof-runs.mjs` (`twins.json`, `twinOverlay`),
  `lanes-lists.mjs` (`lane.json`), `alone-lint.mjs`; `tests/acceptance/192/packs/helpers.ts` and
  `2760-redraft-ac8/` (a merge-base build and a GPU budget).

## Run them

```sh
npm ci   # once, under scripts/lease, if node_modules is missing
node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/3890 --no-file-parallelism --testTimeout=7200000
npx tsc -p tests/acceptance/3890/tsconfig.json
```

`knockout.test.ts` and `budget.test.ts` build a debug `deep-gpu` with `cargo build --locked --bin deep-gpu`
(`CARGO_INCREMENTAL=0`, `CARGO_PROFILE_DEV_DEBUG=0`, the pinned toolchain added to PATH) and copy it out of the target
folder. `goldens.test.ts`'s third test and `budget.test.ts` build a release `deep-gpu` of the change (copied to
`target/acceptance-3890-change/`) and one of the merge base, exported with `git archive` into
`target/acceptance-3890-base/<sha12>/` with its own target folder, kept so later runs build warm. The folder runs alone by its own `lane.json`, which names `budget.test.ts` as timed.
Everything draws on Metal: off macOS a test fails `INCONCLUSIVE:`, never passing.

## Files and criteria

| Criterion | File | Test | Fails at the base on |
|---|---|---|---|
| `#3890.a7b7ce32` | `knockout.test.ts` | a paper-colored rect drawn over a solid separated rect shows the paper within one code value | the ink printed through the paper rect |
| | | the same paper-colored rect drawn under the separated rect shows the ink | nothing: it passes at the base and holds that the fix doesn't knock out inks drawn over a shape |
| | | a renderer planted to print hidden coverage fails the paper check, naming the pixel | `--planted prints_hidden_coverage` refused as `bad_input` |
| `#3890.104892ac` | `separations-464.test.ts` | #464's separations suite, its files as at the base, passes both its tests | nothing: it passes at the base; its twin is `inks_knock_out_inks` |
| `#3890.5fec1e82` | `goldens.test.ts` | each print@1 look's limits drop the sentence about print-through | each look's limits hold it |
| | | print@1's fourteen 2D goldens were recorded again, once, on the reference Mac the base's were, and its 3D goldens are the base's | the 2D goldens are the base's |
| | | each print@1 look's 2D frame of the shared scene changes from the merge base's only where a shape in an unseparated role lies over an ink | the cabin and the mill's foot still take the inks (no pixel changed from the merge base) |
| `#3890.d7c9b903` | `budget.test.ts` | a 1080p frame with four separations, each knocked out by paper-colored rects drawn over it, costs at most 0.5 ms more GPU time than at the merge base | the frame doesn't knock out its inks, before anything is timed |
| | | the budget fails a renderer planted to draw the knockout as a full-frame pass per covering rect | `--planted knockout_pass_per_mark` refused as `bad_input` |

## The surface, and every name chosen

The base's `deep-gpu run [--planted <name>]` with `{out, calls}`; `film2d` with an inline look@1 or a pack look by ID
(`packs`), `fps`, `from`, `frames`, `capture`, `hash`, each frame's `final`, `pixel_hash` and `gpu_ms`. No new call,
field or output. Chosen here, each *(chosen)*:

- **`--planted prints_hidden_coverage`** *(chosen)*: the issue's "planted renderer that prints hidden coverage": each
  separation's coverage is its role's whole marks, whatever is drawn over them, as at the base.
- **`--planted knockout_pass_per_mark`** *(chosen)*: the knockout drawn right, but as one full-frame pass for each
  mark drawn over an ink rather than one for the frame. Its pixels equal the work's; the 48 covering rects of the
  budget's frame make it cost several ms more at 1080p, so the budget fails it on a reference Mac at rest.
- **`inks_knock_out_inks`** *(chosen)*: criterion 2's wrong program, a later mark of a separated role knocking out
  the ink under it (the knockout taking every later mark, not only those of unseparated roles). `--planted` can't
  reach #464's suite, which builds its own `deep-gpu`, so it is a twin folder: the implementer adds
  `tests/acceptance/3890/twins/inks_knock_out_inks/lines.json` in the form `scripts/proof-runs.mjs`'s `twinOverlay`
  reads, changing the work's own lines to that, and `separations-464.test.ts` fails on it through #464's overlap check.
- **The merge base** *(chosen)*: `git merge-base HEAD origin/main`, unless that commit already holds this README; then
  the parent of the commit that added it. Its release `deep-gpu` is built in `target/acceptance-3890-base/<sha12>/`
  and serves criterion 3's frames and criterion 4's budget, the least that reads the base tree beside the change.
- **The budget's reading** *(chosen)*: the 1080p frame is `fourInks()` in `budget.test.ts`: four solid separations,
  `cyan`, `rose`, `yellow` and `key`, each a rect in a quadrant with twelve paper-colored rects drawn over it, one
  drifting so the frames differ. A run is one `deep-gpu run` process of `film2d`, 330 frames at 30 fps, `hash` off;
  its reading is the median `gpu_ms` of the last 300. One warm-up run a side, then five rounds alternating which side
  runs first. The limit is the merge base's median reading plus 0.5 ms; `judgeLimit` judges the change's five
  readings against it with each run's loads and idle cores, so off a reference Mac at rest it is INCONCLUSIVE, never
  a pass. `judgeMachine` is read first, so an unfit machine builds and times nothing.

## Readings

- **Paper-colored.** The paper is the look's ground: a flat ground whose `ground` role is white `#ffffff`, so a
  paper-colored rect is a rect of role `ground`, a role no separation prints. The look is the shipped
  `crates/deep-canvas-marks/looks/clean.json` with that ground and one solid separation, `cyan` `#28aae6`. A cream
  paper was tried at the base and refused (`status_contrast`: the clean look's `needs_you` against its label), so
  the paper is the clean look's own.
- **Shows the ink.** The ink on the paper: the multiply of the two 8-bit sRGB colors, as #464 reads overprint.
- **Naming the pixel.** The check's own failure names the first pixels inside the paper rect and their colors.
- **Passes unchanged.** #464's `separations.test.ts`, `helpers.ts`, `fixtures/look.json` and `tsconfig.json` hash as at
  the base, and a child Vitest run of `separations.test.ts` as it is reports both its tests passed.
- **Goldens change only where a shape in an unseparated role lies over an ink.** The goldens are hashes, so the
  test reads the frames they hash: for each print@1 look the scene's 2D frame (frame 30 at 30 fps, as #152 draws it)
  from the change's release `deep-gpu` and from the merge base's. Every pixel where the two differ by more than one
  code value must lie within reach of a pixel that both a separated mark and an unseparated mark later in z-order
  cover (two mask frames of the scene's marks drawn black on white under a flat look); the reach is the look's largest
  registration offset or jitter (× √2), its wear's weave and 3 px. And the barge's cabin over the canal and the
  mill's foot over the dyke must each change by at least 50 pixels, so every look's 2D golden changes.
- **Recorded again once on the reference Mac.** Each 2D golden holds other pixels than the base's, all fourteen share
  one fingerprint, and its GPU is the base goldens'; each 3D golden is the base's, byte for byte. The base's 28 golden
  records are kept in `fixtures/base-goldens.json` for that, since the implementer replaces the 2D ones. Re-recording is the
  implementer's: delete the fourteen 2D goldens and run `node tests/acceptance/152/record-goldens.mjs` once.
- **The limits drop the sentence.** No limit of any look is the base's sentence or says knock or print through; each
  look keeps at least one limit.
- **Four separations.** print@1's looks separate three roles, so the budget's frame is this suite's own.

## Found at the base

print@1's 2D goldens are stale at the base on the Mac that recorded them: a probe drew the scene at frame 30 under
`print.relief_cut`, `print.engraving` and `print.litho` with the base's debug `deep-gpu` and each misses its 2D golden
(`golden` reads FAIL, same fingerprint), so #152's `ac1-goldens` fails on main before this work. Recording the 2D
goldens again (criterion 3) clears it for 2D; the 3D goldens weren't read. The same probe drew the scene with every
separated mark moved above every other mark: at the base its pixel hash equals the scene's in all three looks, since
the base leaves separated marks out of the base frame whatever their order. So criterion 3's frame test compares with
the merge base's own build, not with the stale goldens. A second probe drew the two mask frames at the base: the
pixels both mark lie on are 6,840 of the cabin's area and 5,484 of the mill's foot's, so a fix can change both.

## At the base

`BASE-FAILURE.txt`: one run of the folder at `2f4303fcdd` (2,060 s, most of it the two release builds). Seven tests
fail at their own assertions for the expected reasons; the two that pass hold what the base already does (the paper
rect under the ink shows the ink; #464's separations suite passes). The timing never ran at the base: the budget's
tests fail on their pixel check and on the unknown plant before any release build or timed run.
