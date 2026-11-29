# Acceptance tests for #3524: the app's instance turns indirect-call validation off, with a bound of our own on the one count the GPU writes

Written first, blind, from issue #3524 (its opening paragraph and five readings, `Runs on:`, Scope, five acceptance
criteria and Proof line; it has no comments), the design sections it links and those they lean on, and base commit
`22be933ef` (origin/main, whose last merge is #3733), by a job that never saw an implementation; none existed. The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design:
Dogfooding). Lean: one test per criterion, a second where a clause needs a run of its own, about three minutes in all.

## Files

| File | Criterion | What it runs |
|---|---|---|
| `ac1-flag.test.mjs` | `#3524.2f00f85c` | `deep-gpu run`: `adapter`, then frame 0 of #484's forest; then the same frame under the planted `draw_count_unbounded` |
| `ac2-bound.test.mjs` | `#3524.86902329` | this suite's full list, as shipped, under the planted `compact_rows_plus_one` and under `draw_count_unbounded` |
| `ac3-dispatch.test.mjs` | `#3524.d54279e4` | `adapter` and a counted dispatch whose count is above its `max`; then `tests/acceptance/484/counted-dispatch.test.ts`, unedited |
| `ac4-frames.test.mjs` | `#3524.28011315` | the forest's 61 frames and the crowd's one, against the merge base's; frame 0 under #484's planted `gpu_cull_by_center` |
| `ac4-suite.test.mjs` | `#3524.28011315` | `tests/acceptance/484/`, unedited: the files that pass on the merge base, but the one AC3 runs |
| `ac5-rounds.test.mjs` | `#3524.235d7447` | nothing: it reads `docs/evidence/3524/rounds.json` and the ten outputs of #3444's harness it cites |
| `scope-design.test.mjs` | Scope, third line | nothing: it reads `docs/canvas-primitives.md` and `docs/technical-design.md` |
| `judge.mjs` | | the judges: each decides a criterion from what a test read, as a list of findings |
| `drive.mjs` | | `deep-gpu`, the lease, the machine, git, #484's fixtures and files, the merge base's frames |
| `fixtures.mjs` | | this suite's own documents and operators |
| `merge-base-frames.json`, `record-merge-base.mjs` | | the merge base's 62 pixel hashes, and the script that recorded them |
| `twins.json`, `twins/cull-by-center/` | `#3524.28011315` | a wrong program for the proof lanes: one line of the cull, edited |
| `lane.json` | | the folder runs alone |
| `BASE-FAILURE.txt` | | each file run once at the base |

Two imports reach another suite, each as the base already reaches it: `../3507/lease.mjs`, the GPU lease's file, as
#3506's suite imports it; and `../484/helpers.ts` for #484's own `forest`, `crowdDoc`, `view3dCall`, `FOREST_SIZE`,
`CROWD_SIZE`, `ORBIT` and `CROWN_TREE`, as #3444's harness imports it (`docs/spikes/3444/run.mjs`): criterion 4 names
#484's frames, and a copy could drift from them.

## What was read

- The issue, and what the inputs hold of the issues it names: #3444 (the spike and its comment), #484, #483, #3030,
  #241 and #64, for the words #3524 cites.
- `docs/canvas-primitives.md`: Instance `instance@1`; Operator output; Place in the frame; Operator cost and limits;
  Meter and degrade ladder; Liveness and recovery. `docs/technical-design.md`: GPU operator; How we know version 0
  works. `docs/parallel-proof.md` sections 5 to 7a and 12a. AGENTS.md, GLOSSARY.md, `docs/adr/0001`.
