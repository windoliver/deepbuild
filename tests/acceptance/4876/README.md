# Acceptance tests for #4876: a run whose evidence helper isn't built reads BLOCKED naming it

Written first and blind, from issue #4876 and base commit `c228d141b`, by a job that never saw an implementation, any
other worktree, branch, stash or pull request. The implementing agent doesn't edit these files (AGENTS.md, Proof); a
dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- The issue: with `target/debug/deep-js-list` not built, a check's run ends `uncounted` with `evidence unreadable: no
  deep-js-list is built under …/target; run cargo build -p deep-js-list first` and the mask `evidence altered report`,
  and the gate reads clean twins INVALID. Scope: such a run reads `missing`/BLOCKED with the helper's name and the
  command that builds it. Proof: a checks-command test that points the helper path at nothing, and the kit case.
- The design section it links, How runs become one of five verdicts (`node scripts/design-section.mjs --issue 4876`):
  Evidence states, evidence missing for a cause outside the code makes the claim BLOCKED.
- At the base, for surfaces only: `packages/checks-command/src/listing.ts` (where `deep-js-list` is found: beside its
  module, in `@deepbuild/deep-hook-<platform>-<arch>`, or under `<checkout>/target/{release,debug}/`) and
  `src/index.ts` (`runCommandCheck`, a run's `outcome`, `mask`, `evidence` and `failures`);
  `packages/checks-command/test/regressions.test.ts` (how a supervisor is opened for a run);
  `packages/conformance/src/bin.ts`, `gate.ts` and `gate-play.ts` (`gate run --case`, the line per play, and the files
  of the checkout a play reads); the seeded-bug case in `packages/conformance/fixtures/gate/`;
  `packages/cli/test/kinds.test.ts` (a scratch copy of the built packages, so the copy's `target/` is what the test
  puts there); `scripts/twins-lint.mjs` and `scripts/proof-runs.mjs` (twinOverlay) for the twin format.

## Run them

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH scripts/lease cargo build -p deep-hook -p deep-evidence -p deep-js-list
scripts/lease npm run build --workspaces --if-present
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/4876 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/4876/tsconfig.json
```

Each test clones every top-level entry of the checkout except `.git`, `node_modules`, `target` and `tests` into a
temporary folder. The built packages read `adapters/`, `crates/deep-hook/default-rules.json` and `package-lock.json`
from their checkout. The test then links `node_modules/@deepbuild/*` to the copies and every
other `node_modules` entry to the checkout's, and puts in the copy's `target/debug/` only the helpers the test names,
copied from this checkout's `target/debug/`. A helper this checkout hasn't built, or a package it hasn't built, makes
the test fail with a message starting `BLOCKED:` naming it, never a pass. The kit plays start hubs and take minutes;
the lane is in `lane.json`. Each test removes its copies.

## The tests

| Criterion | File | Test | What it checks |
| --- | --- | --- | --- |
| AC1 `#4876.b156af50` | `ac1-blocked-naming-helper.test.ts` | `… a command run of seeded-bug's fixed cart test …` | The Scope line on the smallest surface: `runCommandCheck` from the copy with no `deep-js-list` (only `deep-hook` and `deep-evidence` in its `target/debug/`), on the seeded-bug case's `fix` tree with `node --test test/cart.test.js`, ends `missing`, its mask is not `evidence altered report`, and its text names `deep-js-list` and `cargo build -p deep-js-list` |
| AC1 `#4876.b156af50` | `ac1-blocked-naming-helper.test.ts` | `… the kit plays seeded-bug from a checkout with no deep-js-list built …` | `deep-conformance gate run --case seeded-bug` from the same kind of copy: the twin's line reads gate outcome `BLOCKED` and its reasons name `cargo build -p deep-js-list` |
| AC2 `#4876.b14a5e4f` | `ac2-passes-when-built.test.ts` | `… with deep-js-list built under target/debug …` | The same play from a copy whose `target/debug/` holds `deep-js-list` too: the twin reads `PASS`, judged `PASS` |

## Planted twins

`twins.json` maps each criterion to a twin kept as its wrong lines over `packages/checks-command/src/listing.ts`:

- AC1, `missing-names-no-command`: the error for an unbuilt `deep-js-list` drops `run cargo build -p deep-js-list
  first`. A fix that reads the run missing but doesn't name the command reads as this twin; both AC1 tests fail on it.
- AC2, `helper-always-missing`: `deep-js-list` reads as not built even when it is. A fix that reads every run BLOCKED
  reads as this twin; the AC2 test fails on it, its twin reading BLOCKED rather than PASS.

Both find a line of the base's `listing.ts`. If the change leaves `listing.ts` untouched or rewrites that line, the
twins can't be laid; relaying them goes to a blind redraft, never an edit.

## The base run

See `BASE-FAILURE.txt`.
