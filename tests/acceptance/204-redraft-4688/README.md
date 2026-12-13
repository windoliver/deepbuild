# Acceptance tests for #204's two budget criteria (blind redraft 4688)

Written blind for issue #204 ("Live synthesis: synth@1 plays presets over a closed node list, with params that follow
the picture") under #4609's timing rule, from the issue's body, #4609's body, `docs/technical-design.md`,
`docs/parallel-proof.md` and the code at the base `98d8c9d0e`. The original #204 suite was not seen. The implementing
agent never edits these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

## Criteria

- `#204.0458a4e3`: "Budgets, on the reference Mac in the local preflight, compared with the merge base: 32 voices of an
  8-node preset render under 10% of one core at 48 kHz, a restore and render forward to a seek's time take under
  50 ms, and a document with no synth gains no work per block"
- `#204.fe8c5ca9`: "Budgets, on the reference Mac in the local preflight: the sweep of a pack of 50 presets with 4
  params each finishes in under 10 s"

## What was read

- The issue's Scope, Fields and criteria; #4609's Scope and criteria (a run's `idle`, loaded under one core idle,
  whatever the load reads).
- `docs/technical-design.md` (How we know version 0 works: Dogfooding, Wrong programs, Failing on an assertion,
  Criteria to tests), `docs/parallel-proof.md` (12a), `AGENTS.md`, `GLOSSARY.md`.
- At the base: `scripts/benchmark.mjs` (`fingerprint`, `references`, `idleMark`, `idleSince`, `judgeLimit`),
  `benchmarks/synth.mjs` and `benchmarks/tasks/0141-synth-voices.json` (the 8-node preset and the `deep-show run`
  scenario this suite copies), `crates/deep-show` (`synth.rs`, `mixdown.rs`'s `media_mix` reply: `seek_ms` per
  segment and `synths.<strip>.render_ms`; `packs.rs`'s `install_pack` reply with `check_ms`), `crates/deep-canvas-media`
  (`synth/preset.rs`, `synth/check.rs`, `synth/mod.rs`, `mix/player.rs`), and the suites `1015-redraft-4644a`,
  `1830-redraft-4609`, `157` and `154` for conventions (nothing is imported from them).

## Run it

```sh
npm ci
node scripts/throttle.mjs build -- cargo build --locked -p deep-show --bin deep-show
npx vitest run tests/acceptance/204-redraft-4688
npx tsc -p tests/acceptance/204-redraft-4688 --noEmit
```

The suite builds `deep-show` (debug profile, as the other suites run it; `deep-canvas-media` and `deep-canvas` build at
opt-level 3 there) through `scripts/throttle.mjs build`, copies the binary out, and drives it with `deep-show run`.

## The tests and their expected values

| Test | Criterion | Each run | Value judged | Limit |
|---|---|---|---|---|
| `voices.test.ts` 32 voices | `#204.0458a4e3` | one `deep-show run`: install a pack whose one preset has 8 nodes, then `media_mix` 10 s at 48 kHz of one strip playing it with 32 voices | `100 × synths.pad.render_ms / 10,000 ms`, percent of one core | 10 |
| `voices.test.ts` seek | `#204.0458a4e3` | one `deep-show run`: 10 s played, then nine seeks, each 50 ms before a whole second (9.95 s down to 1.95 s), each played to that second | the slowest seek's `seek_ms` | 50 ms |
| `sweep.test.ts` | `#204.fe8c5ca9` | one fresh `deep-show run` installing a pack of 50 presets with 4 params each (8 nodes each) | `install_pack`'s `check_ms` | 10,000 ms |

Each test makes one untimed warm-up run and five timed runs. Beside the timing, each run checks what it timed: the pack
installs with no issues, the mix plays (its segment has a SHA-256), the strip reports 32 voices of `pad.pad@1`, each
seek restores a checkpoint within 2 s of its time instead of rendering from the start, and `check_ms` is reported.

### The timing rule (#4609)

- Every budget is judged by `judgeLimit` from `scripts/benchmark.mjs`, imported, on five runs after a warm-up, given
  `loads` (the one-minute load at each run's start and end) and `idle` (`idleMark()` before the `deep-show` process
  starts, `idleSince(mark)` after it exits).
- Each run is a whole `deep-show` process (a pack check, then 10 s of audio or a 50-preset sweep), so each lasts well
  over 100 ms; the seek budget is the slowest of nine seeks inside one run.
- The load is pinned: `helpers.ts` sets `os.loadavg` to `2 × cores + 1` and calls `syncBuiltinESMExports()` before it
  imports `scripts/benchmark.mjs`, while `os.cpus()` stays real. A judge that decides by the load reads INCONCLUSIVE;
  one that decides by `idle` does not.
- Verdicts: FAIL fails the test. PASS passes. INCONCLUSIVE fails the test on a fit reference Mac (a model, chip and
  memory in `references`, mains power, Low Power Mode off, thermal state nominal, a macOS build) when every run left a
  core or more idle; anywhere else it is a skip whose message starts `INCONCLUSIVE`.

### Wrong program

`twins/decides-by-load/lines.json` edits `judgeLimit` in `scripts/benchmark.mjs` so it reads a run loaded when its
one-minute load at start or end is at or above the core count and ignores `idle`. With the pinned load each judged
call then reads INCONCLUSIVE, and on a fit reference Mac with a core idle over every run each tagged test fails at its
`expect` on the verdict.

## Readings where the issue leaves a choice

- "Under 10% of one core": the synth's own render time as the mix reports it (`render_ms`, the host clock around the
  strip's voices each block, one thread), over the 10 s of audio rendered. The 8-node preset is `benchmarks/synth.mjs`'s
  (two saws, pink noise, a mix, a lowpass, an envelope, a gain and an echo), its params following `t`.
- "A restore and render forward to a seek's time": the seek is timed by `seek_ms` in `media_mix`'s reply, which
  covers the restore of the nearest checkpoint and the render forward. The document is one strip of a sine preset with
  an envelope and a gain whose pitch follows `t` (the issue's engine fixture is a sine driven by speed), one voice.
  Seeks 50 ms before a whole second render forward nearly a second, the most the issue allows.
- "The sweep of a pack of 50 presets": the pack check as `install_pack` runs it, timed by its `check_ms`, which covers
  the sweep and the pack's other checks; so a PASS bounds the sweep, and a FAIL may include the other checks. Each
  preset has 8 nodes and 4 params (pitch, cutoff, Q, level), each passing the sweep.

## What this suite does not prove

- **"A document with no synth gains no work per block", compared with the merge base.** Not tested here. It needs
  `deep-show` built at the merge base, which takes far longer than this lane's time, and no reading on one build tells
  a merge-base difference. It stays open for the perf lane's comparison with the merge base.
- **"Compared with the merge base"** for the two limits: the limits are absolute and judged on this build alone.
- **"In the local preflight"**: the suite runs wherever vitest runs it; it counts only on a fit reference Mac.