- At the base, for names, shapes and conventions: `crates/deep-gpu/src/seam.rs` (`pick`), `device.rs` (`noop`,
  `Device::open`), `structural.rs` and `structural.wgsl` (`compact`, `dispatch_args`);
  `crates/deep-scene3d-render/src/cull.rs` and `cull.wgsl`, the three `draw_indexed_indirect` calls of `lib.rs`,
  `mesh_row_vs` in `scene3d.wgsl`; `crates/deep-canvas-effects/src/emit.rs` (`compute`'s guard), `graph/read.rs`;
  `crates/deep-effects-render/src/docops/methods.rs`, `runner.rs`; `crates/deep-gpu-layer/src/main.rs` (`--planted`,
  `bad_input`), `seam.rs` and `timing.rs` (`adapter`), `view3d.rs`; `scripts/proof-change.mjs`, `proof-runs.mjs`
  (what "fails at its assertion" is, and a twin's `lines.json`), `benchmark.mjs` (`fingerprint`, `references`,
  `judgeLimit`), `lanes-lists.mjs`, `wait-ratchet.mjs`; the suites `484/` (and `redraft-1637/`), `3444/`, `3506/`,
  `3507/`, `3617/`, `3534/`; `docs/spikes/3444/` (`README.md`, `run.mjs`, `analyze.mjs`, `record.json`, `probe/`).
- In the crates the base's `Cargo.lock` pins: `wgpu-types-30.0.1/src/instance.rs` (`InstanceFlags`, its defaults);
  `wgpu-core-30.0.1` (`instance.rs`, `device/resource.rs`, `command/render.rs`, `indirect_validation/`, with
  `validate_draw.wgsl`); `wgpu-30.0.1/src/api/instance.rs` and `lib.rs`; `wgpu-hal-30.0.1/src/metal/` (`Instance`,
  `load_shader`'s vertex pulling); and the lines of `naga-30.0.1/src/back/msl/writer.rs` that say what a vertex stage
  reads for an instance past its buffer.
- Not read: any other checkout, branch or ref, GitHub, the web, and nothing of the work.

## How to run

```sh
npm ci                                            # once, if node_modules is missing
export CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0
cargo build --locked --bin deep-gpu               # under the build queue; or DEEP_BIN_DIR=<a folder holding it>

node --test tests/acceptance/3524/ac1-flag.test.mjs
node --test tests/acceptance/3524/ac2-bound.test.mjs
node --test tests/acceptance/3524/ac3-dispatch.test.mjs
node --test tests/acceptance/3524/ac4-frames.test.mjs     # DEEP_3524_BASE=<built merge base> where the recording doesn't stand
node --test tests/acceptance/3524/ac4-suite.test.mjs
node --test tests/acceptance/3524/ac5-rounds.test.mjs
node --test tests/acceptance/3524/scope-design.test.mjs
```

The files are node:test's; `drive.mjs` refuses to load inside a vitest worker. One file at a time: five of them draw
on Metal under the machine's GPU lease. Node 24.22, `git`, and `cargo` for the two files that run #484's.

| File | Needs | Took at the base, on a Mac17,10 at a load of 16 to 29 |
|---|---|---|
| `ac1-flag` | a debug `deep-gpu` | 1 s there: one frame of the forest, then BLOCKED before the planted one; two frames on the change |
| `ac2-bound` | the same | 2 s there: the shipped run's four frames of 512 × 512, then BLOCKED; on the change two more runs of two frames, each after a check of its operators |
| `ac3-dispatch` | the same; for its second test, cargo and vitest | under 1 s there; #484's file alone took 8 s |
| `ac4-frames` | the same; `DEEP_3524_BASE` only where the recording doesn't stand | 21 s: 63 frames |
| `ac4-suite` | cargo and vitest | 96 to 103 s, 82 to 90 s of it #484's redrafted orbit |
| `ac5-rounds`, `scope-design` | git | under 1 s |

A test that drives `deep-gpu` takes it from `DEEP_BIN_DIR` when the proof run supplies it, else builds it as the
acceptance helpers do. #484's own files don't read `DEEP_BIN_DIR`: `ac3-dispatch`'s second test and `ac4-suite` start
them with vitest, and their helper runs `cargo build --locked --bin deep-gpu` in this checkout, which compiles
nothing when the build is fresh. Temporary folders are `deep-3524-*` under the system's temporary folder and are
removed; vitest's cache folder under `tests/acceptance/484/` is removed when the run made it. Every child is stopped
by its own timeout, which signals it alone; no test waits on a timer.

Every failure of this suite's own is an assertion's (node:assert), so the proof lanes read it as one, and starts with its state unless
that is `FAIL`: `BLOCKED` (a reading is missing or unrun: no build, no GPU, a lease another live process holds, a
planted program the build lacks, no record), `INCONCLUSIVE` (what was read can't decide: a Mac of no reference
model, a loaded reading), `INVALID` (a fixture of this suite doesn't hold on this program). None is a pass.

## The surface under test

Every name marked **yours** is this suite's choice and a requirement on the implementer, exactly as spelled.

### 1. `instance_flags` on the `adapter` reply (yours)

`deep-gpu run`'s `adapter` call answers one more field wherever the app's device is a GPU's (`backend` `metal`, or
`gpu` off macOS): `instance_flags`, a whole number, the bits of the wgpu instance's `InstanceFlags` read back from
the instance the app's device was opened from, as #3444's harness names the same reading. The tests read one bit of it, `VALIDATION_INDIRECT_CALL`, 32, which must be
clear; a debug build then answers 3 and a release build 0.

```
{"call": "adapter"}  →  {"backend": "metal", "name": "Apple M5 Max", …, "instance_flags": 3}
```

### 2. Two planted programs (yours), each reached only by `deep-gpu run --planted <name>`

| Name | What it does |
|---|---|
| `compact_rows_plus_one` | Every compaction that writes a batch's row list for a view, the frustum cull's and the occlusion test's (`compact`, as `crates/deep-scene3d-render/src/cull.rs` calls it), writes its batch's rows plus one as the count, whatever it kept: 1,025 for a batch of 1,024. The rows it writes are as shipped. Everything else is as shipped, the bound included |
| `draw_count_unbounded` | The planted `compact` above, and every indexed indirect draw takes its instance count as that compaction wrote it, with no bound of ours, as the merge base's draws do. Everything else is as shipped: the instance still has `VALIDATION_INDIRECT_CALL` off |

One name carries both faults of the second because `--planted` takes one name, and a draw that takes the count
unbounded draws what the shipped one does until a count passes its rows. Whether a composed operator's own
`compact@1` step is planted too is free: this suite's list keeps every place, so its frame reads the same either way.
A build without a name answers `{"ok": false, "code": "bad_input"}`, and the test that runs it is BLOCKED.

### 3. The merge base beside the change, `DEEP_3524_BASE` (yours)

An environment variable naming a path, not a switch, read by `ac4-frames` alone: a git checkout at
`git merge-base HEAD origin/main` of this checkout, other than this checkout, with no change under `crates/`,
`vendor/`, `Cargo.toml` and `Cargo.lock`, holding its debug build at `target/debug/deep-gpu`. With it the merge base's
frames are drawn in the same test as the change's. Without it they are this suite's recording,
`merge-base-frames.json`, which stands only on the machine it was recorded on (model, chip, memory and macOS build)
and while the merge base's files under those four paths are the recorded commit's; otherwise the test is BLOCKED,
naming the variable.

### 4. The record of the five rounds, `docs/evidence/3524/rounds.json` (yours)

```json
{ "base": "<the merge base's full hash>", "change": "<the full hash of the commit the change's build was made from>",
  "rounds": [ { "base":   { "command": "node docs/spikes/3444/run.mjs indirect --bin <probe build of the merge base> --commit <base> --flag on --out docs/evidence/3524/rounds/1-base.json",
                            "out": "rounds/1-base.json", "sha256": "<of that file>" },
                "change": { "command": "node docs/spikes/3444/run.mjs indirect --bin <probe build of the change> --commit <change> --flag off --out docs/evidence/3524/rounds/1-change.json",
                            "out": "rounds/1-change.json", "sha256": "<of that file>" } },
              "… five in all" ] }
```

Each `out` is a path inside `docs/evidence/3524/` to an output of #3444's harness as the base's `run.mjs` writes it
in its `indirect` mode. The test reads, of each: `commit`, `binary.sha256`, `machine` (`model`, `chip`,
`memoryBytes`, `macosBuild`, `power`, `lowPowerMode`, `thermalState`), `adapter.backend`, `instance_flags`,
`indirect_validation`, `forest` (`instances`, `indirect_draws`, `frames`), `geometry.encode_ms`,
`geometry.encode_ms_by_frame`, `started`, `ended` and `load` (`start`, `end`). The harness's `--flag` sets the
variable its probe reads, so each side is run with the value its own instance holds: `on` for the merge base, `off`
for the change. `base` is a commit of origin/main that `change` was made on, and `change` is this checkout's commit
or one before it.

### 5. The design's sentences (yours, the words)

One sentence of `docs/canvas-primitives.md` or `docs/technical-design.md` holds all of `indirect`, `bounds` (or
`bound`, `bounded`), `core`, `instance count` and `rows`; one, the same or another, holds all of `indirect`, `bounds`
(or `bound`, `bounded`), `core`, `workgroups` and `` `max` `` in backticks. A sentence ends at a full stop or a
semicolon followed by white space. This one would do for both: "The core bounds every count the GPU writes into
indirect arguments before the draw or dispatch reads it: an indirect draw's instance count by its batch's rows, an
indirect dispatch's workgroups by its declared `max`."

### What the base already has, which must stay as it is

- `deep-gpu run [--planted <name>]` with `{out, calls}`; an unknown `--planted` answered `bad_input`, exit 2.
- `adapter`'s `backend`; `view3d` with `look`, `doc`, `size`, `fps`, `frames`, `counts`, `clicks`, `cull_report` and
  #1637's `occlusion: "off"`, and each frame's `pixel_hash`, `clicks[].pick`, `indirect_draws: [{item, view,
  batch}]` and `cull: [{item, view, batch, count}]`; `check_operator` with `operator` (its `outcome` and
  `estimate_ns`) and with `operators`, `data` and `read` (its `dispatches[0].read[<op>.<output>].file`); the operator
  forms `elements: {from, max}`, a storage output's `clear` and an `instances` output with `count`.
- #484's planted `gpu_cull_by_center`, and `tests/acceptance/484/` whole.
- #3444's harness and probe (`docs/spikes/3444/run.mjs`, `probe/`), with the output fields named above.
- The GPU lease's file, `~/.cache/deepbuild-gpu/lease`. `deep-gpu run` takes none, so a test takes the file for what
  it draws and lets it go after; a lease another live process holds is BLOCKED, with no wait.

## Criteria to tests

Each test's name starts with `AC<n> #3524.<h8>`: the first 8 hex digits of the SHA-256 of the criterion's text as
`scripts/proof-change.mjs`'s `criterionId` reads it, computed from the issue's body.

