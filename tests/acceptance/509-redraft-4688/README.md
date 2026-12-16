# #509 budget criterion, blind redraft for #4609's rule (`509-redraft-4688`)

One criterion of issue #509, `#509.39975b5a`:

> Budgets, on the reference Mac in the local preflight, compared with the merge base: transcribing a 60 s narrated
> film's lines and mix windows takes under 60 s on the reference Mac's CPU, and the per-bus power bakes add 800 B/s per
> channel

Drafted blind: this job saw the issue's body, #4609's body, the criterion and its ID, and the repository at the base
with #509's own test folders removed. No other `tests/acceptance/509*` folder, no git history and no other checkout
was read. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft.

## What was read

- `AGENTS.md`, `GLOSSARY.md`, `docs/technical-design.md` (How we know version 0 works, Dogfooding, Wrong programs),
  `docs/parallel-proof.md` (section 3's table, 7 and 12a), `tests/acceptance/1832/README.md` (the line-twin form).
- `scripts/benchmark.mjs`: `judgeLimit`, `idleMark`, `idleSince`, `fingerprint`, `measureOnce`; `scripts/loads-lint.mjs`.
- `docs/canvas-primitives.md`: Check input `narration.transcript@1` and its As built (#509); Check input: mix kinds and
  its As built (#509): the receipt's `bakes: [{bus, channels, subblocks, bytes, sha256}]`, "800 B/s per channel
  whatever the shard count"; Narration: speech engines, As built (#509): the model host and its run line.
- `packages/jobs/speech/host/host.py` and `deepbuild.json` (the tools `kokoro@0.9.4` and `whisper-cpp@1.9.5`, their
  params, whisper.cpp built with Metal off and run with `-ng` on 4 threads), `crates/deep-show/src/heard.rs`
  (`power_bakes`, `bakes_listed`), `crates/deep-canvas-media/src/analysis/loudness.rs` (`Power`),
  `crates/deep-show/src/export/run.rs` (where the receipt gains `bakes`), `benchmarks/narration.mjs` and
  `benchmarks/tasks/0145-narration-transcript.json` (the perf lane's reading of the same work).
- For call shapes only: `tests/acceptance/501/helpers.ts` (the `deep-show run` scenario, `deep show`, the evidence
  store) and `tests/acceptance/502/helpers.ts` and `loudness.test.ts` (a film with buses and a PCM export). Nothing is
  imported from them; `film.mjs` and `host.mjs` are this folder's own.

## Run it

macOS, the repo's Node, `uv` on `PATH`, the pinned Rust toolchain:

```sh
node --test tests/acceptance/509-redraft-4688/budgets.test.mjs
```

The test uses `$DEEP_BIN_DIR/deep-show` when the lane gives one, and otherwise runs
`cargo build --locked --bin deep-show` once. It uses the speech plug-in's model host on 127.0.0.1:8720 when one
answers, and otherwise starts it with the design's run line, `uv run --script packages/jobs/speech/host/host.py --port
8720`, and stops it by its process group's PID when the test ends. With the weights not yet in the model cache the
host fetches them on its first start. `lane.json` runs the folder alone and lists `budgets.test.mjs` as timed.

## The test

`budgets.test.mjs` holds one top-level test, named with `#509.39975b5a`. Both halves of the criterion are in it, so
the twin below fails it.

1. **The power bakes.** A 60 s film (64 × 64 at 24 fps, 48 kHz) whose sound runs on two buses, `voice` and `music`,
   is presented and exported through `deep-show run` (`export`, h264 with PCM audio). Expected: the receipt's `bakes`
   lists a bake of each bus, and every entry it lists has `channels` 2, `subblocks` 6,000 (one per 10 ms), `bytes`
   equal to its file in the evidence store, that file hashing to its `sha256`, and 96,000 bytes, which is
   800 B/s per channel over 2 channels and 60 s.
2. **The transcription budget.** Twelve lines (`host.mjs` `LINES`) are spoken once by `kokoro@0.9.4` (`af_heart`) on
   the host and laid end to end from 0.5 s, evenly spaced, over a quiet two-tone bed in a 60 s stereo 48 kHz mix. Each
   line's own audio (mono, the engine's rate) and its mix window (t − 0.15 s to t + its length + 0.25 s, clamped) go
   to `whisper-cpp@1.9.5`, narration.transcript's tool, with `locale: en`: 24 calls. One untimed warm-up pass, then
   five timed passes. Each run's reading is its wall time in ms; beside it `idle` is `idleSince(idleMark())` over that
   run and `loads` is the one-minute load at its start and end. Every pass's records must be
   `narration.transcript` records by `whisper-cpp@1.9.5` naming the SHA-256 of the PCM sent, each hearing at least
   half its line's words, so a run that transcribes nothing can't pass. Limit: 60,000 ms, by `judgeLimit`.

### The load is pinned

The test file replaces `os.loadavg` with one that answers the machine's core count plus 3.5 and calls
`module.syncBuiltinESMExports()` before it imports `scripts/benchmark.mjs`, so the load the judge could read, and the
`loads` it is given, are above the cores. `os.cpus()` stays real, so `idle` is the kernel's.

### Verdicts

- The test first asks `judgeLimit` the same question beside a load of 0 at every run and requires the same verdict:
  the load decides nothing (#4609).
- `BLOCKED` throws. `FAIL` fails. `PASS` passes.
- `INCONCLUSIVE` fails when the machine is a fit reference Mac (`judgeLimit` on five 0 ms runs with two cores idle
  reads `PASS` on it) and every run's `idle` is 1000 or more: the judge read the load. Otherwise it is a skip whose
  reason starts `INCONCLUSIVE`, naming the runs, the idle readings and the judge's reason.
- A host or speech engine that can't be reached or refuses, or a build that fails, throws `BLOCKED: ...`.

## Wrong program

`twins/judge-reads-load/lines.json` (named in `twins.json` under `#509.39975b5a`) replaces the three lines of
`judgeLimit` that read `idle` with three that read `loads`: a run whose load at its start or end is at or above
`cpus().length` is loaded, a call with no loads is INCONCLUSIVE, and `idle` is ignored. Its `find` matches once in the
base's `scripts/benchmark.mjs`, and the result parses (`node --check`). Under it the verdict beside the planted load is
INCONCLUSIVE with a load reason and the verdict beside a load of 0 is not the same, so the test fails at that
assertion, on any machine, after both halves have run.

## Readings where the issue leaves a choice

- **Compared with the merge base.** For a criterion first proved before this redraft the merge base already holds the
  transcriber, and at #509's own base none existed. The comparison is the perf lane's and the budget window's
  (`benchmarks/tasks/0145-narration-transcript.json`); this test holds the issue's own limits, 60 s and 800 B/s.
- **"Transcribing".** Read as narration.transcript's tool doing its work: the speech plug-in's model host called as the
  job's tool takes it (`{params: {sample_rate, channels, locale, names}, inputs: {pcm}}`), one call after another, as
  jobs run one at a time. The hub's job queue around it is not timed. The calls are serial, which is the slower reading.
- **"On the reference Mac's CPU".** The host builds whisper-cli with Metal off and runs it with `-ng`; the judge's
  reference-Mac conditions are `judgeLimit`'s.
- **The mix window's PCM.** Made here from the spoken lines over a bed, stereo at 48 kHz, as the design's mix scope
  reads a 60 s mix; the hub's `media_mix` is not used to make it.
- **"Add 800 B/s per channel".** Read on the export's receipt and evidence store: every bake listed is exactly 800 B per
  second per channel of the film. The film has no script, as the bakes are written for any mix with buses.
- **Speech.** The lines are spoken once per test by the host's default engine; the speaking is not timed.
