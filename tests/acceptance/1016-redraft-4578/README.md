# Blind redraft for #4578 of #1016 AC3, `tests/acceptance/1016/recovery.test.ts`

Written blind: this job saw only issue #4578, the design as #4578 changes it, the base commit `6616e1fa6` (origin/main)
and the original suite. It never saw an implementation of #4578. The implementing agent doesn't edit these files
(AGENTS.md, Proof). The original folder is unchanged.

Criterion kept: AC3 `#1016.4d1dc510`, "Recovery after a kill. A build is killed with SIGKILL while it holds tokens. Once
no leased command is running, the pipe holds all 11 tokens again within 2 s. While another leased build runs, no token
is added. A planted refill that tops up the pipe while a build runs puts more than 11 jobs in flight and fails, naming
the sample."

## Why a redraft

The original asserts that both builds are given the same named pipe and that no read of that pipe, after A's kill and
while B runs, holds more tokens than the first. Under #4578 (design, Lease: the job pool paragraph, and "Job tokens stay
in pipes, one a build"), each `jobs: jobserver` build gets a make jobserver of its own, lent tokens from the pool's pipe
`<hub folder>/jobserver`, and a killed build's tokens go back to the pool "as soon as its process group is proven gone,
whatever other builds still run, and its pipe goes with it". So the same-pipe check and "no token added while B runs"
contradict the new design, and the original fails a correct #4578.

## What changed, and what was kept

- Kept: the world, the stand-in `holder`, the repo entry, 12 cores (a pool of 11), A takes 6 and B takes 2, A's group
  killed with SIGKILL, reads every 250 ms for 3 s while B runs, B let end, the 2 s refill read every 200 ms, the wrong
  program `DEEP_HUB_PLANT=refills-while-running`, and its failure naming "sample" and "more than the pool's 11". All
  imported from `../1016/helpers.ts` and `../1016/fixtures/standin.mjs`.
- Changed: each build must be given a fifo of its own in `MAKEFLAGS` and `CARGO_MAKEFLAGS`, neither the pool's pipe
  itself, and A's differs from B's. "While another leased build runs, no token is added" is read as #4578 reads it:
  tokens the hub lends into B's own pipe, or puts back in the pool's pipe from A, are not added. What stays is the bound
  on tokens out: at each read, the pool's pipe plus B's pipe plus the 2 B holds is at most 11. A's pipe is gone with it,
  and A holds nothing once killed, so they add 0. "The pipe holds all 11" is the pool's pipe `<hub folder>/jobserver`.
- The pool's pipe and B's pipe are read in one pass: every byte drained from both without waiting, then written back to
  the pipe it came from (`pipes.ts`), so a token the hub moves from one to the other between two reads isn't counted
  twice.
- The hub and every `deep lease` read memory pressure as `normal` from a file (`DEEP_TEST_MEMORY_PRESSURE_FILE`), so
  the machine's real level can't hold tokens back and change the count. The original read the real level.

## What the tests assert

1. Main test, in this order: A and B each report their fifo and the counts they took (6, 2); at each of the ~13 reads
   while B runs, pool + B's pipe + 2 ≤ 11, else it fails naming the sample; A and B were given different pipes, neither
   `<hub folder>/jobserver`; B exits 0; from B's `deep lease` exit, the pool's pipe reads exactly 11 within 2000 ms.
2. Twin: the same run with `DEEP_HUB_PLANT=refills-while-running` (the hub tops the pool's pipe up to its count while a
   build runs). With B holding 2, a pool topped up to 11 makes pool + 2 ≥ 13 > 11, so the in-flight check must fail,
   naming "sample" and "more than the pool's 11".

## Base behavior

At the base every build joins the pool's pipe itself. The main test's in-flight bound and 2 s refill hold there, and it
fails at "each build gets a make jobserver of its own (#4578): A was given the pool's pipe … itself", the per-build pipe
this redraft depends on. The twin passes: the base's plant fills the pool's pipe to 11 while B holds 2
(BASE-FAILURE.txt).

## What was read

Issue #4578 (its file in the job's temp folder); `node scripts/design-section.mjs --issue 4578 --all` (Lease and its
decisions); `AGENTS.md`; issue #1016's AC3; `tests/acceptance/1016/` (README, recovery.test.ts, helpers.ts, standin.mjs,
BASE-FAILURE.txt); `scripts/lanes-lists.mjs` (`LANE_FILE`); at the base, `packages/hub/src/heavy.ts` (`JobPool`, its
refill and the plant) and `packages/hub/src/core.ts` (the pool's path) to learn the surfaces.

## How to run

```sh
npm ci && npm run build --workspaces
cargo build -p deep-hook --locked
node node_modules/vitest/vitest.mjs run tests/acceptance/1016-redraft-4578/recovery.test.ts --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/1016-redraft-4578/tsconfig.json
```

Needs rustup's pinned toolchain (`rust-toolchain.toml`) found by `rustup which`, as #1016's world does. `lane.json` puts
the folder on the alone line. The base run (BASE-FAILURE.txt) used Node 26.14.0 from `/opt/homebrew/bin`: no Node 24 is
installed on this machine.

## Files

- `recovery.test.ts`: the main test and its twin.
- `helpers.ts`: `NormalPressureWorld` (#1016's world with pressure read as normal), `pipeGiven`, `eachBuildHasItsOwnPipe`.
- `pipes.ts`: `poolPipeOf` and `tokensAcross` (also used by `../2648-redraft-4578/`).
- `lane.json`, `tsconfig.json`, `BASE-FAILURE.txt`.
