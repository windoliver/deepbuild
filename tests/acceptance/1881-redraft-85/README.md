# #1881 blind redraft: #85's suites pass

Written blind from issue #1881 (its body: the criterion "#85's suites pass" and its Proof, "#85's suites as the tree holds them; #85's criterion 12 reference-Mac measurement is held by #85's own lane"), the design section it links (An ask, and your answer getting back) and the base `0b176dd78`, read to learn how #85's suites run (`tests/acceptance/85/README.md`, `hub/README.md`, `continue/README.md`) and where the cut-off turn's pull request lookup lives (`packages/hub/src/answer-delivery.ts`, `pullFor` and `resent`).

## Run

```sh
npm run build --workspaces
node node_modules/vitest/vitest.mjs run tests/acceptance/1881-redraft-85 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/1881-redraft-85/tsconfig.json
```

The test runs #85's files in one child vitest from the repo root, the repo's own `vitest.config.ts`, `--no-file-parallelism` and `--testTimeout=240000` (the hub READMEs' value). The hub files run the real clock: a few minutes in all on an idle Mac. The child is killed at 18 minutes, inside the lane's 20.

## What it runs

- Every `*.test.ts` under `tests/acceptance/85/` (the asks core suite, `hub/` and `continue/`), read from the tree at run time.
- Left out: files the tree's `redrafted` map (`scripts/lanes.mjs`) names under `tests/acceptance/85/`. At the base that is `hub/network.test.ts`, which the owner's ruling retired for `tests/acceptance/85-redraft-1531/`, whose own lane runs it.
- Left out: criterion 12's reference-Mac measurement in `budgets.test.ts` (the test whose title holds "on the reference Mac, a task closes within"), skipped by `--testNamePattern`. The budgets file's lane test still runs. #85's own lane holds the measurement.

It passes only when every listed file is reported, no test or file fails, the measurement is the one test not run (skipped), and vitest exits 0. A missing build is `BLOCKED`.

## Criterion, test and twins

| Criterion | Test | Twins (wrong programs it fails on) |
|---|---|---|
| `#1881.4dc14ece` #85's suites pass | `suites-85.test.ts`: every test file under tests/acceptance/85 … passes | `no-remote-reads-as-no-pull`, `unread-lookup-lets-send-run` |

The twins are in the line form (`tests/acceptance/1832/README.md`, The line form), listed in `twins.json`:

- **`no-remote-reads-as-no-pull`**: the lookup in a checkout with no remote answers `null` ("the forge holds no pull request") instead of `undefined` ("can't be read"). `hub/cutoff.test.ts` runs in a folder with no remote, so the identical `gh pr create` after the cut-off turn is let through and the forge gets a second PR: both cutoff tests fail at "the forge receives one PR".
- **`unread-lookup-lets-send-run`**: `resent` reads a lookup that couldn't be read (`undefined`) as "no pull request" and lets the send run. It fails the same way.

## Files

- `suites-85.test.ts`: the test.
- `twins.json`, `twins/*/lines.json`: the twins.
- `lane.json`: alone and slow, since its hub files start real hubs on the real clock and real ports.
- `tsconfig.json`: type-checks the folder under the root's strict options.
