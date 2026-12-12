# #222 budgets, blind redraft under #4609

A blind redraft of the timing criterion of #222 (cue lists), written to #4609's timing rule: a run counts by the cores
it left idle, never by the one-minute load.

## What was read

The bodies of #222 and #4609, the criterion text, `AGENTS.md`, `GLOSSARY.md`, `docs/technical-design.md` (How we know
version 0 works), `docs/parallel-proof.md`, and source in the export: `scripts/benchmark.mjs` (`judgeLimit`,
`idleMark`, `idleSince`, `references`, `fingerprint`), `crates/deep-canvas-motion/src/cues.rs`,
`crates/deep-show/src/packs.rs` (`timing.expand_ms`), `crates/deep-show/src/frames.rs` (`eval`'s `data_hash`,
`frames`' `frame_ms`), `packs/verbs-1.0.0` (the `fade_in` verb and its fixture with its hand-written reference), and
other suites' conventions (`tests/acceptance/142`, `262-redraft-1830`, `1406-redraft-4689`, `1832/README.md`).

## How to run

```
npx vitest run tests/acceptance/222-redraft-4688
```

It builds `deep-show` in release (`cargo build --locked --release --bin deep-show --no-default-features --features
full`) only on a fit reference Mac; anywhere else each test skips first with a message starting `INCONCLUSIVE`.

## Criterion and expected values

`#222.21cc8a35`: "Budgets, on the reference Mac in the local preflight: 512 cues expand in under 10 ms at check, and
a cue list costs nothing per frame beyond the channels it writes". Both tests in `budgets.test.ts` carry the ID.

- **512 cues expand in under 10 ms at check.** A 512-cue `cues@1` list (512 `fade_in` cues, each on its own square,
  0.01 s each, one after another) is presented with `deep show` and `include: ["timing"]`; the reading is
  `timing.expand_ms.list`, the expander's own time at check. Limit 10 ms.
- **Nothing per frame beyond the channels it writes.** The same list against the 512 opacity channels it writes,
  written by hand (each `items/r<k>/adjust/opacity`, key 0 at k × 0.01 s, 1 at (k + 1) × 0.01 s, ease
  sigmoid(10), as the verbs pack's `fade_in` fixture writes its reference). First, `eval`'s `data_hash` of both is
  equal at seven times, so the hand-written channels are what the list writes. Then `frames` runs 360 frames 1/60 s
  apart (the call's own `from` and `step`) over each document, twice, in the order list, hand, hand, list, and the reading is the list's summed
  `frame_ms` as a percentage of the hand-written channels'. Limit 120%.

## Timing

- Every verdict is `judgeLimit` from `scripts/benchmark.mjs`, imported. Five runs follow a warm-up. Each call passes
  `limit`, `runs`, `fingerprint`, `loads` (one `{start, end}` per run) and `idle` (`idleMark()` before the run,
  `idleSince(mark)` after it).
- **Over 100 ms.** One run repeats its `deep-show` process (eight `deep show` calls for the expansion, two documents
  times two `frames` calls for the frames) until the run has lasted at least 300 ms. Its value is the median of its
  readings, so one slow call doesn't stand for the run.
- **The load is pinned.** `helpers.ts` replaces `os.loadavg` with a reading of 4 × cores + 1 and calls
  `module.syncBuiltinESMExports()` before `scripts/benchmark.mjs` is imported. Every `loads` reading comes from that
  stand-in. `os.cpus()` stays real, so `idle` is the machine's own.
- **Verdicts.** FAIL fails. BLOCKED fails. PASS passes. INCONCLUSIVE fails at its own `expect` when the machine is
  still a fit reference Mac, every run's `idle` is 1000 or more and the five runs are all within the limit or all
  over it by more than the judge's margin, since that means the judge read the load. Five runs on both sides of the
  limit are the judge's own INCONCLUSIVE. That and every other INCONCLUSIVE skips with a message that starts `INCONCLUSIVE`. Fitness means the `references` model, chip
  and memory, mains power, Low Power Mode off, thermal state nominal and a macOS build, read from `fingerprint()`. It
  is checked before anything is built, and again before an INCONCLUSIVE is called a failure.
- **Wall time.** On a reference Mac with a warm target, a few seconds of runs. The release build can take minutes
  cold and is capped at 15 minutes. Each test is capped at 18 minutes.

## Wrong program

`twins/decides-by-load/lines.json` edits `judgeLimit` so it calls a run loaded when the load at its start or end is
at or above the core count, and ignores `idle`. With the load pinned above the cores, both tests read INCONCLUSIVE on
an idle reference Mac and fail at the verdict's `expect`. `twins.json` maps `#222.21cc8a35` to it.

## Readings where the issue leaves a choice

- "512 cues": one list at the maximum of 512 cues, all `fade_in` (the first-party pack's enter verb) on separate
  targets. Other verbs aren't timed.
- "At check": deep-show's `timing.expand_ms.<list>`. A run's value is the median of several presents' readings.
- "Costs nothing per frame beyond the channels it writes": zero can't be measured, so the test asks for the list's
  frames to cost no more than 120% of the hand-written channels' frames, measured in the same process. With the
  judge's 5% margin, a list that does work every frame (expanding again, for example) fails. The hand-written
  document has the channels only, without the markers `cues.<id>`, because the criterion names channels.
- "On the reference Mac in the local preflight": judged only on a fit reference Mac. Everywhere else the test skips as
  INCONCLUSIVE, so off those Macs it proves nothing.

## Not covered

The per-frame half checks time only. It doesn't count the per-frame nodes (`frames`' `ran`), because the issue
doesn't say whether the list item may keep a node of its own. Nothing here runs off a reference Mac.
