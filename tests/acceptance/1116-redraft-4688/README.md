# Blind redraft of #1116's acceptance tests, under #1874 and #4609 (4688)

Written blind at the base `2c6e26588` from #1116's body, as #1874 and #4609 leave it. The implementer doesn't edit these
tests; a dispute goes to a blind redraft.

## What I read

- Issues #1116, #1874 and #4609, as saved for this job.
- `docs/parallel-proof.md`: section 6 (Scheduling: the drain, a window joins the line when due, a test's own table) and
  section 12a's rows; `docs/technical-design.md` for the rule #4609 changes.
- At the base, for surfaces only: `scripts/throttle.mjs` (the CLI, `window`, `acquire`, `grantable`, `blockers`,
  `idleOver`, `due`, the log's `window-open`, `window-close`, `aside` entries, `DEEP_THROTTLE_TABLE`),
  `scripts/budget-window.mjs` (the mark, `sides`, `measured`, `judged`, `issuesOf`, `unticked`, `close`, `miss`, the
  records), `scripts/benchmark.mjs` (`measure`, `measureOnce`, `judgeTask`, `compare`, `prepareCopy`, `warm`,
  `validateBudgets`), `scripts/budget-tasks.mjs`, `scripts/lanes.mjs` (`writeRecord`, `worst`), and the load-time imports
  of `lanes.mjs` and `affected.mjs`.
- `tests/acceptance/4609/` (its counters preload, its throttle sandbox), `tests/acceptance/1832/README.md` (the twin
  line form), and `tests/acceptance/1874/` for how a window was run over a fixture checkout. That suite imports
  `tests/acceptance/1116/helpers.mjs`; I did not open it or any other test of #1116. Every helper here is written here.

## Run

```sh
node --test tests/acceptance/1116-redraft-4688/drain.test.mjs
node --test tests/acceptance/1116-redraft-4688/measure.test.mjs
node --test tests/acceptance/1116-redraft-4688/scope.test.mjs
```

macOS (the window runs on a reference Mac). Node 24. Each file plays one scene once and its tests read it. `lane.json`
runs the folder alone and marks the files timed: every window times 42 samples a commit.

## The surface

- **A fixture checkout per file.** A bare `origin.git`, a work clone the test commits and merges in, and a checkout
  cloned from it holding a copy of this tree's `scripts/` (copied at run time, so a laid twin is what runs). The
  window is `node <checkout>/scripts/throttle.mjs window --wait <min>`, a real child process; it runs the checkout's
  `budget-window.mjs`, which fetches `origin main` and archives each commit's tree. `affected.mjs` can't load there (no
  `typescript`), so the window runs every task, as it says it does then.
- **The fixture.** `bench.mjs` waits 150 ms and appends `<ms> start` / `<ms> end` to `$SAMPLES_1116` when set; the one
  task of `benchmarks/budgets.json` is `["node", "bench.mjs"]`, margin 0.3, no limits (so no fingerprint decides), and
  `criteria` naming each fixture issue's budget criterion by its ID (#1874). A planted 2× regression is a commit whose
  bench waits 300 ms.
- **Each process's environment.** `HOME`, `TMPDIR` and `XDG_CACHE_HOME` in the test's temporary folder,
  `DEEP_THROTTLE_TABLE` an isolated table there, every `DEEP_*`, `GIT_*`, `GH_*`, `CARGO_*` and `NODE_OPTIONS` of the
  caller dropped.
- **Boundaries stood in for.** `stand-ins/counters.mjs`, loaded in every node child by `NODE_OPTIONS=--import`, pins
  the kernel: `os.cpus()` answers 8 cores whose ticks are idle for `PLANT_1116_IDLE` of them, ticking with the clock,
  and `os.loadavg()` answers `PLANT_1116_LOAD`. Quiet is 6 of 8 idle at load 1; busy is 2 of 8 idle at load 1; idle
  under load is 6 of 8 idle at load 16. `gh` on `PATH` is `stand-ins/gh.mjs`, which keeps each issue as a file and logs
  every call. `npm` (exit 0) and `cargo` (exit 101) on `PATH` stand in for the fixture's packages and crates, which it
  has none of, so `prepareCopy` and `warm` run through.
- **What is read.** The window's exit status and output; the throttle log (`window-open`, `window-close` by the
  window's pid); the bench's sample marks; each request's command marks; the records
  `~/.deepbuild/lanes/<tree>-budget-window-<commit>.json` (`commit`, `base`, the task's row `state` and `sides`); the
  mark `~/.deepbuild/budget-window/mark`; the stand-in issues' state and the `gh` calls.

## Tests

| Test | File | Criterion | Asserts |
|---|---|---|---|
| `#1116.8a08ae16 a window drains every slot before its first sample and reopens after its last` | `drain.test.mjs` | AC1 | A build and a test grant held 12 s end before the window's first sample; a build asked while it drains and one asked inside it both start, and only after its last sample. The window asks at load 16 on 8 cores with 6 idle and must open |
| `#1116.96a59f57 an agent's build requested during a window starts within a minute of the window ending` | `drain.test.mjs` | AC5 | A build asked between `window-open` and `window-close`, with a 3 s wait of its own, starts after the close and within 60 s of it |
| `#1116.8e06730a three commits merged between windows get three records, each against its own merge base` | `measure.test.mjs` | AC2 | Three merges (cut from the mark, from the mark again, and from the first merge) get exactly three records, each naming its commit, its `base` the commit it was cut from, and both sides measured |
| `#1116.dead61b9 a planted 2× regression in one of them leaves only that issue open, naming that commit` | `measure.test.mjs` | AC3 | The slower commit's row FAILs, the other two PASS; its issue stays OPEN, the other two CLOSED; a `gh` call about that issue names the commit; no filed regression names the other two |
| `#1116.5aa02a5a a commit merged during a window is measured in the next one` | `measure.test.mjs` | AC4 | A merge pushed after the window's first sample and before its close has no record from it; the next window records it against its own merge base |
| `#1116 scope: a window whose timed request gets no grant because under half the cores are idle measures nothing, reopens, and leaves its commit open for the next window` | `scope.test.mjs` | Scope | 2 of 8 idle at load 1: exit 3 `INCONCLUSIVE no grant`, no `window-open`, no sample, no record, mark unmoved, issues open; a build asked next starts; the next quiet window measures both commits |
| `#1116 scope: a pass closes the commit's issue only when its other criteria are already proven` | `scope.test.mjs` | Scope | Both commits PASS; the issue with an unticked, unproven other criterion stays OPEN; the one whose others are ticked CLOSES |

## Twins (`twins.json`, line form)

| Twin | File | Wrong program | Fails |
|---|---|---|---|
| `waits-on-load` | `scripts/throttle.mjs` | The top-level timed request waits for a load below the cores instead of half the cores idle (#4609's rule reversed) | AC1, AC5: the window at load 16 with 6 of 8 idle never opens (exit 3). Also the busy scope test: at load 1 with 2 of 8 idle it opens |
| `window-no-drain` | `scripts/throttle.mjs` | A window counts no held grant in its way | AC1: it samples while the 12 s grants still run |
| `builds-in-window` | `scripts/throttle.mjs` | An open window doesn't hold new builds | AC1, AC5: the builds start inside the window |
| `wait-runs-in-window` | `scripts/throttle.mjs` | A build's wait runs down while a window is open | AC5: the 3 s build times out inside the window and never starts |
| `shared-base` | `scripts/budget-window.mjs` | Every commit is measured against the window's mark, one shared base | AC2: the third merge's `base` is the mark; AC3: that commit, already slower at its own base, FAILs against the mark and its issue stays open |
| `no-follow-up` | `scripts/budget-window.mjs` | A miss files and says nothing | AC3: no call names the slower commit |
| `mark-at-tip` | `scripts/budget-window.mjs` | The window marks main's tip as fetched at its end | AC4: the merge pushed during it is never measured |

Every `find` line was checked against the base file by reading it: each matches exactly once.

## Readings where the issue leaves a choice

- "Every slot": a build and a test grant are held; a bay pair is not.
- "First sample" and "last sample": the bench's first start and last end mark across the window.
- "Starts within a minute of the window ending": after the log's `window-close` and within 60 s of it. The build's
  3 s wait is a test knob: shorter than the window, so only a wait the window holds still lets it start.
- "Naming that commit": a `gh issue create` or `gh issue comment` call that holds the commit's full SHA and the
  issue's number.
- "Its other criteria already proven": ticked in the body. A trace record that proves one is not exercised.
- The regression doubles the bench's own wait (150 to 300 ms); the whole run, with node's start, grows by less than
  2×, still well past the 30% margin.

## Not proven here

- I ran nothing: this job ran no test, script or `tsc` on the machine (a timed run was in progress). The suite has not
  been run on the base or under any twin; the parent runs it. If a test fails on the base, it needs a
  `BASE-FAILURE.txt` with the output.
- The PASS rows rest on the instructions judge reading the two sides of a `node` bench as within 2%, and on the
  count library loading into `node`; on a host where it doesn't, those rows read INCONCLUSIVE and AC3, AC4 and the
  pass scope test fail for that reason.
- The schedule ("a few times a day"), 20 samples a side as a number, the follow-up issue's labels, and the guard
  regex with its signed tag (Scope's last line) are not tested.
- The real reference Mac's fingerprint and limits: the task has no limits, so no limit is judged.
- Linux.
