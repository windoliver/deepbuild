# Blind redraft for #4578 of #1411 AC3, `tests/acceptance/1411/floor.test.ts`

Written blind: this job saw only issue #4578, the design as #4578 changes it, the base commit `6616e1fa6` (origin/main)
and the original suite. It never saw an implementation of #4578. The implementing agent doesn't edit these files
(AGENTS.md, Proof). The original folder is unchanged.

Criterion kept: AC3 `#1411.36f7169d`, "A held-back pool never reaches 0 tokens, so a running build always finishes".

## Why a redraft

The original reads, once the build has ended at `critical`, the fifo the build was given in `MAKEFLAGS`. Under #4578
(design, Lease: the job pool paragraph) each build gets a make jobserver of its own, and "a build's tokens … go back to
the pool as soon as its process group is proven gone … and its pipe goes with it". The build's fifo is then gone, so the
original's read of it fails a correct #4578 on a missing file, not on the criterion. The free tokens live in the pool's
pipe, `jobserver` in the hub's folder, so that is what this redraft reads.

## What changed, and what was kept

- Kept: #1411's world (9 cores, a pool of 8; the level scripted through `DEEP_TEST_MEMORY_PRESSURE_FILE`), the stand-in
  `jobbuild` with `DH1411_TAIL=10`, the level turned `critical` with no more than 1 out within 15 s and held 3 s, the
  build let go there and exiting 0 within 120 s, the reads every 200 ms for 3 s once it has ended, the level still
  `critical`, and the wrong program `holds-back-every-token` with its failure naming "never reaches 0 tokens". All
  imported from `../1411/helpers.ts` and `../1016/helpers.ts`.
- Changed: the reads after the build ended are of the pool's pipe `<hub folder>/jobserver`, not the build's fifo.

## What the test asserts

1. Main test: the build is given a fifo; all 8 out at `normal`; at `critical` no more than 1 out within 15 s and none
   over 1 for 3 s; let go, the build exits 0 within 120 s; then each read of `<hub folder>/jobserver` every 200 ms for
   3 s holds at least 1 token. A read of 0 fails, naming "never reaches 0 tokens".
2. Twin: the same run with `DEEP_HUB_PLANT=holds-back-every-token` (at `critical` the pool holds back the last token
   too). Once the build has ended the pool's pipe holds 0, so the main assertions must fail naming "never reaches 0
   tokens".

## Base behavior

At the base every build joins the pool's pipe itself, so the build's fifo and `<hub folder>/jobserver` are one pipe and
this redraft reads what the original read. It doesn't depend on per-build pipes, and both tests pass at the base
(#1411 is merged there): the pool's pipe held 1 at every read, and 0 on the twin (BASE-FAILURE.txt).

## What was read

Issue #4578; `node scripts/design-section.mjs --issue 4578 --all`; `AGENTS.md`; issue #1411's AC3;
`tests/acceptance/1411/` (README, floor.test.ts, helpers.ts, fixtures/standin.mjs, BASE-FAILURE.txt);
`tests/acceptance/1016/helpers.ts`; `scripts/lanes-lists.mjs`; at the base, `packages/hub/src/heavy.ts` and
`packages/hub/src/core.ts` (the pool's path `<hub folder>/jobserver`).

## How to run

```sh
npm ci && npm run build --workspaces
cargo build -p deep-hook --locked
node node_modules/vitest/vitest.mjs run tests/acceptance/1411-redraft-4578/floor.test.ts --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/1411-redraft-4578/tsconfig.json
```

rustup's pinned toolchain must be findable (#1016's world). `lane.json` puts the folder on the alone line. The base run
used Node 26.14.0 from `/opt/homebrew/bin`: no Node 24 is installed on this machine.

## Files

`floor.test.ts`, `lane.json`, `tsconfig.json`, `BASE-FAILURE.txt`.
