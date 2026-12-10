# Acceptance tests for #2889: the calibration run charges each pass as the meter does

Written first, blind, from issue #2889 (its text, Scope, four acceptance criteria, Proof and Runs-on lines; no
comments), the design sections it links and the base, main at `f982cff48a`, by a job that never saw an
implementation; none existed, and no other worktree, branch, PR or stash was read. The implementing agent doesn't edit
these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- The issue, live. Each test's title starts `AC<n> #2889.<id>`, the first 8 hex digits of SHA-256 of the checkbox's
  text, trimmed, white space collapsed (`scripts/proof-change.mjs`, `criterionId`): AC1 `#2889.17f13ec2`, AC2
  `#2889.8ee3b041`, AC3 `#2889.b3f13081`, AC4 `#2889.5c440f80`.
- `node scripts/design-section.mjs --issue 2889`: Meter and degrade ladder ("each pass is charged only the part of its
  interval after every earlier pass's interval ends"), Operator cost and limits (the calibration run, five runs after
  warm-up, the 25% bound) and Numbers version 0 has to hold (five runs under the GPU lease; the four reference Macs;
  `gpu_others`).
- Closed #1245 and #1657, for context only.
- At the base: `crates/deep-gpu-layer/src/calibrate.rs` (`Clock::run` adds each frame's whole intervals;
  `calibrate` judges `estimate_ns` against the largest of the five runs' `p95_ns`), `crates/deep-gpu/src/meter.rs`
  (`covered`, `charges`), `main.rs` and `calls.rs` (the `run` protocol, `--planted`, `--backend noop`),
  `effects.rs` (`operators`), `scripts/lanes.mjs` (release lane `operator calibration`, which runs
  `tests/acceptance/429/calibration.test.ts`), `scripts/benchmark.mjs` (`references`, `fingerprint`, `idleMark`,
  `GPU_OTHERS_LINE`), `scripts/throttle.mjs` (`gpuMark`, `gpuOthersSince`), `scripts/lease`, and the sibling suites
  `tests/acceptance/429/`, `1657/`, `1657-redraft-ac12/` and `3516/` (its GPU-lease helper, copied here). Nothing is
  imported from another suite.

## What the base does

`calibrate` takes no call fields. On the GPU it times each graph's stages back to back, one pass a stage, and reads a
frame as the sum of its stages' whole intervals (`calibrate.rs` `Clock::run`, `.sum()`), so overlapping passes count
their overlap twice. Its rows carry `p95_ns` (one per run, ns per pixel or per element) and `measured_ns` (their
largest), and the 25% judge reads those. On `--backend noop` it answers `{"code": "no_timestamps"}` at once. It has no
recorded-run input, no charged reading, no charged total or extent, and neither planted name below.

## Run

```sh
npm ci                                   # once, if node_modules is missing
NO_COLOR=1 NODE_OPTIONS=--conditions=development node scripts/throttle.mjs test --wait 60 -- \
  node node_modules/vitest/vitest.mjs run tests/acceptance/2889 --configLoader runner --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/2889/tsconfig.json   # type-check (exits 0)
```

Each file builds `deep-gpu` once in `beforeAll` through `scripts/lease`, with the pinned 1.99.1 toolchain first on
PATH and `CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0`, and copies it out of the target folder (`CARGO_TARGET_DIR`
honoured):

- `recorded.test.ts`: `cargo build --locked -p deep-gpu-layer --bin deep-gpu` (debug), then every call on
  `--backend noop`. No GPU, any machine; it takes seconds once built.
- `release.test.ts`: `cargo build --locked --release -p deep-gpu-layer --bin deep-gpu`, then one `operators` and one
  `calibrate` call on the GPU, shared by its two tests. `lane.json` runs the folder alone and lists this file as timed.

`release.test.ts` reads:

- **No GPU** (not an Apple silicon Mac, or the device writes no pass timestamps: `no_timestamps`,
  `unsupported_platform`): `BLOCKED:`, never a pass.
- **The GPU lease**: the file `~/.cache/deepbuild-gpu/lease`, taken as `tests/acceptance/3516/helpers.ts` takes it;
  not taken within 10 minutes is `BLOCKED:`.
- **The reference Mac at rest**: `hw.model` one of `scripts/benchmark.mjs`'s `references` (Mac15,7, Mac15,12,
  Mac17,10, Mac18,1); at least one core idle over the run (`idleMark`/`idleSince`, as `judgeLimit` reads a loaded run);
  `gpu_others` under `GPU_OTHERS_LINE` (0.05, from `gpuMark`/`gpuOthersSince`). Power and Low Power Mode are not gated
  (the owner's rule in #429). A record that misses a field or charges a run above its extent fails anywhere it runs;
  a whole one anywhere but the reference Mac at rest is `INCONCLUSIVE:` with the reading.
- **The record** is written to `$DEEPBUILD_EVIDENCE_DIR/release-calibration.json` (else
  `<tmp>/deep-2889-evidence/`): the machine, the rest reading and the `calibrate` reply, for the PR.

`BASE-FAILURE.txt` says what ran at the base (the type-check) and what didn't, and why.

## What the implementer adds

No new binary and no new call: `deep-gpu run [--backend noop] [--planted <name>]`, its JSON-lines protocol unchanged
(one `{"out", "calls"}` per line, one `{"ok": true, "replies"}` back).

### 1. A recorded run: `calibrate`'s call field `recorded`

```json
{"call": "calibrate",
 "recorded": [{"name": "recorded.two_frames@1", "stages": 2, "estimate_ns": 3000000,
               "runs": [[[0, 2000000], [1000000, 3000000], [2500000, 4000000], [4000000, 5000000]]]}]}
```

- `recorded` is a list of graphs. Each has a `name`, `stages` (passes a frame), `estimate_ns`, and `runs`: one list per
  run of its passes' `[begin, end]` timestamps in ns, in the order they were submitted, frame after frame, `stages`
  passes a frame. These are the readings `Clock::run` takes from the GPU's query set, as ns.
- With `recorded`, the call times nothing and opens no pipeline: it reads only the recorded graphs, in the order given,
  through the same fold and the same judge its GPU run uses, and answers on `--backend noop` as on the GPU.
- A recorded graph's times are its frames' ns, with no per-pixel or per-element scaling; its `estimate_ns` is in the
  same unit. It is judged as a graph costed by its estimate: outside the bound, it is listed in `outside` and the run
  is `FAIL`.
- The reply has the GPU run's shape: `result`, `composed`, `graphs` (one row per recorded graph), `outside`.

### 2. Fields on every row of `graphs` (GPU and recorded runs)

| Field | What it holds |
|---|---|
| `p95_charged_ns` | one per run: the 95th percentile of the run's frames, each frame the sum of its stages' charges, where across the whole run, in submission order, each pass is charged the part of its interval after every earlier pass's interval ends (`meter.rs` `charges`) |
| `p95_added_ns` | one per run: the same percentile with each frame its passes' whole intervals added, as the base reads it today |
| `p95_ns` | the judged reading, so the 25% check reads it: equal to `p95_charged_ns` (`measured_ns` stays their largest) |
| `charged_total_ns` | one per run: the sum of every pass's charge over the run, in ns of GPU time (not per pixel) |
| `extent_ns` | one per run: the run's latest end less its earliest begin, in ns of GPU time |
| `frames_ns` | recorded graphs: one list per run of each frame's time as the calibration reads it, in ns |

The percentile is the base's (`calibrate.rs` `p95`, nearest rank). The Scope also asks for what the two readings
differ by; no criterion names a field for it, so no test reads one.

### 3. Planted programs (`--planted <name>`, each reachable only there)

| Name | The wrong program | Criterion |
|---|---|---|
| `adds_whole_intervals` | The calibration charges each pass its whole interval, wherever it reads a charge: frames, `p95_charged_ns`, `charged_total_ns` and the judge (today's reading) | AC1, AC2 |
| `judges_added_intervals` | The calibration records both readings as above but its 25% check reads `p95_added_ns` | AC4 |

### 4. Nothing else

No fixture files, no environment variables beyond `DEEPBUILD_EVIDENCE_DIR` (optional) and `CARGO_TARGET_DIR`
(honoured), no change to `scripts/lanes.mjs`.

## Criteria to tests

| Criterion | Test (file: title) | What fails it |
|---|---|---|
| AC1 | `recorded.test.ts`: "a recorded run of two frames of two passes at 0 to 2, 1 to 3, 2.5 to 4 and 4 to 5 ms reads frames of 3 ms and 2 ms" | `frames_ns` other than `[[3 ms, 2 ms]]` within 1 ns: a sum (4, 2.5), a fold that restarts each frame (3, 2.5), a per-frame union (3, 2.5) |
| AC1 twin | the same file: "a planted calibration that adds whole intervals … reads 4 ms and 2.5 ms and fails, naming the first frame" | the plant not reading 4 and 2.5, or the criterion's check not failing first on `frame 1` |
| AC2 | `recorded.test.ts`: "the recorded run's charged total, 5 ms, is not above its extent, … 5 ms"; `release.test.ts`: "on the reference Mac at rest, … every shipped operator's and every fixture graph's 95th percentile as added intervals and as charges for each of its five runs, and no run's charged total is above its extent" | a shipped operator (from `operators`) or the fixture graphs missing; a row without five of each field; a run whose `charged_total_ns` is above its `extent_ns`; off the reference Mac or not at rest, `INCONCLUSIVE` |
| AC2 twin | `recorded.test.ts`: "a planted calibration that adds whole intervals … charges the recorded run 7.5 ms against its 5 ms extent and fails, naming the run" | the plant's charged total not read above its extent, naming run 1 |
| AC3 | `release.test.ts`: "the release record says which case holds: two readings within 1% for every graph in all five runs close the issue as held, with the readings in the record, never as fixed" | a graph not read both ways in all five runs; off the reference Mac or not at rest, `INCONCLUSIVE`. Otherwise it passes and prints the case (below) |
| AC4 | `recorded.test.ts`: "each estimate's 25% check reads the charged percentile: over one overlapping run, charged p95 2.5 ms and added p95 4 ms, the graph estimated at 2.5 ms is within the bound and the one at 4 ms is outside" | either graph judged on any reading but its charged p95; `p95_ns` not equal to `p95_charged_ns` |
| AC4 twin | the same file: "a planted calibration that judges on added intervals …, given the overlapping run, fails, naming the graph" | the plant's run not `FAIL`, or not naming `recorded.estimate_at_charges@1` |

The overlapping run of AC4 is two frames of two passes at 0 to 2, 0.5 to 2.5, 2.5 to 4.5 and 3 to 5 ms: each frame
charges 2.5 ms and adds 4 ms, so 2.5 is within 25% of 2.5 and more than 25% from 4, and 4 the reverse.

## Readings and conflicts with the base

- **A recorded run's input** is new (issue: "a recorded run's timestamps need no GPU"). It sits on the base's
  `calibrate` call, read on `--backend noop` so it proves the reading needs no GPU, and at the base fails at once on
  `no_timestamps` instead of running the whole GPU calibration. Its times are unscaled ns, so the issue's millisecond
  values are read directly.
- **`p95_ns` and `measured_ns`** (settled by #429 and read by #1657's suites). The Scope keeps "the whole intervals
  added, as today" in the record and judges on the charges. #429's `calibration.test.ts`, the release lane `operator
  calibration`, recomputes the 25% bound from `p95_ns`. If `p95_ns` kept the added reading, that lane's check would
  read the added percentile and could disagree with the run's own `result`. Reading chosen: `p95_ns` holds the charged
  percentile (AC4's test checks it), `measured_ns` their largest, and the added reading moves to `p95_added_ns`.
  #1657's suites size their passes from `measured_ns`; on a single compute pass a stage the two readings differ only
  by overlap between consecutive frames.
- **The 25% judge** is unchanged (out of scope): the largest of the runs' charged p95s, within 25% of the estimate.
- **"The release calibration"**: the base's release lane runs #429's test on a debug build. The issue says "in a
  release build", so `release.test.ts` builds `--release`, and reads the record as the `calibrate` reply. The lane is
  not changed; whether it should move to a release build is for the implementer to propose, not this suite.
- **The reference Macs**: the design now lists four; #429's helper lists two. This suite takes the design's four from
  `scripts/benchmark.mjs`.
- **"At rest"** is read as at least one core idle over the run and `gpu_others` under 0.05, the design's two readings of
  a quiet machine for a GPU time; power, Low Power Mode and thermal state are not gated.
- **AC2 on any machine.** The criterion names the release record on the reference Mac, which a GPU may not show any
  overlap on. Its second sentence also holds on the recorded run, where the plant's charged total (7.5 ms) is above the
  extent (5 ms) on every machine, so a test and its twin read it there too.
- **"Last end less first begin"** is read as the latest end less the earliest begin over the run's passes.
- **AC3** is a closing rule, not a behaviour a program can get wrong beyond missing readings. Its test reads the same
  release record and prints one line: `held: every graph's two readings agree within 1% in all five runs (largest …);
  close #2889 as held with the record …, never as fixed`, or `differs: …` with the graph runs over 1% and the graphs
  whose verdict changes on the charged reading (the Proof's "which of #1245's graphs change verdict"). Agreement is
  `|added − charged| ÷ charged ≤ 1%` per graph per run, over every row of the record (packs included). In the held case
  the PR says `Closes #2889` as held, attaches the record and never says fixed.
- **Not tested**: what the two readings differ by as a field (Scope only); the live meter (unchanged); #1245's weights.
