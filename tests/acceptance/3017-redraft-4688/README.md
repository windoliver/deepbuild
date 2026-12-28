# #3017's timing criterion, redrafted blind for #4688: the visible table's added time, judged on idle cores

Written blind from issue #3017's body, issue #4609's body (the rule a timing judge follows now) and the design, at an
export of `main` at `8bb1ff2e8`. The issue's own test folders were not read. The implementing agent doesn't edit these
files; a dispute goes to a blind redraft (design: Dogfooding).

The criterion, `#3017.c9b75e03`:

> The table adds under 5 ms to a render-back at 1936 × 1584 on the reference Mac (drafted). A reading taken while
> another GPU job holds a lease reads INCONCLUSIVE, never a number

## What was read

- Issue #3017 (scope, criteria, proof) and issue #4609 (a run is loaded when its `idle` is under one core, whatever the
  load reads; `judgeLimit` takes `idle` beside `loads`).
- `AGENTS.md`, `GLOSSARY.md`, `docs/technical-design.md` (How we know version 0 works, Dogfooding, Wrong programs,
  Failing on an assertion, Criteria to tests, Lease), `docs/parallel-proof.md` (12a and the lane reasons).
- `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`, `idleSince`, `fingerprint`, `references`: imported, not copied),
  `scripts/loads-lint.mjs`, `benchmarks/canvas.mjs` (how a release `deep-show` is built and driven).
