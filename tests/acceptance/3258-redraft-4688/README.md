# #3258's budget criterion, redrafted blind for #4609's rule

Criterion `#3258.7ba56287`: "Budget, on the reference Mac in the local preflight, compared with the merge base: the
audit of the 280-particle banner over 10 s takes under 1.5 times as long, drafted, and a world with no soft body takes
no longer".

Written blind at an export of `main` at `8bb1ff2e8`, with no `.git`. Nothing was built or run while drafting; only
`node --check` on the two `.mjs` files and on a copy of `scripts/benchmark.mjs` with the twin applied.

## What was read

Issue #3258's body, issue #4609's body and the criterion. In the export: `AGENTS.md`, `docs/technical-design.md`
(How we know version 0 works), `docs/parallel-proof.md` 12a, `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`,
`idleSince`, `fingerprint`), `scripts/loads-lint.mjs`, `scripts/proof-change.mjs` (`spans`), `scripts/wait-ratchet.mjs`
(its header), `benchmarks/physics.mjs` (how release `deep-physics` is built and timed, the banner lab and the 200-box
stress world), `packs/examples/labs/banner.json`, `crates/deep-physics-rapier` (`main.rs`, `runner/audit.rs`,
`runner/through.rs`, the audit call's shape), the head of `crates/deep-canvas-physics/src/through.rs`, and for
conventions `tests/acceptance/4291-redraft-4609` (a deep-physics audit budget against a merge base),
`tests/acceptance/191/helpers.ts` (`mergeBasePhysics`: a `git archive` export of the base built in its own target),
`tests/acceptance/1832/README.md` (the line form) and `tests/acceptance/1432/budgets.test.mjs` (node:test skips).
Nothing is imported from another suite.

## Run

```sh
node --test tests/acceptance/3258-redraft-4688/budget.test.mjs
```

macOS, with git, cargo and a full clone (the merge base is found in history). `lane.json` runs it alone, timed.

## Tests

| Test | What it shows |
|---|---|
| `#3258.7ba56287 the audit of #524's 280-particle banner over 10 s takes under 1.5 times as long as the merge base's, judged on each run's idle cores with the load pinned above the cores` | `{call: 'audit', scene: packs/examples/labs/banner.json, world: 'lab', steps: 1200}` (1,200 steps at 120 Hz is 10 s; the lab's 28 × 10 cloth is 280 particles, checked) on this build's release `deep-physics` over the merge base's, limit 1.5 |
| `#3258.7ba56287 the audit of a world with no soft body over 10 s takes no longer than the merge base's, within 2%, judged on each run's idle cores with the load pinned above the cores` | the same audit, 1,200 steps, of 200 dynamic 0.5 m boxes in a 5 × 8 × 5 stack on a static floor (the stress world of `benchmarks/physics.mjs`, with gravity), limit 1.02 |

Before timing, each test runs both binaries once and checks that this build's audit gives the `through` reading and the
merge base's doesn't, so the comparison is between the audit with and without #3258's reading.

## How it is timed and judged

- **Builds.** `cargo build --locked --release -p deep-physics-rapier --bin deep-physics` here (honouring
  `CARGO_TARGET_DIR`), and the same in a `git archive` export of the merge base under
  `$TMPDIR/deepbuild-acceptance-3258-redraft-4688-base/<sha12>/` with its own `target/`, kept for later runs as #191's
  helper does. The export lies outside the checkout: cargo merges every `.cargo/config.toml` above the folder it builds
  in, and this checkout's own `[patch]` table, laid over the merge base's, made the base's `--locked` build fail its lock
  file (the reference Mac's first run, exit 101). A folder above the export holding a `.cargo/config.toml` other than
  `$CARGO_HOME`'s is BLOCKED, named.
  Both with an empty `RUSTC_WRAPPER`, as `benchmark.mjs` builds budgets. No debug build is timed. Both binaries are
  copied to a temporary folder before timing.
- **The merge base.** The issue names no commit, and the change is on main, where `git merge-base` with main is the
  change itself. So the merge base is the parent of the oldest commit in this checkout's history that adds
  `crates/deep-canvas-physics/src/through.rs`, the module of the reading #3258 brings; a base that already holds the file
  is BLOCKED, and so is a history with no such commit. If #3258's branch changed the audit before that commit, that part
  sits in the base: a reading, said here plainly.
- **A run.** One run is four audits, alternated so neither side always runs first (base, change, change, base; then
  change, base, base, change), each a fresh process timed by its wall; the run's value is the change's summed time over
  the base's. A 10 s audit of either world takes far over 100 ms, so each run is well over the 100 ms `idleSince` needs.
- **Judge.** One warm-up run, then five. `idleMark()` before each run, `idleSince(mark)` after it, the load before and
  after; `judgeLimit({ limit, runs, fingerprint: fingerprint(), loads, idle })` from `scripts/benchmark.mjs`, imported.
- **The load is pinned.** Before `scripts/benchmark.mjs` is imported, the test process sets `os.loadavg` to answer
  `2 × cores + 1` and calls `syncBuiltinESMExports()`, so every load the judge could read (the `loads` given, and any
  `loadavg()` inside `benchmark.mjs`) is above the cores, while `os.cpus()` stays real. The machine's own load is printed
  beside it as a reading.
- **Verdicts.** FAIL fails. Whether this machine can judge is asked of `judgeLimit` itself: a second call with five
  runs of 0 against 1, the real fingerprint, the real `idle` and loads of 0. If it reads PASS and every run's `idle` is
  1000 or more, the machine is a fit reference Mac with a core idle over every run, and then any verdict but PASS fails
  the test. Otherwise a verdict that isn't PASS is a skip whose message starts `INCONCLUSIVE`.

## Readings where the issue leaves a choice

- "Takes no longer" is read as within 2% (limit 1.02): the code path is the same for a world with no soft body, so the
  ratio sits at 1 with the machine's noise, and a limit of exactly 1 would straddle it on every run. 2% is the floor the
  repo reads as no change (`judgeInstructions`' `FLOOR`, and #4291's "within 2%"). Under #4609's rule a straddle on a fit
  Mac fails the test, so a noisy machine can still fail this half; that is the brief's rule, kept.
- "A world with no soft body" is the 200-box stack, since the criterion names none; it has contacts every step, so the
  audit's other readings are exercised.
- "The audit of the banner over 10 s" is the whole `deep-physics` process answering one audit call of 1,200 steps; the
  process start is a few ms of a run of a second or more.

## Wrong program

`twins/decides-by-load/lines.json` (twin of `#3258.7ba56287` in `twins.json`) replaces the three lines of `judgeLimit`
that read `idle` with three that call a run loaded when its load at start or end is at or above `cpus().length`, and
read `idle` not at all. With the load pinned above the cores, every verdict it gives is INCONCLUSIVE, and the probe
(loads of 0) still reads PASS on a fit Mac, so on a fit reference Mac with a core idle over every run each test fails at
`assert.equal(verdict.status, 'PASS', ...)`. Off such a machine both judges skip, as INCONCLUSIVE.

## Wall time

Two release builds of `deep-physics` (the merge base's cold the first time, in its own target: several minutes each on
a reference Mac), then about 26 audits per test of one to a few seconds each. Expected about 10 to 14 minutes cold and 2
to 3 minutes with both builds warm. Not measured: nothing was run.

## Not covered

- "in the local preflight": the test runs where the lanes run it; it does not run inside `preflight.mjs` or the
  budget window.
- Each budget is only proven on a fit reference Mac; elsewhere it skips as INCONCLUSIVE.
