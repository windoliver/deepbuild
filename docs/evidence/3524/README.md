# Issue 3524: verification status

Part of #3524. AC4 and AC5 remain open; this is not a complete acceptance claim.

## PR update

For PR delivery, main was merged once more at
`a84263573140870c68c2e9ad8cca85d2641c40a8`. The one conflict was the
planted-name lookup in `deep-gpu-layer/src/main.rs`; the resolution keeps
both main's pass-fixture names and this issue's culling names.

The behavioral results below describe `fba476814`, not this newer merge.
GPU suites, the pixel comparison, performance rounds and wasm32 were not
rerun on the PR head. The user requested PR delivery with the affected
timeout noted rather than rerunning it. Those missing checks remain
unverified, not passes.

At this PR update, `git diff --check origin/main` passed and all 17 blind
suite hashes matched. A targeted `rustfmt --check --edition 2021 --config
skip_children=true crates/deep-gpu-layer/src/main.rs` exited 1: it wants
`mod particles;` before `mod passes;`. That ordering is unchanged from
`origin/main`; the conflict resolution changes only the planted-name chain.
`node scripts/repo-rules.mjs` on this newer merge exited 1 with ten home-path
findings in untouched main evidence:
`docs/evidence/3298/before-lane-pass-A.txt` (lines 1-4 and 47-48) and
`docs/evidence/3298/before-lane-whole-suite.txt` (lines 1-2 and 41-42).
There were no findings in this issue's files. The earlier exit-0 result below
describes the older merge only.

## Program and checks

- Implementation: `8d3756512c874b2b34d768eb1e1fb704dd9ac146`.
- Merged program: `fba476814`, with main at `254bdc87c7f2fc34676193463ee2e685b67a43df`.
- Blind acceptance suite: `f993510948da158cd1d4405ca67e1c099da83bb9`.
  All 17 files still match the original SHA-256 manifest, checked on 2026-11-28.
- Merged debug build: SHA-256 prefix `c9c7873d`, completed on 2026-11-27 at 23:32.
- The merged acceptance run started at 23:43:40 and finished its runnable files
  at 23:52:00 on 2026-11-27. Files ran individually through
  `throttle test --wait 10`, with `DEEP_BIN_DIR` pointing to that build.
  Recorded load averages were 27-46.

The implementing job did not edit the acceptance tests or #484's tests.

## Requirement, change and proof

| Requirement | Change | Result on merged program |
| --- | --- | --- |
| AC1: turn off indirect validation on the app's instance and read its flags back | `deep_gpu::seam::instance` removes `VALIDATION_INDIRECT_CALL`, is shared with noop, and carries the created instance's flags to the adapter reply | PASS: `ac1-flag.test.mjs`, 2 tests; the Metal forest also draws under the unbounded-count plant |
| AC2: bound a GPU-written draw count by its batch's rows | The `draw_count` compute step writes `min(count, arrayLength(rows))` into indirect arguments after compaction, on the frustum and occlusion paths; the row binding has an explicit size to exclude vertex-buffer padding | PASS: `ac2-bound.test.mjs`, 2 tests; equal pixels with occlusion on and off, the short list remains short, and the unbounded plant is detected |
| AC3: retain the compute dispatch bound at `max` | Existing dispatch argument generation and invocation guard remain unchanged | PASS: `ac3-dispatch.test.mjs`, 2 tests, including #484's unchanged counted-dispatch file |
| AC4: preserve #484's forest/crowd pixels and suite | No intentional visual change; culling still produces the same rows | INCONCLUSIVE overall: selected suite files pass, but the post-merge pixel comparison could not run because the merge-base build did not finish |
| AC5: lower geometry encode time over five alternated rounds | Removal of wgpu's indirect validation | BLOCKED: no five-round evidence from the merged program and its merge base |
| Scope: document who bounds the counts | GPU operator and instance design text names the core's own bounds | PASS: `scope-design.test.mjs`, 1 test |

AC2's negative control identifies batch `1.1` of `agents`: under
`draw_count_unbounded`, its frame hashes
`4ca26e890377a47dd4c9daff938c3687fed09f1a08f0845e871638f1174ff591`,
not the bounded frame's
`7b2dc13f41a2a710f62e1676df28280c83152e195d6b71f3b261937ed4055772`.
The click at `(8, 504)` names `agents#0` instead of nothing.

AC3 writes rows 0-999 for a count of 3,001 and `max: 1000`, leaving
rows 1,000-4,095 at sentinel `0xFFFFFFFF`.

## Incomplete proof

`ac4-suite.test.mjs` passed on the merged program:

```text
vitest exited 0; crowd.test.ts 9 s, index-order.test.ts 17 s, redraft-1637/forest.test.ts 228 s
tests 1; pass 1; fail 0
```

That test deliberately covers only files that passed on the original base.
As the blind suite's README documents, #484's `forest.test.ts` panics on the
base with `attempt to subtract with overflow`; `taste.test.ts` was not run
because its base pictures do not match the recorded taste evidence and it
writes tracked evidence. A selected-suite pass is not a whole-suite pass.

The pre-merge `ac4-frames.test.mjs` passed all 61 forest frames and the crowd
frame against the original base, and detected the center-cull plant at frame 0.
That comparison does not prove equivalence after merging newer main.
The newer base's debug build never completed; no build process remained when
the session resumed on 2026-11-28. The one-hour test budget expired, so the
build and pixel comparison were not restarted.

Available performance probe builds are for the old pair `22be933ef` and
`8d3756512`, not the merged program and `254bdc87c`. No stale timings are
presented as current evidence. `rounds.json` is absent. The preliminary
single off reading does not prove an improvement or AC5.

The wasm32 `deep-player` check was not run.

## Static and affected checks

On 2026-11-28:

- `git diff --check 254bdc87c HEAD`: exit 0.
- `node scripts/repo-rules.mjs`: exit 0.
- `node scripts/size-ratchet.mjs`: exit 1, only untouched main files:
  `benchmarks/canvas.mjs`, `crates/deep-app/src/record.rs`,
  `crates/deep-app/src/views.rs`, `crates/deep-hook/tests/cli.rs`,
  `packages/asks/src/index.ts`, `packages/extension-host/src/host.ts`.
- `node scripts/comment-ratchet.mjs`: exit 1, only untouched main files:
  `crates/deep-hook/src/actions.rs`, `packages/hub/src/core.ts`,
  `packages/hub/src/hookmap.ts`, `packages/hub/src/mcp-operations.ts`,
  `packages/hub/src/search.ts`, `packages/hub/src/tools.ts`,
  `packages/reading/src/index.ts`, `scripts/lanes-lists.mjs`,
  `scripts/lanes.mjs`, `scripts/repo-rules.mjs`, `scripts/search-reading.mjs`.

Rust formatting passed after the merge in the preceding session.
The earlier `scripts/affected.mjs` run was stopped when the test budget
expired, before any check job started. Its final output was:

```text
BLOCKED affected: 0 new, 0 already failing on main, 1128 inconclusive or blocked, 0 listed skips, 0 passed, in 3041 s at load 207; no job started
```

There was no `WIDE` or `INCONCLUSIVE` summary line in that log.
The affected result is INCONCLUSIVE, not PASS, and was not rerun.

The diff is larger than the 400-line guideline because it includes the
unchanged, independently written 17-file blind suite and its base/control
evidence. The original implementation and design change was 9 files, +129/-38 lines;
splitting those acceptance checks away would separate the required proof
from the behavior they check.