| Criterion | Test | What it holds | Fails on |
|---|---|---|---|
| AC1 `#3524.2f00f85c` no indirect validation | `ac1-flag`, first (`flagProblems`, `indirectDrawProblems`) | In one process on Metal: `adapter`'s `instance_flags` has bit 32 clear, and frame 0 of the forest draws its trees by one indirect draw for each of their 2 batches in the view | the merge base (no `instance_flags`: nothing reports the flag, FAIL); a build whose instance keeps the default (35 or 32) |
| | `ac1-flag`, second (`clickProblems`) | Frame 0 of the forest under `draw_count_unbounded`, where every tree draw's count is past its rows: the click where the crown of trees#73105 enters the frame still names it, so no validation pass zeroed the draws | the merge base (BLOCKED: no such planted program); a build that reports the flag off while its device still validates: the trees draw nothing and the click names what lies behind them |
| AC2 `#3524.86902329` no row past the batch's last | `ac2-bound`, first (`fullListProblems`, `boundProblems`, `rowsDrewProblems`) | The full list (Fixtures) as shipped is the frame drawn with the count at the rows: the cull reports one batch whose count is its 1,024 rows. Under `compact_rows_plus_one` the frame's pixel hash equals it, with occlusion on and with it off, the cell of agents#0 names nothing, and agents#1 and agents#1023 still draw. As shipped, the list one short hashes as the full one | the merge base (BLOCKED: no such planted program); a change with no bound (agents#0 shows and the hash moves); a bound that cuts to nothing or lets the backend zero the draw (the rows don't draw); a bound that raises a count under the rows to the rows (the list one short shows agents#0) |
| | `ac2-bound`, second (`plantFailsProblems`, `rowsDrewProblems`) | Under `draw_count_unbounded` the same check fails, with a finding that names the batch as `indirect_draws` names it, while agents#1 and agents#1023 still draw | the merge base (BLOCKED); a planted draw that is bounded after all (passes the check); a build whose backend zeroed the planted draw (the rows don't draw) |
| AC3 `#3524.d54279e4` a count above `max` | `ac3-dispatch`, first (`flagProblems`, `overMaxProblems`) | In one process on a GPU: the flag reads off, and after a compact that keeps 3,001 of 4,099 elements a worker with `elements: {from: "cull.count", max: 1000}` writes rows 0 to 999 as the CPU's formula does and leaves 0xFFFFFFFF in rows 1,000 to 4,095 | the merge base (the flag isn't read off, FAIL; the dispatch itself is right there); the work with one fault: the invocations' guard reads the count alone, `gid.x >= count[0]` in `emit.rs`'s `compute`, which writes rows 1,000 to 1,023, named by row |
| | `ac3-dispatch`, second (`editedProblems`, `suiteProblems`) | Nothing under `tests/acceptance/484/` differs from the merge base; the flag reads off on this checkout's build; `counted-dispatch.test.ts` runs under vitest and both its tests pass; the build it ran with reads the flag off | the merge base (the flag isn't read off, FAIL, before #484's file is run); an edit to #484's folder; a change under which #484's fixture or its planted `dispatch_without_guard` test fails |
| AC4 `#3524.28011315` frames as on the merge base | `ac4-frames` (`sameFramesProblems`, `controlProblems`) | Each of the forest's 61 frames (6 a second, frames 0 to 60, 960 × 540) and the crowd's frame hashes as the merge base's; and frame 0 under #484's `gpu_cull_by_center` fails the same comparison | passes on the merge base, as it should. Fails on the twin `cull-by-center`, on any change that moves a pixel of those 62 frames, and where the comparison can't fail |
| | `ac4-suite` (`editedProblems`, `suiteProblems`) | Nothing under `tests/acceptance/484/` differs from the merge base, and `crowd.test.ts`, `index-order.test.ts` and `redraft-1637/forest.test.ts` run under vitest with every test passed | passes on the merge base, as it should. Fails on the twin `cull-by-center` (the redrafted forest's kept sets and clicks), on an edit or an added file under #484's folder, on a file that didn't run (BLOCKED) |
| AC5 `#3524.235d7447` the encode time | `ac5-rounds` (`roundsProblems`) | The record cites five rounds of two runs of #3444's harness; each output is kept and is the one cited; the merge base's five are of one build and commit and read the flag on and the device validating, the change's five of another build and read both off; all ten on one Mac, on Metal, on the forest's 100,000 trees and 61 frames with an indirect draw; one run at a time, the side that runs first swapping each round; each `encode_ms` is the median of its own 61 frames; and the median of the five differences, merge base less change, is above 0 | the merge base (BLOCKED: no record); a side whose flag isn't its side's, named by round; one build on both sides; rounds not alternated; a median at or under 0. A reading at a load above the Mac's cores, off mains power or off a reference Mac is INCONCLUSIVE whichever way it reads |
| Scope, third line | `scope-design` (`designProblems`) | The two sentences of surface 5 | the merge base (it says an indirect dispatch is "capped at `max`" and names no one) |

Each judge was also run against planted inputs as a plain node script, 100 checks in all: each passes its good
input and fails each wrong one, naming what the table says.

**The twin.** Criterion 4's two tests pass on the merge base, so the proof lanes need a wrong program they fail on,
and `twins.json` names one: `twins/cull-by-center/lines.json` turns one line of
`crates/deep-scene3d-render/src/cull.wgsl`, `if p.centers == 0u {`, into `if p.centers != 0u {`. The shipped cull then
tests each element's center alone, as #484's planted one does, and the planted one tests bounds. `ac4-frames` fails
on it at frame 0 of the forest, where the crown tree goes, and `ac4-suite` on #484's redrafted forest test. It costs
the proof lanes one build.

## Fixtures

All are generated in `fixtures.mjs`, or are #484's own.

- **The full list.** 1,024 agents, ids 0 to 1,023, one box prototype so one batch, on a 32 × 32 grid seen from above
  at 16 px a metre, 512 × 512, unlit over a dark sky. Two composed operators, as #484's crowd has: `list_state`
  writes `alive[e] = 1` and `index[e] = e`, but `index[0] = 1`; `list` compacts `index` by `alive`, and its
  `instances` output draws `agents` with the count of that step. So the step keeps all 1,024 places, `out` is 1, 1,
  2, 3 … 1,023, and the batch's list for the view holds 1,024 rows: the count is at the rows, and no row names
  agents#0, the batch's first record. agents#1 draws twice, to the same pixels. At the base the cull reports one
  batch `1.1` with count 1,024, and the clicks name nothing at agents#0's cell (8, 504), agents#1 at (24, 504) and
  agents#1023 at (504, 8).
- **Why agents#0.** On Metal the vertex stage reads an instance past its buffer as zeros (the backend's vertex
  pulling, read in the pinned crates), and `mesh_row_vs` reads its record by that word: a row past the batch's last
  draws the batch's first record again. For opaque parts a second draw of a record already drawn changes no pixel,
  so a pixel hash can show a row past the last only where the first record isn't otherwise drawn. That is this
  fixture: under an unbounded count of 1,025, agents#0 appears in its empty cell.
