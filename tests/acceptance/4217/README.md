# Acceptance tests for #4217: the frames call's `ui_ms` times the frame, not its own reply

Written first, from issue #4217 (its description, Scope, four acceptance criteria, Proof line and Runs on line), the
design sections it links and those they lean on, and base commit `0c4a8e6a2` ("Merge pull request #4923 …"), by a job
that never saw an implementation; none existed. The implementing agent doesn't edit these files (AGENTS.md, Proof); a
dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- The issue, live with `gh issue view 4217 --repo windoliver/deepbuild`.
- `docs/canvas-primitives.md`: Frame clock and scheduler. `docs/technical-design.md`: Dogfooding, Repo guards (no
  comments in a new suite's files, no home paths), Every task carries its own budgets (five runs after a warm-up, the
  margin). AGENTS.md.
- At the base, for how surfaces are driven: `crates/deep-show/src/frames.rs` (`frames`, `remaps`, `solves`, where
  `ui_ms` is taken), `crates/deep-show/src/main.rs` (the scenario's `planted`), `crates/deep-show/build.rs` (the player
  sets it lays from `refs/player/*`); the suites `tests/acceptance/856/` (`ui_ms`, `settling`, `pixel_hash`, AC3),
  `387/` (the 10,000-rect board, `frames`), `535/` and `1732/` (their `frames` calls, `remaps`, `solves`), `2704/`
  (`mainBin`: building the merge base from `git archive`), `4370-redraft-amended/` and `2888/` (lane.json, merge-base
  comparisons).

## Run them

```sh
npm ci                          # once, if node_modules is missing
NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 npx vitest run --root tests/acceptance/4217 --no-file-parallelism
npx tsc -p tests/acceptance/4217/tsconfig.json   # type-check
```

