# Acceptance tests for #4903: without deep-evidence built, the hub keeps answering events.read and the claim reads BLOCKED naming it

Written blind from issue #4903 (title, body, scope, two acceptance criteria, proof line) and base commit `a2a36574c`, by
a job that never saw an implementation. The issue links no design section (`node scripts/design-section.mjs --issue
4903`), so the issue is the spec. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to
a blind redraft of this job (design: Dogfooding).

## What was read at the base

AGENTS.md, GLOSSARY.md, the issue; for surfaces only: suite `tests/acceptance/4876` (its helpers, README, lane and base
failure), `packages/evidence/src/helper.ts` (`deep-evidence` is looked for beside the package, in the platform package
`@deepbuild/deep-hook-<platform>-<arch>`, then under the checkout's `target/{release,debug}/`, and otherwise throws
naming `cargo build -p deep-evidence`), `packages/conformance/src/gate-play.ts` (the kit reads the record through the
hub's `events.read`) and `gate.ts` (when `events.read` fails, the play reads `the hub stopped answering`), and the
manifest's `seeded-bug` case (claim `head` expected FAIL naming `test/cart.test.js:7`, twin `fix` expected PASS).

The kit case `seeded-bug` fits the issue's words: its claim is a run of a check whose output the hub scrubs through the
helper, read back by the kit through `events.read`.

## Criteria to tests

| Criterion | Test | Wrong program it catches |
| --- | --- | --- |
| With `deep-evidence` absent, the hub answers `events.read`, and a claim whose check needs the helper reads BLOCKED naming `cargo build -p deep-evidence` | `ac1-absent-evidence-blocked.test.ts` | The base: the hub's parser fails on every hook and `events.read` stops answering, so the play reads `the hub stopped answering` or no BLOCKED claim. A BLOCKED that doesn't name the build command fails the last line assertion. |
| With it built, the same claim reads as before | `ac2-built-evidence-as-before.test.ts` | A fix that reads the helper as missing while it is built (planted: a clone whose `packages/evidence/dist/helper.js` always throws missing), or any change to the claim's FAIL naming `test/cart.test.js:7` or the twin's PASS. |

How "absent" is made: the AC1 test clones this checkout into a folder under the system temp folder (`cp -cR` on macOS,
`cp -R --reflink=auto` elsewhere; every top-level entry but `.git` and `target`), puts copies of this checkout's
`target/debug/deep-hook` and `target/debug/deep-js-list` in the clone's `target/debug/`, and runs the clone's kit. The
clone's evidence package finds no `deep-evidence` beside it, in a platform package (none is installed at the base) or
under its `target/`. This checkout's `target/` is never touched; the test checks its `deep-evidence` is still there,
and removes the clone after.

AC2 runs this checkout's own kit with all three helpers built.

A missing `deep-hook`, `deep-evidence` or `deep-js-list` in this checkout throws `BLOCKED`, naming the cargo command.

## Run them

```sh
cargo build --locked -p deep-hook -p deep-evidence -p deep-js-list
node node_modules/vitest/vitest.mjs run --root tests/acceptance/4903 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/4903/tsconfig.json
```

`dist/` must be built (`npm ci`, `npm run build --workspaces`). The kit runs with the Node that runs Vitest. Each play
waits up to 15 minutes. `lane.json` runs the folder alone.
