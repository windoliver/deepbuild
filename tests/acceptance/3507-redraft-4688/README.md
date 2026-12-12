# Blind redraft of #3507's criterion 3 under #4609's timing rule

Criterion `#3507.dc916f1d`: "The PR's report gives the count for #3031's every-pass fixture. Past 1.1 a covered pixel,
the change brings it to at most 1.05 there and the geometry pass's p50 over five alternated rounds is no higher than
the merge base's. At 1.1 or under, no pass changes and the report says so"

Written blind from three issue bodies, #3507's, #4609's (the rule a timing judge now follows) and #3031's, and from the
export of `main` at `8bb1ff2e8`, which includes #3507's report (`docs/evidence/3507/`). The job never saw #3507's own
suite.

## What was read

- The issues above. In the export:
  - `docs/technical-design.md` (How we know version 0 works), `AGENTS.md` and `GLOSSARY.md`.
  - `docs/evidence/3507/` (`README.md`, `count.mjs`, `counts.json`: the report) and `docs/spikes/3031/` (README,
    fixtures).
  - `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`, `idleSince`, `fingerprint`, `references`),
    `scripts/loads-lint.mjs` and `scripts/lanes.mjs`.
  - `benchmarks/canvas.mjs` (release builds, `view3d` with `timings`).
  - `crates/deep-show/src/modes.rs` and `scene3d/look.rs` (the `overdraw` mode's row with `shaded` and `covered`, and a
    look named by asset), `crates/deep-scene3d-render/src/diag.rs` and `crates/deep-gpu-layer/src/view3d*`
    (`passes_ms`).
  - For conventions, the suites `3506/`, `3257/`, `1634/`, `427/`, `1719/`, `4609/` and `262-redraft-1830/`, and
    `1832/README.md` (the line form of a twin).

## How to run

```sh
npm ci
npx vitest run tests/acceptance/3507-redraft-4688/
```

Run it on macOS, on a Mac of a reference model (`scripts/benchmark.mjs` `references`), headless. It needs `git` and
`cargo`, and nothing else may hold the GPU lease (`~/.cache/deepbuild-gpu/lease`). The test builds what it reads
itself:

- **This checkout:** `cargo build --locked --release --bin deep-show --bin deep-gpu`, into `target/release/`.
- **The merge base:** its sources are `git archive 8bb1ff2e8`, unpacked once into the temp folder
  (`deep-3507-r4688-base-<commit>`), outside the checkout, so cargo reads the merge base's own `.cargo/config.toml` and
  not this checkout's patches. Its player sets' bytes, which the archive lacks, are laid there from this checkout's git
  objects by the commits its `sets.json` names. The same build runs there, into
  `target/acceptance/3507-redraft-4688/base-target`. If a cargo config other than `CARGO_HOME`'s sits above the temp
  folder, the test is BLOCKED.

No debug binary is timed.

Wall time on a reference Mac with warm build caches is about 8 to 10 minutes: no-op builds, 600 overdraw views at
3456 × 2234 (300 per side, three `deep-show run` processes at a time), and twelve `deep-gpu` runs of 25 frames. Every
child is stopped once 16 minutes have gone, and the test then skips INCONCLUSIVE. With cold caches (two release
workspace builds and a 1 GB archive) the run can take longer than that, so run the builds once first.

## What it asserts

1. **The count, on both sides, as the report counts it.** Each side's `deep-show run` presents #3031's every-pass
   fixture (`docs/spikes/3031/fixtures/every-pass-plus.json`). The fixture names its look,
   `every-pass-plus.look.json`, by asset, from the run's evidence store. The run then asks for the `overdraw` mode at
   each of the 300 frames k ÷ 5 s, at 3456 × 2234, under the GPU lease. The count is the mean over those frames of
   each frame's `shaded` ÷ `covered`, from the mode's `{"id": "frame", "what": "overdraw"}` row. This is the count the
   report defines ("A fixture's count is the mean over its frames of each frame's quotient").