Every file builds the checkout's `deep-show` in `beforeAll` (`cargo build --release --locked --bin deep-show`) and runs
`target/release/deep-show run`. `ac2-counts.test.ts` and `ac3-settling.test.ts` also build **the merge base's**
`deep-show`: the commit `git merge-base HEAD origin/main`, its tree written by `git archive` into
`target/acceptance-4217-base/<commit>-tree` and built in release with `CARGO_TARGET_DIR` at
`target/acceptance-4217-base/<commit>`, as #2704's `mainBin` does; a later run finds both and only lets cargo check
them. The checkout needs the player sets' refs (`git fetch origin 'refs/player/*:refs/player/*'`), since deep-show's
build lays them from the commit `sets.json` names, in the merge base's tree too. No merge base, or a build that fails,
fails every test of the file, naming it (`BLOCKED:` for a missing merge base); nothing passes for want of one.
`ac2-counts.test.ts` also builds #544's assembler through #535's helpers. Evidence stores go to temporary folders that
are deleted. `lane.json` keeps the folder alone (it builds with cargo) and lists the timed file. A run with `--root`
leaves Vitest's cache in `tests/acceptance/4217/node_modules/.vite`; delete it. `BASE-FAILURE.txt` is the run at the
base, on a DGX Spark (Linux aarch64). At `0c4a8e6a2` the checked-in `crates/deep-show/kit-ledger.json` holds a stale
scene3d digest, so every release `deep-show run` there refuses its seal; that run replaced the one digest locally, in
the checkout and in the archived merge-base tree, as its header says. No test reads the ledger.

**Runs on** (the issue): "Any machine for the counts. The times are readings, each with its load." No test is gated on
the machine, power or load. The one timed test logs each run's 1-minute load beside its reading; the counts, the
settling and the pixel hashes are compared on the machine that runs them, the merge base built there, so the pixel
hashes never travel between machines.

## The surface under test

Only what the issue names, through `deep-show run` (one JSON scenario on stdin, one answer line) and its `frames` call
as it is at the base: per frame `ran`, `allocs`, `ui_ms`, `remaps`, `solves`, `settling` and, with `pixels`,
`pixel_hash`. One thing is added: the scenario's **`planted: "frames_reports_nodes_in_ui_ms"`**, the planted `frames`
criterion 4 names, which takes `ui_ms` as the merge base does, with the node report `remaps` and `solves` make inside the
timed span. As every scenario `planted` value, it is reachable only through the scenario; the shipped behavior is the one
without it, and an unknown value is refused `bad_input` (as the base refuses this one).

## Criteria to tests

Each test's name starts with the criterion's ID, `AC<n> #4217.<first eight hex digits of the SHA-256 of its text>`.

| ID | Criterion (the issue's text) | Tests, and the wrong program each fails on |
|---|---|---|
| AC1 `#4217.504e70f0` | A still board of 10,000 rects reads `ui_ms` within 1 ms a frame after the first (drafted; 340 to 475 ms on main), with `ran` 0 and `allocs` 0 as today | `ac1-still-board.test.ts`: #387's board of 10,000 rects (nothing reads the time), shown, then `frames` with `count` 60 in one process. (1) every frame after the first has `ran` 0, and every frame from 10 on `allocs` 0 (`countFailures`), naming each frame that doesn't. (2) the worst `ui_ms` over frames 1 to 59, a warm-up run then five fresh runs, judged against 1 ms by the design's rule: PASS when all five are within it, FAIL when all five are over it by more than the margin (the larger of 5% and their spread), else a failure starting `INCONCLUSIVE:`. Each run's line names its worst frame, that frame's `ui_ms` and the run's load. The merge base is its wrong program: it reads hundreds of ms there (see `BASE-FAILURE.txt`) |
| AC2 `#4217.c4df9627` | Every frame's `remaps` and `solves` over #535's and #1732's suites equal the merge base's | `ac2-counts.test.ts`: every `frames` call #535's and #1732's suites make, built with those suites' own helpers (imported read only): #535's AC1 layer (frames 0 to 30), AC4 door (seeked from 1 s and played from 0; and seeked under its planted `keeps_rows_across_seek`) and AC7 recording of the door; #1732's AC4 room with a turning fan (ten frames; and under its planted `arrange_solves_per_frame`). Each scenario runs once on the merge base's `deep-show` and once on the change's; every frame of every `frames` reply must have equal `remaps` and `solves` (compared as canonical JSON), each difference naming the scenario, the call, the frame and both values. Guards: #535's scenarios must remap rows in some frame on the merge base, #1732's count `arrangement`'s solves in every frame, so the comparison reads something |
| AC3 `#4217.87990cc5` | #856's AC3 reads the same frames settling and the same pixel hashes as on the merge base | `ac3-settling.test.ts`: #856's AC3 scenario, built with #856's own helpers (the 960 × 540 figure with one 10,000-glyph text, shown, then 180 paced frames with `pixels`, the text changed at frame 60's latch), once on the merge base's `deep-show` and once on the change's: every frame must be settling on both or on neither and draw the same `pixel_hash`, each difference naming the frame. Guard: the merge base draws more than one hash |
| AC4 `#4217.78ee9ad7` | A planted `frames` that makes the node report inside the timed span fails, naming the frame and its `ui_ms` | `ac4-planted.test.ts`: the still board of AC1 under `planted: "frames_reports_nodes_in_ui_ms"`, one run: AC1's per-frame check (`uiFailures`, every frame after the first within 1 ms) must fail, and every failure must read `frame <k> reads ui_ms <x.xxx> ms, over 1 ms …` |

## What the base does, and what each test does there

- AC1 (2) fails at the base for the issue's reason: `ui_ms` is far over 1 ms on the 10,000-rect board (163 to 238 ms on
  the Spark), and its FAIL line names each run's worst frame, that frame's `ui_ms` and the run's load. So the base is today's planted `frames`, and the AC1 check
  names the frame and its `ui_ms` on it.
- AC1 (1) passes at the base: "as today" means `ran` 0 and `allocs` 0 hold now. It is a regression guard; its wrong
  program is a change that moves the report and starts running nodes or allocating per frame.
- AC2 and AC3 pass at the base: there, the change and the merge base are one program, so every frame equals itself. They
  are regression guards whose wrong program is a later change: one that drops the report, takes it only for the nodes
  that ran and gets it wrong, or alters settling or drawing while moving it.
- AC4 fails at the base, because the base refuses the unknown `planted` value `bad_input`. The planted twin is the
  implementer's to add. The base itself can't stand as AC4's lasting wrong program: once the change lands, the merge
  base of a later run no longer reports inside the timed span.

## Readings where the issue leaves a choice

- **"Within 1 ms a frame after the first"** is read as every frame from frame 1 to 59 of a 60-frame call, judged on the
  worst. The issue's own table read frames 10 to 59; the criterion's words say every frame after the first, so the
  test does too. `allocs` 0 is held from frame 10 on, as #387 holds it after its warm-up, since "as today" names
  today's behavior and #387's criterion allows allocations in the warm-up frames.
- **The timing judge.** The issue calls the times readings, each with its load, and gives the limit as drafted; this
  suite judges them as #856's AC3 judges `ui_ms`, by the design's five-run rule, and prints the load of each run. Off
  the reference Mac or under load a run between the limit and its margin is INCONCLUSIVE, never a pass.
- **`remaps` with its reading taken out.** At the base a frame's `remaps` also carries the rows of a motion program's
  sets, each with an `ms` field, a wall-clock reading of that count. `ms` differs between any two runs, so it is left
  out of the comparison; `set`, `step`, `rows` and every other field are compared.
- **"Over #535's and #1732's suites"** is read as every `frames` call those suites make with the documents they make,
  their planted twins' runs included. #535's AC1 also calls `determinism` in the same scenario; that call needs a GPU
  and comes after the `frames` call, so it is left out, which changes nothing the frames before it count.
- **"The merge base's" values** are read live from the merge base's own build on the same machine, not from recorded
  files, since `pixel_hash` differs between platforms (the Mac draws through Metal, Linux through the CPU renderer).
- **Settling is timed by the worker.** In #856's AC3 the first frame after the change is settling until the new run is
  shaped on the render worker, so which frames settle depends on how fast the worker shapes, on either build. The test
  reads the issue's "the same frames settling" literally: a run where the two builds settle at different frames fails,
  naming them. At the base on the Spark, at load 28, only frame 60 settles on both builds. A machine under heavier load
  could make the builds differ with no fault in the change; a redraft may then be asked for.
- **The planted name** `frames_reports_nodes_in_ui_ms` is this job's choice; the issue names none.
- **Not tested:** the issue's Proof table on the change (the implementer shows it in the PR), the 1,000-item row of the
  table, `scheduler_ms`, and #387's budget test's time.
