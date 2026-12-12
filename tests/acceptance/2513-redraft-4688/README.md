# #2513's second criterion, blind redraft for #4609 (#4688): the readings' added time, judged on each run's idle cores

Written blind at the export of `main` at `8bb1ff2e8`, from issue #2513, issue #4609 (the rule a timing judge follows
now) and the design. No implementation of #2513 was read as a source of expected values, and no earlier draft of this
criterion's tests was read (they were removed from the export).

## What was read

- Issue #2513 (Scope, Fields, the three criteria, Proof) and issue #4609 (a run is loaded by the cores it left idle, not
  the one-minute load).
- `docs/technical-design.md` ("How we know version 0 works": Dogfooding, Wrong programs, "Failing on an assertion",
  Criteria to tests), `docs/parallel-proof.md` (12a: no result from a timed debug build), `AGENTS.md`, `GLOSSARY.md`.
- For surfaces and conventions only: `scripts/benchmark.mjs` (`fingerprint`, `idleMark`, `idleSince`, `judgeLimit`),
  `scripts/loads-lint.mjs`, `benchmarks/canvas.mjs` (the release build), `crates/deep-canvas/src/camera.rs` (`fit`:
  `keep`, `pad`, `fill`), `crates/deep-show/src/hub.rs` and `pixels.rs` (the snapshot entry's `light`),
  `crates/deep-canvas-loop/src/exposure.rs` (`kept_drawn`: no readings when the kept subject draws no px), and the
  suites `1939/` (its readings-budget test and fixtures), `1832/` (the line form), `3537/` and `236-redraft-2956/`
  (`twins.json` and line twins of `scripts/benchmark.mjs`), `3551/` (the pinned load),
  `4291-redraft-4609/` and `4291-redraft2-merge-base/` (`idleMark`/`idleSince` per run).

## Run it

```sh
npx vitest run tests/acceptance/2513-redraft-4688/
npx tsc -p tests/acceptance/2513-redraft-4688 --noEmit
```

The file builds `deep-show` for release itself (`cargo build --locked --release -p deep-show --bin deep-show`, as
`benchmarks/canvas.mjs` builds it; `CARGO_TARGET_DIR` honored) and copies `target/release/deep-show` into a temporary
folder it deletes. It is timed, so `lane.json` runs it alone.

## Criterion to test

| ID | Test (in `budget.test.ts`) | Expected value |
|---|---|---|
| `#2513.ea6f22ea` | `#2513.ea6f22ea with the frame-filling subject, the readings add under 20 ms to a render-back at 1936 × 1584, on against off in one release deep-show, judged by judgeLimit on each run's idle cores` | each run's added time under 20 ms, PASS from `judgeLimit({limit: 20, …})` on a reference Mac |

What the test does, in order:

1. Off macOS: skip, `INCONCLUSIVE: …` (a 3D render-back draws on Metal; the budget is the reference Mac's).
2. Pins the one-minute load (below), then asks the judge whether this machine can judge at all: `judgeLimit` on five
   zero runs with `loads` of 0 and every core idle in `idle`. Anything but PASS is the fingerprint (not a reference Mac,
   not on mains, Low Power Mode, thermal state): skip, `INCONCLUSIVE: …`, before anything is built.
3. Builds the release binary (a build failure fails the test) and keeps one `deep-show run` process open.
4. Structure: the "on" render-back (the subject kept) and the "off" one (an invisible stand-in kept) each return one
   snapshot of 1936 × 1584 px; on carries `light` (clipped, crushed, key_ev), off none; both have the same SHA-256, so
   they differ by the readings alone.
5. Timing: one warm-up run and five runs. A run is 20 rounds of on and off render-backs, alternating which goes first;
   its value is median(on) − median(off) wall time, a negative one read as 0. `idleMark()` before each run and
   `idleSince(mark)` after it give `idle`; the (pinned) one-minute load at each run's start and end gives `loads`.
6. `judgeLimit({limit: 20, runs, fingerprint, loads, idle})`: FAIL fails. PASS passes. Anything else, with every run's
   `idle` >= 1000, fails at `expect(v.status).toBe('PASS')` (the machine was fit, so the judge read the load). Anything
   else with a run under one core idle or unread is a skip, `INCONCLUSIVE: …`.

The test prints its judge line as `PROOF #2513 …`, with the runs, each run's idle cores, the pinned load and the
kernel's own load beside it.

## Idle over 100 ms

Each run's idle reading spans the whole run: 40 render-backs at 1936 × 1584 through a kept-open process, each a GPU
draw, a PNG encode and a write, so each run takes well over a second, far past `idleSince`'s 100 ms floor.

## The pinned load

Inside the test, before `scripts/benchmark.mjs` is imported, `os.loadavg` is replaced to return `4 × cores + 1` and
`module.syncBuiltinESMExports()` is called, so any one-minute load the judge or the test reads is above this machine's
core count. `os.cpus()` is untouched, so `idleMark`/`idleSince` read the kernel's real per-core ticks. The `loads` the
test hands the judge are read through that pinned `os.loadavg`. A judge that decides by the load reads every run
loaded; one that decides by `idle` doesn't. The kernel's real load is kept only for the printed line.

## Wrong program

`twins/decides-by-load/lines.json` edits `judgeLimit` in `scripts/benchmark.mjs`: its three lines that call a run
loaded by `idle` are replaced by three that call it loaded when its load at start or end is at or above `cpus().length`,
ignoring `idle`. Under it, on a fit reference Mac with a core or more idle over every run, the pinned load makes the
verdict INCONCLUSIVE, and the test fails at `expect(v.status, …).toBe('PASS')`. (The fitness question in step 2 gives
loads of 0, so the twin answers it as the real judge does.)

## Readings where the issue leaves a choice

- **"With that subject"** is criterion 1's: the kept subject framed to fill the frame's height, `fit: {keep, fill: 1,
  pad: 0}`. Here a 0.2 m unlit cube of linear grey 0.18 at (0, 1, 0), under a black sky, a perspective camera 40° wide,
  level, from +Z, exposure EV100 −log2 1.2 (scale 1). The document's size and the render-back's are 1936 × 1584.
- **"The readings add"** is on against off in one process, as #1939's suite read the same phrase: the same picture
  rendered back with readings (the subject kept) and without (a coincident invisible stand-in kept, which frames the
  same and shows no px, so `kept_drawn` gives no readings). The SHA-256 check holds them to one picture.
- **"On the reference Mac"** is the judge's own fingerprint check and five runs after a warm-up on the release build.
- **Budget for the folder:** the release build is bounded at 12 minutes (a warm build takes far less), the timing at
  242 render-backs of roughly 0.05 to 0.15 s, so about 30 s; the test's own bound is 16 minutes, inside the lane's
  20-minute cap. A cold release build of `deep-show` may not fit in 12 minutes on a busy Mac; the test then fails on the
  build, naming cargo's error.

## Not tested here

- Criteria 1 (`deep_show` against `deep_run`, the planted short reduction) and 3 (`1939/`, `1938/machines.test.ts`
  unchanged) are not this redraft's.
- That the readings run as one GPU reduction is not timed apart: the criterion budgets their added wall time only.