- **The list one short.** The same document, but `index[e] = e` and `alive[0] = 0`: the step keeps 1,023 places, `out`
  is 1 to 1,023, and the count is one under the rows. It draws the same agents as the full list, so the same pixels
  (at the base both hash the same); a step that raised its count to the rows would draw the cleared last row, the
  first record, and agents#0 would show.
- **The count above `max`.** #484's fourth fixture in small, with the count on the other side of `max`: `cull`
  compacts 4,099 values (a prime) by flags set where `(i × 7,919 mod 4,099) < 3,001`, exactly 3,001 of them; `worker`
  has `elements: {from: "cull.count", max: 1000}`, workgroup 256, and writes `(kept[e] × 2,654,435,761 mod 2³²) << 1`
  into `out`, 4,096 rows cleared to 0xFFFFFFFF. The value is even, so a write never hides as the sentinel. 1,000
  isn't a multiple of 256: the fourth workgroup holds invocations 1,000 to 1,023, past `max` inside a workgroup, and
  `out` has rows for every invocation an unbounded count of 3,001 would run. At the base the count reads 3,001, row
  999 is written and rows 1,000 on hold the sentinel.
- **#484's forest and crowd**, from its own helpers: the 100,000 trees over the orbit, and the crowd's frame 0.

## Readings where the issue and the design leave a choice

