# #4821: the lint lane's findings on two of #4395's blind suites

Written blind at base `9e868a1ad` from issue #4821's body alone. No implementation, branch, pull request or issue
comment was read. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind
redraft of this job.

Criterion 2's twin was redrafted blind, from the issue, the base and this folder, after the before lane refused the
first twin for replacing a file under the test paths.

## What was read

AGENTS.md, GLOSSARY.md; the design's Wrong programs and Dogfooding; `docs/parallel-proof.md` on twins and the bays;
`scripts/loads-lint.mjs`, `scripts/alone-lint.mjs`, `scripts/lanes.mjs` (`redrafted`), the `twinOverlay` of
`scripts/proof-runs.mjs` for how a twin's lines are laid, and its twin refusal (no file under the test paths or
`node_modules`); `../4395-redraft-ac1/` (its `latency.test.mjs`, README and
lane) and `../4395-redraft2-planted/lane.json`; `../1015-redraft-4609/` for shape.

## How each criterion is read

| Tag | Criterion | Test | Read through |
|---|---|---|---|
| `#4821.919adf80` | `node scripts/loads-lint.mjs` prints no finding under `tests/acceptance/4395-redraft-ac1/` | `lints.test.mjs`: loads-lint prints no finding under … | the lint run from the checkout's root; it must have judged (a `PASS loads` or `FAIL loads` line) and print no `FAIL loads:` line naming the folder. Findings on other folders don't count. |
| `#4821.2e0c38ab` | `node scripts/alone-lint.mjs` prints no finding under `tests/acceptance/4395-redraft2-planted/` | `lints.test.mjs`: alone-lint prints no finding under … | the same, for `FAIL alone:` lines; a `BLOCKED alone` run (no `origin/main` to read) fails, since nothing unrun passes. |
| `#4821.2fc1edab` | The redraft's latency tests pass or read INCONCLUSIVE on main as #4609 allows, and fail on a planted twin for the reason its name gives | `redraft.test.mjs`: the blind redraft of 4395-redraft-ac1 named in redrafted runs its latency tests … | `redrafted['tests/acceptance/4395-redraft-ac1/latency.test.mjs']` of `scripts/lanes.mjs` must name a folder that exists, as the issue says the redraft is named. Each test file in it (not under `twins/`) runs, by `node --test` or, for a file that imports from `vitest` at the start of a line, by Vitest, both as TAP. No test may fail; a skipped test must say `INCONCLUSIVE` first. All passing is PASS; any INCONCLUSIVE skips this test with a reason starting `INCONCLUSIVE:`, as the timed acceptance tests do. |

The second half of criterion 3, the redraft failing on its own planted twin, is the redraft's twins.json and the proof
lane's twin run of its tests; this folder doesn't run another folder's twins.

## Wrong programs

- `#4821.919adf80`: the base. `latency.test.mjs:65` calls `judgeLimit` with `loads` and no `idle`, and the redraft
  isn't named in `redrafted`, so loads-lint prints that line.
- `#4821.2fc1edab`: the base. `redrafted` names no redraft of `4395-redraft-ac1/latency.test.mjs`.
- `#4821.2e0c38ab`: the twin `timing-why-unread` (`twins.json`). The base already passes this criterion: there,
  `../4395-redraft2-planted/lane.json`'s `why` starts with `timing:`. A twin may not replace that lane.json, which is
  under the test paths (the before lane refused the first draft's twin for it), so the twin changes the code that reads
  it: line 273 of `scripts/lanes.mjs`, which takes a lane file's reason from the first words of its `why`, loses
  `timing`. The folder then names no reason, as on `705300a61`, and alone-lint prints
  `FAIL alone: tests/acceptance/4395-redraft2-planted/ names no reason`. Its lines match that one line of
  `scripts/lanes.mjs` as the base holds it; a change that rewrites the line makes the twin stale.

## Run it

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run build --workspaces
node --test --test-reporter=spec tests/acceptance/4821/lints.test.mjs tests/acceptance/4821/redraft.test.mjs
```

The lints need `origin/main` in the checkout. `redraft.test.mjs` runs the redraft, which seeds its record and starts a
hub from this checkout's build, so build first; `lane.json` runs the folder alone and marks `redraft.test.mjs` timed.

## Runs

`BASE-FAILURE.txt`: at the base, the loads-lint test and the redraft test failed for the reasons above, and the
alone-lint test passed. With `timing-why-unread` laid by hand over the base, the alone-lint test failed at its
`deepEqual` on the `names no reason` line; `scripts/lanes.mjs` was then restored byte for byte.

The TAP path was run at the base from inside node:test: copies of `redraft.test.mjs` pointed at `../1604/` (all ten
tests passed, so did the copy), at a planted folder with one test skipping `INCONCLUSIVE` (the copy skipped,
`INCONCLUSIVE: …`) and at a planted folder with one failing test (the copy failed, naming it). The child runs without
the parent's `NODE_TEST_CONTEXT`, which would make it skip its files, and is taken for Vitest only when a line of it
starts with an `import` from `vitest`, not when a string in it holds one.
