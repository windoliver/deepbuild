# Blind redraft of #4903 AC2: with deep-evidence built, the same claim reads as before

Written blind from issue #4903, base commit `a2a36574c`, the original blind suite `tests/acceptance/4903` (commit
`c137719c4`, read only) and the dispute evidence: the base run `b4903a`. The implementing agent doesn't edit these
files (AGENTS.md, Proof).

## Why this redraft exists

The original AC2 test expected seeded-bug's claim line to name `test/cart.test.js:7`, a value taken from the kit
manifest. On the base, where the behaviour is "as before" by definition, the kit prints the claim naming its check and
failing assertion instead, so the original test failed at the base off the criterion's reason:

```
PASS seeded-bug claim: FAIL — .deepbuild/checks/cart.sh: failed on every real run: the cart total is the sum of its items
```

A guard criterion must pass at the base. This redraft takes "as before" from the base's own output.

## Criterion to test

| Criterion | Test | Wrong program it catches |
| --- | --- | --- |
| With it built, the same claim reads as before | `ac2-built-evidence-reads-as-before.test.ts` | A fix that reads the helper as missing while it is built (planted: a clone of the checkout whose `packages/evidence/dist/helper.js` helper lookup always throws `no deep-evidence is built ...; run cargo build -p deep-evidence first`), or any change to the claim's line as the base prints it, or to the twin's PASS. |

The test plays the kit case `seeded-bug` from this checkout with `deep-hook`, `deep-evidence` and `deep-js-list` built
under `target/debug/`, and expects the claim's outcome FAIL, the claim's whole line exactly as the base prints it, and
the twin's outcome PASS. A missing helper in this checkout throws `BLOCKED`, naming the cargo command.

`BASE-FAILURE.txt` records the base run and the planted run.

## Run it

```sh
cargo build --locked -p deep-hook -p deep-evidence -p deep-js-list
node node_modules/vitest/vitest.mjs run --root tests/acceptance/4903-redraft-ac2 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/4903-redraft-ac2/tsconfig.json
```

`dist/` must be built (`npm ci`, `npm run build --workspaces`). The play waits up to 15 minutes. `lane.json` runs the
folder alone.