- **"The app's instance"** is the one `deep_gpu::seam::pick` makes, from which the app's one device is opened (design:
  GPU surface, one device per app). The web player's, the kit's adapter probe, the color check's and the spikes' open
  no device the app draws with, and no test reads them.
- **"Read back from the instance"** is `instance_flags`, read where the pinned wgpu keeps it. A reply can't show
  whether its number was read or repeated, so two tests hold it by what a device without the validation does: a draw
  whose count passes its rows still draws (`ac1-flag`'s second test, `ac2-bound`'s second).
- **"A frame of the forest encodes no validation pass."** wgpu encodes that pass below anything a build of this
  checkout can read. What the pass does can be read: it zeroes a draw whose instance count passes its instance-step
  buffer (`validate_draw.wgsl`). So frame 0 of the forest is drawn under `draw_count_unbounded`, where each tree
  draw's count is its rows plus one, and the trees must still be there. The probe's own word, `indirect_validation`,
  is held on the change's five runs of criterion 5's record.
- **"On the merge base the flag is on, and the test fails."** The test fails there because the merge base reports
  nothing of its flag. The flag read on, back from the merge base's instance, is the probe build's reading, which the
  Proof line asks for and criterion 5's record holds for each of the merge base's five runs.
- **"Its batch's rows"** are the records the batch holds, which is how many rows the buffer the draw binds has. **"The
  frame drawn with the count at the rows"** is the shipped frame of a batch whose list is full. It is compared under
  the planted `compact` with occlusion on, where the occlusion test's compaction writes the count the draw takes, and
  with it off, where the frustum cull's does.
