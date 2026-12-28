# Blind redraft for #4688 of #169's budget criterion, under #4609's rule

A blind draft of the test for `#169.e6c2fc38` (Budgets: the 24-state walkthrough, with 3 s states and about 120 edges
of 1 s, exports at 1080p30 in under 4 minutes and under 250 MB, and the player is under 100 KB, on the reference Mac in
the local preflight, compared with the merge base), written at the base export of main `98d8c9d0e`, where #169 is
implemented and its own suites were removed. The timed limit is judged as #4609 leaves the rule: `judgeLimit` in
`scripts/benchmark.mjs` decides a loaded run by `idle`, the cores the machine left idle over the run, and the one-minute
load is a reading beside it that decides nothing.

## What was read

- Issue #169's body and #4609's body, as given to this job; the criterion text and its ID.
- `AGENTS.md`, `GLOSSARY.md`; `docs/technical-design.md` "How we know version 0 works" (Dogfooding, Wrong programs,
  Failing on an assertion, Criteria to tests); `docs/parallel-proof.md` section 12a; `docs/canvas-primitives.md`
  "Export: playable page" (its Cost line: "a 24-state walkthrough with 3 s states and about 120 edges of 1 s each, at
  1080p30, renders about 3 minutes of frames and writes under 250 MB"), Variant, Transport, Follow.
- `scripts/benchmark.mjs`: `judgeLimit`, `fingerprint`, `references`, `idleMark`, `idleSince`, `measureOnce`.
- `tests/acceptance/1832/README.md` (the line form of a twin), `1830-redraft-4609/` (its timing test, helpers, plants,
  lane file), `1406-redraft-4689/README.md`, `149-redraft-3865/README.md`, `501/helpers.ts` (how a suite builds
  `deep-show`), `904/`, `1040/helpers.ts` and `417/fixtures/knob.json` for document forms, and twins.json files.
- The surface: `benchmarks/page.mjs` and `benchmarks/tasks/0148-page-export.json` (the perf lane's page task, which
  drives the export the same way), `docs/evidence/169/shoot.mjs`, `crates/deep-show/src/export/page.rs`,
  `crates/deep-canvas-export/src/page/{list,write,mod}.rs`, `crates/deep-canvas-export/README.md`,
  `crates/deep-canvas-motion/src/doc.rs` and `doc/channel_of.rs` (follows on toggles and stages, transport loops).

Helpers live in this folder; nothing is imported from another suite.

## The surface under test

`deep-show run` (#393's scenario on stdin: `deep show` of the document, then `export` with `video: {codec: "page"}`,
`size: [1920, 1080]`, `frame_rate: [30, 1]`), exactly as `benchmarks/page.mjs` drives it. The reply's receipt
(`timing.wall`, `bytes`), the written folder (`manifest.json`, `player/`, every file on disk) are what the test reads.

## The walkthrough (readings where the issue leaves a choice)

`walkthrough()` in `helpers.ts`, a 2D figure at 1920 × 1080:

- four stages (a `stages` control `tour`), an explode toggle (`explode`) and a three-option color variant set (`finish`,
  a choice naming the variant set `finish`, whose options set the base's fill role to `muted`, `accent` or `ink`):
  4 × 2 × 3 = 24 states;
- **3 s states**: the transport spans 3 s and wraps (`loop: wrap`), with a dot keyed across the frame over the 3 s, so
  each state rests as a 3 s loop and the export renders it as a 3 s clip beside its still;
- **edges of 1 s**: a stage change moves a marker and the toggle lifts the lid, each by a transition follow of 1 s
  (`model: {transition: {span: 1s, interp: {ease: {name: linear}}}}`), so each such edge's clip runs 1 s. The forward-move listing gives
  6 edges a state, 144 in all: 96 of them (stages and explode) play 1 s; the 48 color switches land on their next frame
  with no clip, since a variant patch has no transition at the base. 96 is read as "about 120 edges of 1 s"; the frames
  rendered, 24 × 3 s + 96 × 1 s = 168 s at 30 fps, are close to the design's "about 3 minutes";
- the test checks this shape on every run and throws `BLOCKED` when it isn't met: 24 states, each with a loop, and
  90 to 150 edges whose clip spans 0.9 to 1.1 s.

Other readings:

- **One run** is one `deep-show run` process exporting the page into a fresh temporary folder. Its reading is the
  receipt's `timing.wall` (the export's own wall time), in ms; the process's elapsed time is printed beside it. A run
  still going after 30 minutes is stopped and read as its elapsed time (far over the limit).
- **Five runs after one warm-up run**, the warm-up not judged. `deep-show` is a release build
  (`cargo build --locked --release --bin deep-show --no-default-features --features full`), as the app ships.
- **4 minutes** is 240,000 ms; **250 MB** is 250,000,000 bytes, the sum of every file the export wrote under its folder;
  **100 KB** is 100,000 bytes, the sum of the files under `player/`, which must not be empty. Bytes are checked on each
  of the five runs directly (they aren't timings), before the judge.
- **Compared with the merge base**: the merge base of #169 has no playable page, so there is no merge-base run to time;
  the limits are the absolute ones the criterion names, judged here. The perf lane's task `page-export`
  (`benchmarks/tasks/0148-page-export.json`) carries the merge-base comparison for later changes; this test doesn't read
  it.

## Idle, load and outcomes

Each run's `idle` is `idleMark()` before the spawn and `idleSince(mark)` after it, from `scripts/benchmark.mjs`; its
loads are `os.loadavg()[0]` at its start and end. The test file plants the one-minute load at `2 × cores + 0.5` in its
own process (a kernel stand-in: `os.loadavg` replaced, `syncBuiltinESMExports()` called) while `os.cpus()` stays the
machine's, so a judge that decides by the load can't pass. Every run lasts minutes, far over the 100 ms floor.

- Off macOS, or off a fit reference Mac (`references`, mains power, Low Power Mode off, thermal state nominal) before or
  after the runs: skipped, reason starting `INCONCLUSIVE`, never passed.
- Any run with `idle` under 1000 (or unread): skipped, reason starting `INCONCLUSIVE`.
- Otherwise `judgeLimit({limit: 240000, runs, fingerprint, loads, idle})`: PASS passes; FAIL fails at an assertion whose
  message starts `FAIL`; INCONCLUSIVE fails at that same assertion (the judge read the load); BLOCKED throws.
- A failed export, the bytes over 250 MB or the player over 100 KB fail at assertions whose messages start `FAIL`; a
  failed build or a walkthrough of the wrong shape throws `BLOCKED`.

Each run's reading, idle and loads are printed, then the judge's result: they are the proof.

## Test

| Test | Criterion |
|---|---|
| `#169.e6c2fc38 budgets: the 24-state walkthrough, 3 s states and about 120 edges of 1 s, exports at 1080p30 in under 4 minutes and under 250 MB, and the player is under 100 KB, on a fit reference Mac` | `#169.e6c2fc38` |

## The twin

`twins/judge-decides-by-load/lines.json` (line form, `tests/acceptance/1832/README.md`), named for `#169.e6c2fc38` in
`twins.json`. It replaces the three lines of `judgeLimit` in `scripts/benchmark.mjs` that read `idle` (the
"cores weren't read" line and the per-run "under one core: loaded" line) with lines that read `loads`: a run whose
start or end load is at or above `cpus().length` is loaded, and `idle` is ignored. Its `find` matches once in the base's
file; the twinned file parses (`node --check`). Under it, with the load planted above the cores, the judge reads
INCONCLUSIVE on a fit reference Mac with every run's idle at a core or more, and the test fails at its `FAIL` assertion.

## Run it

```sh
npm ci
NO_COLOR=1 node node_modules/vitest/vitest.mjs run tests/acceptance/169-redraft-4688/ --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/169-redraft-4688/tsconfig.json
```

The test builds `deep-show` itself (release, up to two hours cold) and takes six exports of a few minutes each.
`lane.json` runs the folder alone, its file timed.

## Not run

This job built nothing and ran no test: no reading, no base run and no twin run exist yet. Not determined here: whether
the base's follow and loop forms give exactly the shape above at 1080p (the test throws `BLOCKED` naming the shape if
not), whether a release export leaves a core idle on a reference Mac (if not, the test reads `INCONCLUSIVE`), and the
real export time.