2. **The branch.** If the merge base's count is past 1.1, this checkout's count must be at most 1.05. At 1.1 or
   under, this checkout's count must equal the merge base's within 0.005 a covered pixel: no pass changes.
3. **The geometry pass's time.**
   - Under the GPU lease there is one warm-up round, then five rounds. Each round runs this checkout's and the merge
     base's `deep-gpu run` with one `view3d` of the fixture (25 frames, 5 a second, `timings: true`). The order is
     swapped each round.
   - A side's reading is the median of `passes_ms["scene3d.geometry"]` over frames 6 to 25. A round's run is this
     checkout's reading over the merge base's.
   - When a pass changed, `judgeLimit` judges the five runs against 1. When none changed, the same five runs are
     judged against no limit (Infinity). That call only asks whether this machine can judge now, so the timing rule
     holds on both paths.
4. **The report, where it is and in its own form.**
   - `docs/evidence/3507/README.md` has the line ``Shaded on `every_pass`: <n> a covered pixel``. `<n>` must be within
     0.005 of the count read here, the merge base's or this checkout's.
   - `docs/evidence/3507/counts.json` has `fixtures.every_pass` with `frames` 300 and `a_covered_pixel` within 0.005 of
     `<n>`.
   - The report's `Geometry pass: ...` line must read `unchanged` when the merge base's count is 1.1 or under. When it
     is past 1.1, the line must be there and say something other than `unchanged`.

Expected on the merge base and on a checkout that changes no pass: a count of about 1.025 a covered pixel on both
sides (the report reads 1.0247, from 1.014 to 1.036 in a frame). That takes the "1.1 or under" branch, so the count is
unchanged, the rounds are judged against no limit, and the report says `Geometry pass: unchanged`.

## The timing rule (#4609)

- **Run length.** Each run is a whole round: two `deep-gpu` processes that each open the device and draw 25 frames at
  3456 × 2234. That takes seconds, far past the 100 ms under which `idleSince` reads null.
- **Readings.** `idle` is `idleSince(idleMark())` over each round. `loads` is the one-minute load read at each round's
  start and end.
- **The pinned load.** Before `scripts/benchmark.mjs` is imported, the test sets `os.loadavg` to answer the core count
  plus 8 and calls `syncBuiltinESMExports()`. So every load the judge or the test reads is above the cores, while
  `os.cpus()` stays real and `idle` is the machine's own.
- **Verdicts.**
  - FAIL fails the test.
  - PASS goes on to the report.
  - INCONCLUSIVE fails the test when the machine is fit and every round left a core or more idle, since the judge read
    the load. Fit means a reference model, mains power, Low Power Mode off, thermal state nominal and a macOS build,
    as the judge's own fingerprint checks read them.
  - Any other INCONCLUSIVE skips with a message starting `INCONCLUSIVE`.
  - Off macOS, or on a Mac that isn't fit, the test skips `INCONCLUSIVE` before anything is built.

## Wrong program

`twins/decides-by-load/lines.json` edits `judgeLimit` in `scripts/benchmark.mjs`. Under the twin, a run is loaded when
the load at its start or end is at or above the core count, and `idle` is ignored. With the load pinned above the
cores, every call reads INCONCLUSIVE, so on a fit reference Mac the test fails at its assertion on the verdict.

## Readings where the issue leaves a choice

- **The merge base** is pinned to `8bb1ff2e8`, the `main` this redraft was written on, which holds the count. A merge
  base computed from `origin/main` would equal the change once the change lands.
- **"No higher than the merge base's"** is a limit of 1 on this checkout's p50 over the merge base's, judged five
  rounds at a time by `judgeLimit`. Its own margin decides FAIL.
- **"No pass changes"** is read through the count: at 1.1 or under, the count must stay the merge base's.
- **"The report says so"** is the report's own `Geometry pass:` line.

## What isn't tested here

- Which of the issue's three ways a change took: the report says so (Scope), and no criterion of this set does.
- Pixel hashes (criterion 4), the class fixtures (criterion 2) and the two walls (criterion 1).
- "No pass changes" beyond the count: a change that alters a pass without moving the count would pass step 2.