- **A bound never raises a count.** The list one short holds that a count under the rows draws as written. No
  criterion words it; "bounded by its rows" does, and #484's fixtures can't show it, for the reason under Fixtures.
- **"Naming the batch"**: the finding starts `batch <batch> of agents in the view`, with `indirect_draws`' `batch`.
- **"With the flag off"** in criterion 3 is read in the process that runs the dispatch, and on the build #484's
  fixture ran with. The dispatch runs on any GPU the binary opens ("Any machine for the counts and the bound");
  #484's file is macOS's.
- **"#484's fourth criterion's fixture passes unchanged"** is its file whole, both tests, with #484's folder as the
  merge base has it. A file added there counts as a change: vitest would run it as part of the suite.
- **"Over the 10 s orbit"** is #484's sampling: 6 frames a second, frames 0 to 60, as its helpers' `ORBIT` has it.
  The crowd doesn't move; its frame is frame 0, the one #484's crowd test draws.
- **"As on the merge base"** and **"each read before and after on one machine at one time"**: with `DEEP_3524_BASE`
  both builds draw in one test. The recording is the same reading taken earlier on one machine; it is refused on any
  other machine or macOS build, and once the merge base's program is no longer the recorded commit's. A reader makes
  it again in a checkout of the merge base with `DEEP_BIN_DIR=<its debug build> node
  tests/acceptance/3524/record-merge-base.mjs <file>` and compares.
