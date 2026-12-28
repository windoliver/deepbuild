# Blind redraft for #4688 of #210's budget criterion

Tests for one criterion of issue #210, `#210.91594eec`:

> Budgets, on the reference Mac in the local preflight, compared with the merge base: a port delivers a step's entries
> within 2 ms of the step (p99), an each reading of 16 values adds under 0.05 ms a step, and a piece with no port and
> only latest readings gains no work per frame

written blind at main `98d8c9d0e` under the timing rule of #4609: every budget is judged by `judgeLimit` in
`scripts/benchmark.mjs` on five runs after a warm-up, each with its one-minute load and the cores it left idle.

## What was read

- Issue #210's body, issue #4609's body and the criterion's text with its ID.
- `docs/technical-design.md`: How we know version 0 works (Wrong programs, Dogfooding, Criteria to tests), the
  Extension API's `deep.registerPort` lines. `docs/parallel-proof.md` 12a. `AGENTS.md`, `GLOSSARY.md`.
- Source, for surfaces only: `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`, `idleSince`, `fingerprint`),
  `crates/deep-show/src/ports.rs` and the calls it answers (`connect`, `port`, `play`, `input`, `install`,
  `transport`), `crates/deep-show/tests/logic_canvas.rs` (the scenario shape with a clock and a display, and its
  `COUNTER` logic program, copied here as bytes), `crates/deep-logic` (`bake`, track entries, sources' shape and
  delivery), and the suites `tests/acceptance/533`, `1830-redraft-4609`, `1873-redraft-4689` and `1832`'s README (the
  line form) for conventions. Nothing of #210's own test folders was read.

## Run

```sh
npx vitest run tests/acceptance/210-redraft-4688
npx tsc -p tests/acceptance/210-redraft-4688 --noEmit
```

macOS or Linux, offline, with cargo. `beforeAll` builds `deep-logic` in release (`cargo build --locked --release
--bin deep-logic`) and `deep-show` in debug (`cargo build --locked --bin deep-show`), honoring `CARGO_TARGET_DIR`, and
copies both out to a temporary folder that is deleted at the end. `lane.json` runs the file alone: it times work on
the machine's cores. On a warm target the folder takes a few minutes; every build and run has its own bound.

## The load is pinned, the idle cores are real

`helpers.ts`, before it imports `scripts/benchmark.mjs`, replaces `os.loadavg` with a reading of the core count plus
7.25 and calls `module.syncBuiltinESMExports()`, so in the vitest worker that judges, the one-minute load reads above
the cores. `os.cpus()` is left alone, so `idleMark()` and `idleSince()` read the kernel's real per-core ticks. Every
run's `loads` (the pinned reading at its start and end) and `idle` (`idleSince` over the run) go to `judgeLimit`.

## Verdicts

- FAIL fails the test.
- PASS passes.
- INCONCLUSIVE: the test asks the judge whether this machine can judge at all, with a probe of five zero runs, a load of
  0 and a full core idle each, on the same fingerprint. If the probe reads PASS (a fit reference Mac) and every one of
  the five runs left 1000 thousandths of a core or more idle, the INCONCLUSIVE can only have come from the load, and the
  test fails at its `expect`. Otherwise it skips with a message starting `INCONCLUSIVE`.

Each run is sized to last well over 100 ms: the warm-up is timed, and each run repeats the measured work (live plays,
or pairs of bakes) until it reaches about 0.6 s (live plays) or 1.5 s (bakes).

## Tests

All three in `budgets.test.ts` carry `#210.91594eec`.

| Test | Measured | Limit |
|---|---|---|
| a port delivers each step's entries within 2 ms of the step (p99) | The port fixture (a 60 Hz logic item reading the `notes` press control, a port `keys` to the plug-in `synth` listing `notes`; the plug-in installed with a port that takes `notes`) played live in deep-show for 10 s: your click plays it, a second click's serial Connects the port, 200 presses of `notes` 50 ms apart, then `port`. Each Out the plug-in received carries the step's `notes` entries and its `delay_ns`, the time from its step to its handoff. A run's value is the 99th percentile of every Out's `delay_ns` over the run's plays, in ms. Checked first: the play starts, the port opens, at least 198 Outs arrive, each with entries of `notes` only. | 2 ms |
| an each reading of 16 values adds under 0.05 ms a step | Release `deep-logic` bakes of 6,000 steps of one item, the source `feed` a scalar with delivery `each`, `max_per_step` 16, and 16 values on the track every step: once with the item reading `reading:feed`, once with the same piece and track and the item reading nothing (its program is the counter with the load of its first read replaced by a zero, since an item with no reads has the step's seed at the start of its read region). Pairs alternate which runs first. A run's value is (time read − time unread) / (pairs × 6,000) in ms, at least 0. Checked first: the reading item counts every value (16 a step, its counts summed in `presses`, between 16 × 5,999 and 16 × 6,000), the other none. | 0.05 ms a step |
| a piece with no port and only latest readings gains no work per frame | First, a count: the fixture without its port played live for 10 s with the same presses reports `port_work` 0 over the whole play in `transport`, with frames and steps drawn. Then a time: release bakes of 6,000 steps, the source `feed` with delivery `latest` and one value a step, the item reading it against the same bake with it unread. A run's value is time read / time unread. Checked first: the latest reading holds one value a step, the unread item none. | 1.10 (ratio) |

## Readings where the issue leaves a choice

- "Compared with the merge base": this lane can build only the change, so the comparison with the merge base is the
  budget window's (parallel proof 12a). Here each budget is judged on the change as an absolute limit (2 ms, 0.05 ms)
  or, for "gains no work", against the same program on the same piece with the reading left unread.
- "Within 2 ms of the step": read as the `delay_ns` deep-show reports for each Out, from the end of its step's run to
  its handoff to the plug-in. deep-show plays on a scenario clock, so no wall-clock gap between a step's time and the
  handoff exists to read from outside; this test relies on that field being the implementation's own measurement.
- "Adds ... a step": the cost of the item reading the 16 values, against the same values recorded on the track and not
  read; recording the values is the source's arrival, not the step.
- "Gains no work per frame": no port means no port work in any frame (`transport.port_work` 0, a count); only latest
  readings means a latest read costs no more than 10% over the same bake with the value unread. 10% is this draft's
  tolerance, not the issue's.
- `deep-show` is timed as a debug build: the only measured value there is the per-Out `delay_ns`, whose limit is far
  above a debug build's message handoff; `deep-logic` is timed as a release build.

## Wrong program

`twins/decides-by-load/lines.json` edits `judgeLimit` in `scripts/benchmark.mjs` so a run is loaded when its
one-minute load at start or end is at or above the core count, and its `idle` is ignored. With the load pinned above
the cores, that judge reads INCONCLUSIVE on every run; on a fit reference Mac with a core or more idle over each run,
each tagged test fails at its verdict `expect`. `twins.json` maps `#210.91594eec` to it.

## What this does not cover

- No run against the merge base (see above).
- The 2 ms is read from deep-show's own `delay_ns`, not timed from outside the process.
- The latest-readings half is timed in `deep-logic` bakes, not in deep-show frames: a document in deep-show declares no
  reading sources this draft could find, so a live play with readings could not be set up.
- Nothing here was run when it was written: no build, no test.
