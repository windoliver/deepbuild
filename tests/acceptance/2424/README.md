# #2424 acceptance tests: the grid floor stands above chance

Blind acceptance tests for windoliver/deepbuild#2424, written at base `24996ee784` from the issue, the design (Scenes,
physics and the canvas core; Generation job; Check input: pixel kinds), `AGENTS.md` and the base's code and tests. No
implementation of #2424 was seen. The drawing job is driven as `../2373/pixel/` drives it: a real hub through the 125
world helper, `deepbuild/meshgen` with a loopback provider delivering `frame_0`, `packages/jobs/asset-tools` beside it.
Every fixture is built in code from a seed and pinned by its pixel hash (`pixelHash` of `../2373/pixel/helpers.ts`).

| AC | ID | Test | What it reads |
|---|---|---|---|
| AC1 | `#2424.8c96536d` | `pixel/ac1-chance.test.ts` | `made_by.snap.chance` of three done jobs on 1,024 px pictures of 16, 8 and 4 px blocks (seeds 24241 to 24243), asked as 64, 128 and 256 px: 0.5625, 0.625 and 0.75 within 0.001, with `block` |
| AC2 | `#2424.e8f4d929` | `pixel/ac2-noise.test.ts` | the `pixel.no_grid` refusal of one 1,024 px picture of per-pixel seeded palette noise (seed 24240) asked at each block size: it names the frame, the support and the chance, the chance is the block's, and the support is within 0.03 of it |
| AC3 | `#2424.267594b9` | `pixel/ac3-second-bound.test.ts` | the refusal of a 1,024 px picture whose top half is 4 px blocks and bottom half cells cut at seeded places (seed 24245) asked as 256 px: `pixel.no_grid` naming the frame, a support over 0.8 and a chance of 0.75, (support − chance) ÷ (1 − chance) under 0.6; no PNG added to the evidence store and no `frame.0` stored |
| AC4 | `#2424.d46235dc` | `pixel/ac4-same-frame.test.ts` | #2373's recorded 1,024 px result (`recorded1024`, 16 px blocks, edges 2 px soft) asked as 64 px: `frame.0`'s sha256 and its stored bytes equal the merge base's `a34df9f8…20ef3fe` |
| AC5 | `#2424.832b189a` | `budget/ac5-budget.test.ts` | a budget task in `benchmarks/tasks/` naming the criterion, run once with the load; always INCONCLUSIVE here, the verdict is the reference Mac's in the local preflight against the merge base |

`twins.json` names the planted jobs the implementer lays as twins: `chance-strictly-nearer` (counts a place only when
it is nearer than a quarter block, so 16 px reads 0.4375) fails AC1, and `floor-only-0.8` (holds only the 0.8 floor, so
the AC3 picture is snapped and its frame stored) fails AC3.

Pinned at the base with plain node over `packages/jobs/meshgen/tool/pixel.mjs` and `png.mjs`: the AC4 frame is
`snapped(png(result), [64, 64], PALETTE).bytes`, which `hosted.mjs` stores as `frame.0` unchanged. The AC3 picture has
245,114 change places in its 4 px half and 247,196 in its seeded half; counting a place a quarter block away as near, it
measures a support of 0.875, so 0.499 by the second bound.

## Run it

```
npm ci && npm run build --workspaces
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/2424/pixel --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/2424/budget --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
```