- **"Five alternated rounds … lower … by the paired differences' median"** is: a round is one run of each side; the
  difference is the merge base's `geometry.encode_ms` less the change's; their median, nearest rank, is above 0.
  "Drafted" sets no size. A loaded run counts neither way (design: How we know version 0 works; `judgeLimit`), so a
  record whose runs were taken above the cores, on battery, with the thermal state off nominal or off a reference Mac
  reads INCONCLUSIVE, and AGENTS.md's Delivery says what the implementer does with that. The test takes no run
  itself: the reading is the implementer's, with probe builds of both sides.
- **"The design says who bounds an indirect count"**: the Scope's own words, with the design's name for who, the core.

## Where the issue and the base disagree

- **"Its suite passes unchanged" can't be held whole.** Two of #484's six files don't pass on the merge base on this
  Mac, and `ac4-suite` doesn't run them. `forest.test.ts`: the shipped `deep-gpu` panics on its seek call
  (`crates/deep-gpu-layer/src/view3d.rs:725`, "attempt to subtract with overflow", exit 101), run once through this
  suite and once directly. `taste.test.ts` wasn't run, since it writes into `docs/evidence/484/`: a probe drew its
  two pictures at the base, and the forest's hashes other than the one `TASTE.json`'s call was made on, so it would
  read INCONCLUSIVE and rewrite a tracked file. Neither is in `scripts/known-failures.json`. The four other files pass
  there. The redrafted forest test still holds the seek from 10 s to 2 s within its orbit.
- **The dispatch is already bounded.** `dispatch_args` caps the workgroups at `max` and the emitted guard reads
  `min(count, max)` at the base, so criterion 3's first sentence holds there but for "with the flag off".
- **#3444's harness always sets the flag's variable.** Its `indirect` mode needs `--flag on` or `off`, and the probe's
  wgpu-core takes that over the instance's own. So a run can't show which value a build's own instance holds; the
  record holds that each side ran with its side's value and read it back, and criterion 1's tests hold the change's
  own instance on a build without the probe.

## What isn't asserted, because no criterion says so

- "In one place", and the noop device's flag: the source's shape, with no behavior of its own.
- An indirect draw into a shadow map or a cascade under the planted `compact`: the full list has no light. The
  forest's frame under `draw_count_unbounded` draws through them and is held only to drawing its trees.
- That the forest's frames under `compact_rows_plus_one` hash as shipped, the bound's own cost, the two pipelines wgpu
  no longer makes at device open, and the size of the encode time's fall.
- `costed_elements` for the count above `max`, a `max` past the cap, and a dispatch on the noop backend.
- What a row past the last draws on any backend but Metal.

## What the implementer adds outside the folder

- `instance_flags` on `adapter`'s reply, and the two planted names in `crates/deep-gpu-layer/src/main.rs`'s
  `Planted`, with whatever carries them to the cull and the draws.
- The design's two sentences.
- `docs/evidence/3524/rounds.json` and the ten outputs, from probe builds of the merge base and of the change made
  as `docs/spikes/3444/probe/README.md` says: two builds beside the change's own, each a copy of the dependency tree.
- Nothing in `scripts/lanes-lists.mjs`: the folder is alone by its own `lane.json`, and no file here takes a time.
- The twin `twins/cull-by-center/lines.json` was written against the base's `cull.wgsl` (its one line matches at one
  place there) and was neither laid nor built by this job. If the change moves that line, the twin is a redraft's.
