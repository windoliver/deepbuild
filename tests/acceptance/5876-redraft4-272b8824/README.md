# Fourth blind redraft of #5876's first criterion (`#5876.272b8824`)

Written blind from issue #5876's body, the design sections it links (The cost model, Meter and degrade ladder, Frame
budget, Check input: playtest, Check input: logic kinds), AGENTS.md, the base worktree (main `4077ca4f52` less #5876's
work) and the coordinator's brief: the owner's ruling of 2026-12-28 on "the measured drop", and earlier drafts'
readings as facts about fixtures. No implementation of #5876 and no other `tests/acceptance/5876*` folder was read.
At the base, for surfaces only: `tests/acceptance/5984/helpers.ts` and `6229/helpers.ts` (scene documents, the look,
`deep-show run`, `presentedFailures`), `526/gpu/helpers.ts` (the leased build), `1173/puffs-redraft-helpers.ts` (a
puff's `size` in px), `packages/hub/src/tools.ts` (`deep_query`'s `what` list) and `scripts/lanes-lists.mjs`.

## The surface

`deep-show run`: one scenario per read, `deep_show` of one document, then
`deep_query {what: "frame_cost", of: {t: "2s"}, window: 120}`. Each read is its own process, so only one document
is shown while it measures. A document that isn't presented fails, printing the show's outcome and issues; a read that
says INCONCLUSIVE anywhere fails with `INCONCLUSIVE:`, never passes.

## The fixtures

- **Speck and haze** (`hazeDoc`): 1920 × 1080, a camera 10 m out at 30° and one 1 cm box, in the `figure` class
  tightened by `budget.frame_gpu_ms: 0.5`. With the plant, a `particles@1` item of 8 puffs from that box, each 2,400 px
  across at full resolution and 0.1 opacity, every one alive over the read's window, so each pixel is shaded eight
  times. Without it, the same scene less the item (and less the `effects` module it needs).
- **Unseen boxes** (`unseenDoc`): the same, `figure` untightened, with 2,400 boxes 20 cm across 10 m behind the
  camera. The cost model's item term (about 0.375 µs an item, from the bench's two largest grids) charges them
  about 0.9 ms, above the puffs' estimate, while they draw nothing in view.

## Tests

| File | Asserts |
|---|---|
| `first-row.timed.test.ts` | From the reads with and without the haze: the haze is exactly one pass of its own (in the read with it, not in the read without it); the frame's GPU p95 is over 0.5 ms with it and within 0.5 ms without it (both frames' p50 and p95 and the limit printed otherwise); the first row is that pass; its `saves_ms` is within 25% of the frame's measured GPU p50 with it less without it |
| `ranks-by-estimate.timed.test.ts` | On the unseen boxes: the honest read ranks the haze's pass first while the row with the largest `saves_ms` is another (the estimate and the measurement disagree); a read under the scenario's `planted: "frame_cost_ranks_by_estimate"` fails the first-row check, the failure naming the row it put first and the haze's pass |

## Run

```sh
scripts/lease npm ci
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/5876-redraft4-272b8824 --testTimeout=7200000 --no-file-parallelism
```

On the reference Mac under the GPU lease; anywhere else the read is INCONCLUSIVE and the tests fail saying so.
