# Blind redraft for #4578 of #2648 AC4, `tests/acceptance/2648/pipe.test.ts`

Written blind: this job saw only issue #4578, the design as #4578 changes it, the base commit `6616e1fa6` (origin/main)
and the original suite. It never saw an implementation of #4578. The implementing agent doesn't edit these files
(AGENTS.md, Proof). The original folder is unchanged.

Criterion kept: AC4 `#2648.26092d61`, "With one leased command running and then ended, the job pool's pipe holds its
full count again at once, and with none running for 60 s nothing writes to it. The planted `refills-while-running`
still fails as it does today".

## Why a redraft

The original is BLOCKED unless the leased build joins `<hub folder>/jobserver` itself, and it fails if any read of that
pipe while the build runs holds more than the 2 the build left. Under #4578 (design, Lease: the job pool paragraph, and
"Job tokens stay in pipes, one a build") each `jobs: jobserver` build gets a make jobserver of its own, lent tokens from
the pool's pipe, which "holds the free tokens" and "is filled to its count once no leased command runs". A correct
#4578 never gives the build the pool's pipe, so the original can't pass on it.

## What changed, and what was kept

- Kept: #2648's world and hub (5 cores, a pool of 4; pressure read as `normal` from a file), the stand-in
  `fixtures/holder.mjs` (takes 2 tokens from the pipe its `MAKEFLAGS` names and ends without giving them back), 12 reads
  250 ms apart while it runs, "at once" as the first read after its `deep lease` exits, the 60 s watch of the pool's
  pipe's modification time every 250 ms, the twin `refills-while-running` and its failure naming "while the leased
  build ran" and the sample. All imported from `../2648/helpers.ts` and `../2648/fixtures/`.
- Changed: the build must join a pipe of its own, not `<hub folder>/jobserver` (checked after the reads, so the twin
  still reaches them). "While it runs no token is added" is read as #4578 reads it: a token the hub lends into the
  build's own pipe is not added. What stays is the bound on tokens out: at each read, the pool's pipe plus the build's
  pipe plus the 2 it holds is at most 4. Both pipes are drained in one pass and written back
  (`../1016-redraft-4578/pipes.ts`), so a token moved between them between two reads isn't counted twice.
- "The job pool's pipe" in the criterion is `<hub folder>/jobserver` throughout.

## What the tests assert

1. Main test: before any lease, the pool's pipe holds 4 (else BLOCKED); the build reports a fifo and that it took 2
   (else BLOCKED); at each of 12 reads 250 ms apart, pool + build's pipe + 2 ≤ 4, else it fails naming "while the leased
   build ran" and the sample; the build's fifo isn't `<hub folder>/jobserver`; let go, its `deep lease` exits 0; the
   first read after that of the pool's pipe holds exactly 4; for the next 60 s the pool's pipe's modification time
   never moves, the hub still running.
2. Twin: the same run on `DEEP_HUB_PLANT=refills-while-running` (the pool's pipe topped up to its count while a leased
   build runs). The pool's 4 plus the 2 held is 6 > 4, so it must fail while the build runs, naming the sample.

## Base behavior

At the base the build joins `<hub folder>/jobserver` itself. The in-flight bound holds there, since the build's pipe is
the pool's (the one pass reads it twice but drains it the first time, so it adds 0). The main test fails there at "was
given the job pool's pipe … itself", the per-build pipe this redraft depends on. The twin passes: the base's plant
tops the pool's pipe up while the build runs, failing at sample 2 (BASE-FAILURE.txt).

## What was read

Issue #4578; `node scripts/design-section.mjs --issue 4578 --all`; `AGENTS.md`; issue #2648's AC4;
`tests/acceptance/2648/` (README, pipe.test.ts, helpers.ts, fixtures/holder.mjs, BASE-FAILURE.txt);
`scripts/lanes-lists.mjs`; at the base, `packages/hub/src/heavy.ts` and `packages/hub/src/core.ts`.

## How to run

```sh
npm ci && npm run build --workspaces
cargo build -p deep-hook --locked
node node_modules/vitest/vitest.mjs run tests/acceptance/2648-redraft-4578/pipe.test.ts --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/2648-redraft-4578/tsconfig.json
```

`lane.json` puts the folder on the alone line. The base run used Node 26.14.0 from `/opt/homebrew/bin`: no Node 24 is
installed on this machine.

## Files

`pipe.test.ts`, `lane.json`, `tsconfig.json`, `BASE-FAILURE.txt`.