- `crates/deep-show/src`: `main.rs` (the `render_back` call and the scenario's `planted`), `ask.rs`, `probe.rs` and
  `scene3d/degradations.rs` (a 3D render-back, which takes the GPU lease shared), `over3d.rs` (`shown3d`),
  `scene3d.rs` (`Shown`, `Targets::shown`, the planted `visible_table_as_boxes`), `kit/lease.rs` (the machine's GPU
  lease: the hub's `lease.gpu` table when a hub answers, else `~/.cache/deepbuild-gpu/lease`);
  `packages/hub/src/heavy.ts` (`gpu`, a timing reading's lease is exclusive) and `server.ts` (the `cli` hello).
- Suites for conventions only: `tests/acceptance/1401/helpers.ts` (scenario and scene shapes), `1729/helpers.ts`,
  `2516/README.md` (a GPU reading under the lease file), `4291-redraft-4609/`, `4609/`, `1015-redraft-4644a/`,
  `1832/README.md` (the line form of a twin).

## Run it

```sh
node --test tests/acceptance/3017-redraft-4688/budget.test.mjs
```

The test builds `cargo build --locked --release -p deep-show --bin deep-show` itself (bounded at 14 minutes) and copies
the binary out of `target/release` before timing it. It belongs on the one-at-a-time line (`lane.json`, `alone`,
reason `timing`). Off macOS it skips `INCONCLUSIVE` before building: render-back draws a 3D frame on Metal.

## The test

| File | Test |
|---|---|
| `budget.test.mjs` | `#3017.c9b75e03 the visible table adds under 5 ms to a render-back at 1936 x 1584, judged on five runs after a warm-up, and a reading taken while another GPU job holds the GPU lease reads INCONCLUSIVE, never a number` |

`reading.mjs` holds the helpers: the build, the scene, the GPU lease and the reading.

**Expected values.** The limit is 5 ms a render-back at 1936 × 1584, judged by `judgeLimit` on five runs after one
warm-up run. A reading while another live process holds the machine's GPU lease returns status `INCONCLUSIVE`, its
reason naming that process, no `runs` and no render-back started.

**What it does.**

1. Pins the one-minute load: before `scripts/benchmark.mjs` is imported, `os.loadavg` answers 4 × cores + 8 and
   `module.syncBuiltinESMExports()` carries it into the judge's own `import { loadavg } from 'node:os'`. `os.cpus()`
   stays real, so `idleSince` reads the kernel's per-core counters. Every `loads` reading the test gives is that
   pinned load. A judge that decides by the load reads every run loaded; one that decides by `idle` doesn't.
2. Builds the release `deep-show`.
3. Another GPU job: a node process the test starts writes nothing but stays alive, and its PID is written into
   `<temporary HOME>/.cache/deepbuild-gpu/lease`, as deep-show's own file lease holds it. A reading with that HOME
   must read `INCONCLUSIVE`, name the process, give no number and start no render-back; the process still holds the
   file afterwards. It is stopped by its own handle.
4. The reading on this machine: it takes the machine's GPU lease exclusive, as a timing reading does (`lease.gpu` on
   the hub that `~/.deepbuild` names, as `kit/lease.rs` finds it; with no hub answering, the file
   `~/.cache/deepbuild-gpu/lease`, created new with the test's PID). If another job holds it, or the hub puts the
   reading in line, the reading is `INCONCLUSIVE` with no number and the test skips. After each run it checks the
   lease is still its own; if not, `INCONCLUSIVE`. The `deep-show` children run with a temporary HOME, so they find no
   hub and take a lease file of their own that nothing else uses: they never queue behind the reading's own lease.
5. One warm-up run and five. A run is two `deep-show run` processes, one after the other, the order swapped each run:
   20 `render_back` calls at 1936 × 1584 of a 1,000-box scene (a 40 × 25 grid, about a quarter of it behind a wall,
   so the table has hidden items and a cut), once as shipped and once with the scenario's `planted:
   "visible_table_as_boxes"`. Each run's number is (wall with the table − wall planted) / 20 ms, floored at 0.
   `idleMark()` is taken before the pair and `idleSince(mark)` after it; the pinned load before and after.
6. Every reply is checked: presented, a 1936 × 1584 snapshot, a `visible` table; with the table every row has `px` and
   `hidden` is a list; planted, no row has `px`.
7. `judgeLimit({ limit: 5, runs, fingerprint, loads, idle })`. FAIL fails; BLOCKED fails; PASS passes. INCONCLUSIVE
   fails at `assert.notEqual(verdict.status, 'INCONCLUSIVE', …)` when the machine is fit and every run left at least
   1,000 thousandths of a core idle; otherwise it skips with a message starting `INCONCLUSIVE`. "Fit" is asked of the
   judge itself: a second `judgeLimit` call on the same fingerprint with five runs of 0 against a limit of 1, `loads`
   of 0 and `idle` of 1000 each, which can read INCONCLUSIVE only for the machine.

Every run spans two processes of 20 render-backs at 3 MP each, so it lasts seconds, far over the 100 ms `idleSince`
needs. The whole test: the build (seconds when `target/release` is warm, several minutes cold; capped at 14) plus six
runs of about 3 to 8 s each, so about a minute past the build.

## Wrong program

`twins/decides-by-load/lines.json` (named for `#3017.c9b75e03` in `twins.json`) edits `scripts/benchmark.mjs` so
`judgeLimit` calls a run loaded when its one-minute load at start or end is at or above the core count, and ignores
`idle`. Its `find` is the three lines that read `idle`, matched once in the export; applied to a copy, the file passes
`node --check`. Under it, with the load pinned above the cores, every run reads loaded and the verdict INCONCLUSIVE.
On a fit reference Mac whose runs each left a core idle, the test then fails at its own assertion on the verdict. The
fitness question passes `loads` of 0, so the twin answers it as the honest judge does.

## Readings where the issue leaves a choice

- **"Adds" is measured against the merge base's table inside the same binary.** The baseline is the scenario's
  `planted: "visible_table_as_boxes"`, which `crates/deep-show/src/scene3d.rs` documents as the merge base's table:
  rows from boxes alone, read from no ID pass. It skips exactly what the change added to a render-back (reading the
  object-ID target back and counting it) and keeps everything else, including the draw. No merge-base checkout is
  built: the issue is merged, so on `main` a `git merge-base` reading would compare main with itself. If the owner
  wants a reading against the pre-#3017 commit instead, that is a build of that commit's `deep-show` beside this one.
- **A run's number is an average over 20 render-backs in one process**, from two process walls, so process start and
  the scene's evaluation are paid on both sides and cancel. A negative difference is read as 0 ms, since `judgeLimit`
  refuses a negative run.
- **The scene.** The criterion names only the size. 1,000 boxes, a quarter hidden, makes the table do all it does: px
  counts over the full frame, hidden items and a cut past 200 rows.
- **"Another GPU job holds a lease."** The machine's GPU lease as `deep-show` takes it: the hub's table when a hub
  answers, else the lease file. The reading takes it exclusive, as `packages/hub/src/heavy.ts` says a timing reading
  does, and treats a place in line as another job's lease. A GPU job that takes neither (an app drawing on the GPU, a
  `deep-gpu` run) isn't seen.

## What isn't covered

- The second sentence is proven on this suite's own reading: no tool in the repo takes this reading, so the test's
  reading procedure is the thing that reads INCONCLUSIVE. The planted job holds the lease file; the hub's table path
  is exercised only when a hub runs on the machine, and its "in line" answer is not planted here.
- Off a fit reference Mac, or with a run under one core idle, the budget reads INCONCLUSIVE and skips: no number is a
  result there.
