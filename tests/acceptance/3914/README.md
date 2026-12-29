# Acceptance tests for #3914: run.start runs unhooked commands over RPC, and hello "app" takes control.token

Written first and blind. `model.test.ts` covers the third criterion, `#3914.0a3c9a66`; it was written by a job that
saw only issue #3914, the design and base commit `3fdeb94de5`, and no implementation or model existed. The
implementing agent doesn't edit these files (AGENTS.md, Proof). A dispute goes to a blind redraft of this job
(design: Dogfooding). `run-start.test.ts`, `app-hello.test.ts`, `helpers.ts` and `tsconfig.json` cover the first two
criteria and were written before it; this job left them unchanged.

## What was read for `model.test.ts`

- Issue #3914: its body, Fix direction and three acceptance criteria. No expected value comes from its comments.
  `reports/tla-design-validation-2026-11-29/` and `out/F-40-41-token-bypass.txt` are not in the repository and were
  not read.
- The design: `node scripts/design-section.mjs --issue 3914 --all` (Socket roles and contract versions; Threats, and
  what stops each one), AGENTS.md and GLOSSARY.md.
- The base, for surfaces and format only: `tests/acceptance/4579/model.test.ts` and `README.md`,
  `tests/acceptance/4578/model.test.ts`, `formal/*/README.md` (`<Model>.<plant>.cfg` naming),
  `scripts/wait-ratchet.mjs` and `scripts/comment-ratchet.mjs` (headers), and this folder's existing files.

## Run them

```sh
JAVA=<a java 11+> TLA2TOOLS=<path to tla2tools.jar> node node_modules/vitest/vitest.mjs run tests/acceptance/3914/model.test.ts
node node_modules/typescript/bin/tsc -p tests/acceptance/3914/tsconfig.json
```

Run from the checkout's root. The model test starts no hub and needs no build. Without `JAVA` and `TLA2TOOLS` it
throws `BLOCKED:` once the model's files exist; it never passes in that case.

## Criterion and tests

| Criterion | Test | At base |
| --- | --- | --- |
| 3 `#3914.0a3c9a66` | TLC on `specs/SocketRoles.tla` with `specs/SocketRoles.designed.cfg`, which lists `NoUnhookedExec` and `AppRoleSeparated` as invariants and which the `.tla` defines, completes with no error found, exits 0 and finds more than one distinct state | Fails: `specs/SocketRoles.tla` does not exist |
| 3 `#3914.0a3c9a66` | `SocketRoles.run-start-outside.cfg` makes TLC report `Invariant NoUnhookedExec is violated`, and `SocketRoles.app-control-token.cfg` reports `Invariant AppRoleSeparated is violated`; each checks the same spec and invariants as the designed config and differs from it only in its constants | Fails: `specs/SocketRoles.tla` does not exist |

## Surfaces these tests depend on beyond the issue's words

- **`SocketRoles.designed` is `specs/SocketRoles.designed.cfg`**, the TLC config of the designed program, beside
  `specs/SocketRoles.tla` at the repository root, by the repo's `<Model>.<variant>.cfg` naming.
- **Two planted wrong programs**, the two the issue reproduces, so the invariants are shown to have teeth. Each is a
  config beside the designed one that sets the model's constants to plant one flaw and keeps every other section
  (`SPECIFICATION` or `INIT`/`NEXT`, `INVARIANT`, `PROPERTY`, `CONSTRAINT` and the rest) the same as the designed
  config's:
  - `SocketRoles.run-start-outside.cfg`: `run.start` takes `command` and `outside: true` from a `cli` or `app`
    connection and spawns it outside the sandbox and deep-hook. TLC must find `NoUnhookedExec` violated.
  - `SocketRoles.app-control-token.cfg`: `hello: "app"` is accepted with the control token. TLC must find
    `AppRoleSeparated` violated.
- The designed run must reach more than one distinct state, so a model whose actions never fire doesn't pass.
