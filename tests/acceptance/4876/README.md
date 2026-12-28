# Acceptance tests for #4876: a run whose evidence helper isn't built reads BLOCKED naming it

Written blind from issue #4876 (title, body, scope, two acceptance criteria, proof line), the design it links
(`node scripts/design-section.mjs --issue 4876`: How runs become one of five verdicts) and base commit `c93388e15`, by a
job that never saw an implementation. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute
goes to a blind redraft of this job (design: Dogfooding).

## What was read at the base

AGENTS.md, the issue and the design section; for surfaces only: `packages/conformance/src/bin.ts` and `gate.ts`
(`gate run --case <id>` prints one line a play, `<judgement> <case> <claim|twin>: <outcome> — <reasons>`),
`gate-play.ts` (the kit's checkout is the one its `dist/` sits in: its hub, `target/debug/deep-hook`),
`packages/checks-command/src/listing.ts` (`deep-js-list` is looked for beside the package, in the platform package
`@deepbuild/deep-hook-<platform>-<arch>`, then under the checkout's `target/{release,debug}/`),
`packages/evidence/src/helper.ts` (`deep-evidence`, the same way), the manifest's `seeded-bug` case (claim `head`
expected FAIL naming `test/cart.test.js:7`, twin `fix` expected PASS; its check is `node --test test/cart.test.js`),
and suites 33, 4777 and 4820 for shape.

## Criteria to tests

| Criterion | Test | Wrong program it catches |
| --- | --- | --- |
| `#4876.b156af50` With `deep-js-list` absent, the kit case `seeded-bug` reads BLOCKED on its twin, naming `cargo build -p deep-js-list` | `ac1-absent-helper-blocked.test.ts` | The base: the twin reads INVALID for want of a base run. A BLOCKED that doesn't name the build command fails the second assertion. |
| `#4876.b14a5e4f` With it built, the twin reads PASS | `ac2-built-helper-pass.test.ts` | A gate that reads the twin BLOCKED or anything but PASS with the helper there; and, by the same run's claim, a gate that passes the seeded bug (its claim must read FAIL). |

How "absent" is made: the AC1 test clones this checkout into a folder under the system temp folder (`cp -cR` on
macOS, every top-level entry but `.git` and `target`), puts copies of this checkout's `target/debug/deep-hook` and
`target/debug/deep-evidence` in the clone's `target/debug/`, and runs the clone's kit. The clone's checks-command finds
no `deep-js-list` beside it, in a platform package (none is installed at the base) or under its `target/`. This
checkout's `target/` is never touched; the test checks its `deep-js-list` is still there, and removes the clone after.

AC2 runs this checkout's own kit, with `target/debug/deep-js-list` built.

A missing `deep-hook`, `deep-evidence` (or, for AC2, `deep-js-list`) in this checkout throws `BLOCKED`, naming the
cargo command.

## Run them

```sh
export PATH=~/.local/share/fnm/node-versions/v24.22.0/installation/bin:~/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH
node scripts/throttle.mjs build --wait 120 -- cargo build --locked -p deep-hook -p deep-evidence -p deep-js-list
node scripts/throttle.mjs test --wait 120 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/4876 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/4876/tsconfig.json
```

`dist/` must be built (`npm ci`, `npm run build --workspaces`). The kit runs with the Node that runs Vitest, so the fnm
Node, whose npm sits in its install, goes first on `PATH`. Each play waits up to 15 minutes. `lane.json` runs the
folder alone.
