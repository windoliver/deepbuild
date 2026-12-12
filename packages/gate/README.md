# @deepbuild/gate

## What it is for

The core's gate runner (#29): which stops and calls make a claim, the floor every claim passes before any check runs, head trust, the lanes and queue on a virtual clock, and the real runs under `cpu.slot` leases. What calls it: the hub, from its stops. `packages/hub/src/stop-judging.ts` reads a stop as a claim through `claimsFor` and holds it to the floor's `validityGate`; `packages/hub/src/gate-runner.ts` runs the claim's checks, reads whose checks count through `ownChanges` and sets a timing check's failed run aside under load through `setAsideUnderLoad`, the rule `runTiming` keeps. Checks-command reads its masked-exit rule and its control format, the hub's shared runs that format, github its head trust, checks-journey the tree a stack served and config-eval its error shape. Only tests call `lockDefinition`, `recomputeHash`, `floor`, `checkSource`, `runTiming`, `executeClaim`, `runHeavy`, `verdictMemory`, `pushRecordKit`, `runPushRecordKit` and `simulate`: the hub keeps its own definition hash (`packages/hub/src/ask-tasks.ts`) and its own scheduling, and #1982 tracks moving the hub onto them or taking them out.

## Where new code goes

- `src/claims.ts`: claim intake; `src/floor.ts`: the validity gate and definition hash; `src/own.ts`: whose checks count; `src/head.ts`: head trust.
- `src/scheduler.ts`: the lanes and queue, a pure function on a virtual clock; `src/exec.ts`: snapshots, checkouts and real runs; `src/stack.ts`: the tree a stack served.
- `src/claim.ts`: a claim's verdict from its checks' command runs (#30), the run records by their fields in, the engine's verdict out.
- `src/price.ts`: a definition's price (#325), its paid checks each priced by the lookup it is handed, and their total; `src/stalls.ts`: the stalled-claim rule (#325), one task's count of send-backs and open items.
- `src/checkouts.ts`: snapshots, temporary checkouts and base-commit runs (#31); `src/open.ts`: what a claim leaves open (#323); `src/size.ts`: a change's size and scope (#324); `src/kinds.ts`: a check kind's admission (#68).
- `src/silencers.ts`: the list of directives that silence a tool in a source file (#1522), kept like `src/mask.ts`'s masked-exit list and read as comment tokens (Rust's `allow` attributes as code outside strings and comments). `runClaim` reads the claim's diff from its merge base for one added or widened; each `command` check whose command names a tool it silences (in its own words, in a package script it runs, or behind a wrapper such as `make` or a shell script, which may run any tool), and whose run passed, runs once more in the claim's checkout with the directive taken out, or the widened one back in its base form, and the files are put back after. A failure there is the check's failure, named in `reasons` with the directive's file and line and the error it hid; only a `waivers` entry you approved with that exact text keeps the pass. `ClaimRun.directives` lists each directive with what it hid. It is in the core because `runClaim` owns the checkout the second run needs and the verdict it changes; an extension can do neither (invariant 3). The hub's gate runner makes the same second run for a session's stop through `silencers` and `bare` on the checkout service, and judges it with `unhidden`, `waivedByYou` and `hiddenReasons`, so both paths read one list and one rule.
- Regression tests go in `test/`; the acceptance suites are `tests/acceptance/29` and the claim halves of `tests/acceptance/30` (never edited), plus hub tests such as `packages/hub/test/gate-stop.test.ts`.

## What it may import

Core: only `@deepbuild/contracts`, `@deepbuild/leases`, `@deepbuild/verdicts`, `node:` built-ins and `yaml` (`src/size.ts` reads a compose file's services), through public entries, plus types alone from `@deepbuild/conformance` (the check.kind@1 fill `src/checkouts.ts` runs) and `@deepbuild/supervisor` (the `Supervisor` it is handed). The core never imports an extension (checks-command included), nor the hub, CLI or app.

## Deviations

- `src/mask.ts`: the one masked-exit rule the core holds, moved here from `@deepbuild/checks-command` (#30), which now reads it from the core; keep it here.
- `src/controls.ts`: the control's marker and blocks, moved here from `@deepbuild/checks-command` (#5493) so the hub's shared runs strip controls from a run's key without importing an extension; checks-command writes controls with it.
