# #5381 acceptance tests: exclusive bounds in job params schemas

Blind tests for windoliver/deepbuild#5381 (a job kind's `exclusiveMinimum` and `exclusiveMaximum` go unchecked), written
from the issue, its design section and the base commit `fe5c2e690b` only.

## What was read

- The issue's body as of Dec 11, 2026 (two criteria). No Oracle page exists for it (404).
- The design section `node scripts/design-section.mjs --issue 5381 --all` prints: Generation job (params checked
  against the provider's pinned schema before the call).
- `AGENTS.md`, `GLOSSARY.md`.
- At the base, for surfaces only: `packages/extension-host/src/job-kinds.ts` (`kindOf`, `paramsOf`),
  `packages/extension-host/src/jobs.ts` (`jobParams`), `packages/extension-host/src/host.ts` (`deep.registerJob`,
  `install`), `packages/extension-host/src/action-schema.ts` (`unchecked`), `packages/contracts/src/validate.ts`
  (`registry`), `packages/contracts/src/lint.ts`, `packages/contracts/src/codegen-rust.ts` (`generateRust`),
  `crates/deep-contracts/src/lib.rs` (`NumberRule`), `packages/jobs/meshgen/index.ts` (the mesh kind's
  `targets.height`), `packages/hub/src/jobs.ts` (`deep_job`'s refusal of params), and the suites reused or followed:
  `tests/acceptance/125/jobs/` (imported read-only), `tests/acceptance/311/rust.test.ts`, `tests/acceptance/104/`,
  `tests/acceptance/3977/` (twin layout) and `scripts/proof-runs.mjs` (`twinOverlay`).

## Criteria

| AC | ID | File | Planted twin |
| --- | --- | --- | --- |
| AC1 | #5381.bd94ac19 | `ac1-registration.test.ts` | `kind-bounds-dropped` |
| AC2 | #5381.291a8169 | `ac2-mesh-height.test.ts` | `params-check-ignores-exclusive` |

AC1 is the issue's disjunction. Each of its two tests installs a package whose code calls `deep.registerJob` with a
kind whose params are `{size: {<field>: {type: number, <keyword>: <bound>}}}` on an in-process extension host (real
record, asks, supervisor and trust, as `@deepbuild/extension-host`'s public entry opens it). A right program either
refuses that install with a message naming the keyword and its path (`size`, then the field, in any notation), or
installs it, and then the kind's params check (`jobParams`) refuses the values at and past the bound and takes one
inside it, the contracts `registry` does the same in TypeScript, and the Rust that `generateRust` makes for
`{type: number, <keyword>: <bound>}`, built as a throwaway crate against `crates/deep-contracts`, reads those values
alike. The values: `exclusiveMinimum: 0` refuses 0 and -1 and takes 0.5; `exclusiveMaximum: 10` refuses 10 and 11 and
takes 9.5. A program that takes neither branch fails at the params check.

AC2 opens the #125 jobs suite's world (`openWorld`: a real hub, `deepbuild/meshgen` installed with its provider on a
loopback server this process serves, a standing rule for `gen-hosted@1.0.0`) and runs `deep_job` mesh runs through
`deep mcp`. First a run with `targets.height` 1.8 must be `done` with one `text-to-3d` submit, which shows that a
right-shaped run gets past the paid gate and the plan-window wait in this world. Then `targets.height` 0 and -1 must
each come back `refused` with a reason naming `height`, and the provider must have had no request from the time each
run is sent until it is answered (a run's calls go out before its reply).

## Planted twins

Each is a `lines.json` (`scripts/proof-runs.mjs`, `twinOverlay`) whose `find` lines match once at the base; they are
laid over the change, so they assume the change keeps those lines.

- `kind-bounds-dropped` (AC1, the base's behaviour): `packages/extension-host/src/host.ts`'s `deep.registerJob` /
  `deep.registerJobTool` case reads its descriptor with every `exclusiveMinimum` and `exclusiveMaximum` taken out, so
  the kind is neither refused nor bounded and its params take 0 against `exclusiveMinimum: 0`.
- `params-check-ignores-exclusive` (AC2): `checkable` in `packages/extension-host/src/job-kinds.ts`, the schema the
  params check reads, drops `exclusiveMinimum` and `exclusiveMaximum`, so meshgen's mesh params take `height: 0` and the
  run reaches the provider. It bites a change that keeps meshgen's `exclusiveMinimum` and checks it through the
  contracts dialect; a change that states the bound another way leaves it nothing to drop.

## How to run

```sh
npm ci
scripts/lease npm run build --workspaces
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  scripts/lease cargo build --locked -p deep-hook
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run tests/acceptance/5381/ac1-registration.test.ts \
  --testTimeout=600000 --no-file-parallelism
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run tests/acceptance/5381/ac2-mesh-height.test.ts \
  --testTimeout=600000 --no-file-parallelism
```

AC1 builds its crate with `cargo build --offline` through `scripts/lease`, under its own `CARGO_TARGET_DIR` in a temp
folder, only on a program that installs the kind and bounds its params; AC2 needs the built CLI
(`packages/cli/dist/main.js`) and `deep-hook` in the checkout's `target/debug/`, without which the hub doesn't start
and the world is BLOCKED. Both files take their own per-test timeouts (30 and 60 minutes).

## Surfaces invented beyond the brief (mine)

- The test packages `test/above` and `test/below`, their kinds `test.above` and `test.below`, the `size` object of
  their params, and their one qualification fixture.
- The schema names `fixture.bound.above@1` and `fixture.bound.below@1` given to `registry` and `generateRust`.
- "Naming the keyword's path" is read as the refusal holding the keyword and `size` followed by the field;
  "naming the field" in AC2 as the reason holding `height`.

## Base run

`BASE-FAILURE.txt` holds it: AC1's two tests fail at their assertions (the base installs both kinds and its params
check takes 0 against `exclusiveMinimum: 0` and 10 against `exclusiveMaximum: 10`). AC2 is INCONCLUSIVE at the base:
its first run was BLOCKED before its world opened (no `deep-hook` built in the fresh worktree), and once that was built
no test grant came within 60 minutes.
