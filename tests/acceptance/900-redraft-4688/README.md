# Blind redraft of #900's budget criterion, judged with idle cores (#4609)

Criterion `#900.10b92785`: "Budgets, on the reference Mac in the local preflight, compared with the merge base: ranking
5,000 rows over three columns takes under 1 ms per entry."

Written blind at main `98d8c9d0e` for #4688's redraft of the timing suites. Read: issue #900's body, issue #4609's body,
`docs/technical-design.md` (How we know version 0 works), `docs/parallel-proof.md` section 12a, `AGENTS.md`,
`GLOSSARY.md`, `scripts/benchmark.mjs` (`judgeLimit`, `fingerprint`, `idleMark`, `idleSince`, `references`),
`crates/deep-canvas-marks` (`find.rs`, `data.rs`, `story.rs`, `lib.rs`, `Cargo.toml`), and as conventions
`tests/acceptance/2700` (a probe outside the workspace), `tests/acceptance/1636` and `tests/acceptance/4609`, and
`tests/acceptance/1832/README.md` (the line form). The issue's own tests were not in the export.

## Run

Node 24, macOS (the judge passes only on a reference Mac), cargo on the PATH:

```sh
node --test --test-reporter=spec tests/acceptance/900-redraft-4688/budget.test.mjs
```

The test builds its probe itself, once: `probe/` is laid at `target/acceptance-900-redraft-4688/probe` (its path to
`crates/deep-canvas-marks` rewritten from there, the checkout's `Cargo.lock` as its starting lockfile) and built with
`cargo build --release --manifest-path target/acceptance-900-redraft-4688/probe/Cargo.toml --target-dir
target/acceptance-900-redraft-4688` from the checkout root. No `npm run build` is needed. A probe that can't be built or
run fails the test as `BLOCKED`.

## What is timed

The probe is a small Rust program outside the workspace (its own empty `[workspace]`) that reaches the marks crate only
through its public entries: `deep_canvas_marks::data::rows` reads a `marks@1` set of 5,000 rows with the string
columns `key`, `name_en`, `name_zh` and `aliases` once; then for each entry, `deep_canvas_marks::find::apply` reads the
query of the text control `q` from the input track at the entry's flick, as a frame does, and
`deep_canvas_marks::find::matched` ranks the 5,000 rows over the three columns `name_en`, `name_zh`, `aliases` with the
match's defaults (`contains`, `fold@1`, `top: 8`, `into: rank`). One entry is that read and that ranking.

- The rows: row `i` is key `p0000`..`p4999`, an English name of three syllables with an apostrophe (`Chang'beijing`), a
  Han name of three characters (`长北京`), and an alias with a hyphen and a space, every third one upper case and full
  width, so the fold's NFKC path runs too.
- The entries: 250 typing sessions over rows spread through the table, each its own input track. Three of four type an
  English name's first 1 to 8 characters, one entry a character; the fourth types a Han name's 1 to 3 characters. About
  1,700 entries a pass.
- A run is one probe process: one untimed pass over every entry, then timed passes until at least 300 ms have passed.
  It reports the time per entry (`perEntryMs`, total ms over entries). Each run lasts well over the 100 ms under which
  the cores can't be read.
- The reading: one warm-up run, then five runs, each with `idleMark()` before it and `idleSince(mark)` after it, and the
  one-minute load at its start and end; `judgeLimit({ limit: 1, runs, fingerprint: fingerprint(), loads, idle })`.

Checked on any machine, on every run: the set has 5,000 rows over the three columns; a run ranks at least 1,000 entries;
for rows `p0000`, `p1234` and `p4999`, the query of the row's English name as written, folded by hand, upper case in
full width, and its Han name each rank that row first, with one to eight rows ranked from 1; a query no row holds
(`qqq`) draws none; a query many rows hold (`a`) draws exactly 8, ranked 1 to 8.

## The load pin and the verdicts

Before `scripts/benchmark.mjs` is imported, the test replaces `os.loadavg` with one answering the machine's cores plus
8 and calls `module.syncBuiltinESMExports()`, so every load the judge could read is above the cores; `os.cpus()` stays
real, so `idle` is the machine's. The test asserts the five `loads` it passes are above the cores.

- `PASS` passes; `FAIL` fails.
- `INCONCLUSIVE` on a fit reference Mac (model, chip and memory of one of `references`, mains power, Low Power Mode
  off, thermal state nominal, a macOS build) with every run's `idle` at 1000 or more fails: the judge read the load, or
  the five runs straddle the limit.
- Any other `INCONCLUSIVE` skips with a message starting `INCONCLUSIVE`.

## Twin

`twins/judge-reads-the-load/lines.json` replaces `judgeLimit`'s three lines that read `idle` with three that read the
load: `INCONCLUSIVE` when any run's `loads` start or end is at or above `cpus().length`, `idle` ignored. Under it the
pinned load reads INCONCLUSIVE on a fit reference Mac with idle cores, and the test fails at its last
`assert.equal(verdict.status, 'PASS', ...)`. `twins.json` names it under `#900.10b92785`.

## Readings where the issue leaves a choice

- "per entry": one typed entry's query read from the track at its flick and the 5,000 rows ranked by it, the work the
  issue says is computed at each entry's flick. Reading the set's columns from the document is not per entry: it
  happens when the document changes, not when a query does. Drawing is not timed.
- "three columns": `in` names three string columns, an English name, a Han name and aliases, as the issue's
  fixture does.
- The build: release, as a shipped canvas is built. The workspace's dev profile builds `deep-canvas-marks` and
  `serde_json` at `opt-level = 3` too.
- "compared with the merge base": the limit, 1 ms, is absolute, and the merge base of #900 has no `match` to time, so
  the test judges the change against the limit. Comparing with the merge base is the budget window's (parallel proof,
  section 12a); this file is listed `timed` in `lane.json` for it.
- "in the local preflight": the test is a timed file of its own lane (`lane.json`, alone).
