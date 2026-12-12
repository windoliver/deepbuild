# Acceptance test for #1518's budget, redrafted blind under #4609's timing rule

Written blind from issue #1518's body, issue #4609's body (the rule a timing judge follows now) and the criterion below,
over a plain export of `main` at `8bb1ff2e8`. The implementing agent doesn't edit these files (AGENTS.md, Proof); a
dispute goes to a blind redraft (design: Dogfooding).

## What was read

- The issue bodies of #1518 and #4609, and the criterion text.
- `docs/technical-design.md` (How we know version 0 works: Dogfooding, Wrong programs, Failing on an assertion,
  Criteria to tests), `docs/parallel-proof.md` (12a: no result from a timed debug build), `AGENTS.md`, `GLOSSARY.md`.
- `docs/canvas-primitives.md`, Strip and track, "As built (#1518)": `cut.words@1`'s params, the `bake.words` record
  read by `pcm_sha256`, the `cut.words_unbaked` refusal naming the PCM, the expansion row (`strips`, `removed`,
  `fragments`, `cuts`), and `timing.cut_ms`, "the time placing and expanding the document's cuts takes, run again after
  the check ... leaving out the recording's decode".
- Source, for surfaces only: `crates/deep-canvas-media/src/cut.rs`, `crates/deep-show/src/cut.rs`,
  `crates/deep-show/src/packs.rs` (`timings`), `crates/deep-show/src/evidence.rs` (the store's layout),
  `scripts/benchmark.mjs` (`judgeLimit`, `measureOnce`, `idleMark`/`idleSince`, `fingerprint`),
  `benchmarks/canvas.mjs` (how a release `deep-show` is built), `scripts/wait-ratchet.mjs`, and sibling suites for
  shapes: `tests/acceptance/3150/` (a `cut.words@1` film on `deep-show run` with an agent's `deep_show`),
  `tests/acceptance/4291-redraft2-merge-base/` (idle-judged runs), `tests/acceptance/1958/` (`include: ['timing']`),
  `tests/acceptance/1832/README.md` (the line form of a twin).

## Run it

```sh
npx vitest run tests/acceptance/1518-redraft-4688/
```

`budget.test.ts` builds `cargo build --locked --release -p deep-show --bin deep-show` (default features, `full`) in the
checkout's target (or `CARGO_TARGET_DIR`), reusing a fresh one, and copies the binary to a temporary folder that is
removed after the file. Node built-ins, vitest and `scripts/benchmark.mjs` only; no hub.

## Criteria to tests

| ID | Criterion | Test | Expected |
|---|---|---|---|
| `#1518.bf377712` | Budget, drafted, on the reference Mac in the local preflight: expanding 200 cuts takes under 100 ms, without the transcriber's own time | `budget.test.ts` › `#1518.bf377712 expanding 200 cuts takes under 100 ms ...` | every one of five runs' `timing.cut_ms` within 100 ms by `judgeLimit`; FAIL fails; INCONCLUSIVE on a fit reference Mac with every run leaving a core or more idle fails; other INCONCLUSIVE skips with `INCONCLUSIVE` |

What the test does:

1. The workload: a 60.4 s mono 48 kHz 16-bit WAV of 201 words, each a 200 ms tone with 100 ms of silence between, and
   a `bake.words` record of their times. `keep` lists the 101 even words, so 100 removed words each take two cuts:
   200 cuts, 101 strips. The first `deep-show run` has no record attached; the check refuses with `cut.words_unbaked`
   naming the PCM it decoded, and the record is written for that `pcm_sha256`.
2. Structure, asserted on every call of every run: the expansion row of the item holds 200 `cuts`; on the warm-up also
   101 `strips`, 100 `removed` and no `fragments`; each reply's `timing.cut_ms` is a time.
3. Timing: one warm-up process, then five, each through `scripts/benchmark.mjs`'s `measureOnce` (`follow` off, so no
   counter is built), which takes each run's `idle` (`idleMark`/`idleSince`) and its one-minute load. Each process
   shows the document 25 times, as 25 documents, and a run's reading is the mean of its 25 `timing.cut_ms`. So every
   run is a whole process that decodes a 60 s recording and checks 25 documents, well over 100 ms.
4. The load is pinned: before `scripts/benchmark.mjs` is imported, the file sets `os.loadavg` to answer twice the core
   count plus one and calls `module.syncBuiltinESMExports()`; `os.cpus()` stays real. The test asserts that the loads
   `measureOnce` read, the judge's module's own reading, are above the cores. A judge that decides by the load reads
   INCONCLUSIVE; one that decides by `idle` doesn't.
5. Whether this is a fit reference Mac is asked of `judgeLimit` itself: five runs of 0 against a limit of 1, with loads
   of 0 and every core idle, read PASS only on one. Both judge calls pass `loads` and `idle`.

## Readings where the issue leaves a choice

- "Expanding 200 cuts" is `cut.words@1`'s placement and expansion as `deep show` times it (`timing.cut_ms`): the
  design's own measure for this budget. "Without the transcriber's own time": no transcript exists and no verdict
  runs, so `cut.heard` and the transcriber never run; the decode is left out by `cut_ms` itself.
- 200 cuts are 100 removed words between 101 kept ones, one cut each side; the recording's sizes (200 ms words, 100 ms
  gaps) are this suite's, since the issue names only the 60 s recording of its other criteria.
- A run's value is the mean over 25 expansions in one process, so each run lasts well over the 100 ms the idle
  counters need.
- "In the local preflight" is the lane that runs this folder; this file is its `timed` entry in `lane.json`.

## Wrong program

`twins/decides-by-load/lines.json` edits `scripts/benchmark.mjs`'s `judgeLimit` to call a run loaded when its load at
start or end is at or above the core count, ignoring `idle`. Under it, on a fit reference Mac with every run leaving a
core idle, the planted load makes the verdict INCONCLUSIVE and the test fails at its assertion that the verdict is
PASS. Off a fit reference Mac both the real judge and the twin read INCONCLUSIVE and the test skips; the twin can only
be shown failing on a reference Mac.

## Not tested

- A budget over 100 ms reading FAIL is the judge's own rule; no slower `cut.words@1` is planted here.
- Nothing proves the budget off the reference Macs: there it is a reading and skips.
