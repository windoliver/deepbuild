# Blind redraft for #5442: #28's verdict budget (AC22)

Criterion `#28.2ab958de` (issue #28): "Budgets, on the reference Mac in the local preflight, compared with the merge
base: a verdict from 1,000 runs is computed in under 10 ms."

Written blind, as the design's Dogfooding section asks of a disputed test's redraft: from the issue, the design and the
base commit only, never the work, a diff, a PR or the dispute.

- **Base:** `df13607427bd0c7853312611b805030e8b61bc36`.
- **Read:** `AGENTS.md`; `gh issue view 28`; `docs/technical-design.md`, Numbers version 0 has to hold (its "Every task
  carries its own budgets" paragraph, the timing rule: five runs after warm-up, PASS when all five are within the
  limit, FAIL when all five are over it by more than the margin, the larger of 5% and their spread, otherwise
  INCONCLUSIVE; and "The reference Macs": four machines, mains power, Low Power Mode off, thermal state nominal,
  anywhere else a reading and INCONCLUSIVE) and Dogfooding; `tests/acceptance/28/helpers.ts` (imported for its claim,
  check and run builders); at the base, `packages/verdicts/src/index.ts` and `types.ts` (the public entry and its
  types), `scripts/benchmark.mjs` (`references`, `fingerprint`, `judgeLimit`, `idleMark`, `idleSince`, the surface
  that judges a timing limit), and for the folder's shape `tests/acceptance/1018-audit-budgets-redraft-4609/lane.json`
  and `tsconfig.json`, `scripts/lanes-lists.mjs` (the lane.json keys), `scripts/proof-runs.mjs` (twin `lines.json`),
  `scripts/wait-ratchet.mjs` (its rule). No other file under `tests/acceptance/28/`, issue, PR or branch was read.

## Criteria

| Criterion | Test | What it does | Planted twin it fails on |
|---|---|---|---|
| `#28.2ab958de`, the 10 ms limit and the merge base | `verdict-budget.test.ts` (timed, alone) | Builds one claim of 1,000 runs (10 checks × 100 runs: 95 on 19 earlier commits that changed only `docs/notes.md`, 5 passed on the claim's commit) with `../28/helpers.ts`. Checks out the merge base (`git merge-base HEAD main`) in a temporary worktree, with its own `@deepbuild/*` packages linked, and imports its `verdict`. Warms both up 50 times, then takes five runs; each run times pairs of verdicts, this checkout and the merge base in alternating order, for at least 20 pairs and 200 ms, and its value is this side's p50. `judgeLimit` judges the five values at 10 ms with `fingerprint()` and each run's idle cores (`idleMark`/`idleSince`). INCONCLUSIVE skips, printing every reading; otherwise it must be PASS, and this side's p50 over the five runs at most 1.5 times the merge base's. | `slow-verdict`: `verdict` spins 15 ms before it starts. On a reference Mac all five runs are over 10 ms by more than the margin: FAIL. Off the reference Macs it reads INCONCLUSIVE and skips, as the criterion allows nothing else there |
| `#28.2ab958de`, which machines it counts on | `machines.test.ts` (fast, any OS) | `judgeLimit` on recorded readings: each of the four reference Macs the design names, on mains power, Low Power Mode off, thermal nominal, with a macOS build, passes five runs within 10 ms and fails five runs well over it. A non-reference Mac, the floor Mac, a reference model with another chip or other memory, a Linux reading (all null), battery power, Low Power Mode on, thermal fair or serious, and an unknown power source, Low Power Mode, thermal state or macOS build each read INCONCLUSIVE for runs within and over the limit. On a reference Mac, five runs neither all within nor all over by the margin are INCONCLUSIVE. The machine running the file is PASS only if its own `fingerprint()` is a qualifying reference Mac | `conditions-ignored` (power, Low Power Mode and thermal state dropped from the check), `model-only` (only the model compared, not chip and memory), `references-dropped` (the four reference Macs gone from `references`: each reference reads INCONCLUSIVE, not PASS), `any-model` (no hardware compared: the non-reference and floor Macs PASS), `unread-passes` (a field read as null counts as the reference's: Linux, an unknown macOS build and this machine off macOS PASS), `build-unchecked` (the macOS build not checked) and `no-margin` (FAIL when all five are over the limit, without the margin: five runs just over it FAIL) |

Twins live as wrong lines in `twins/<twin>/lines.json`, named in `twins.json`.

## How to run

```bash
node scripts/throttle.mjs test --wait 30 -- npx vitest run tests/acceptance/28-redraft-5442
```

The folder's `lane.json` runs it alone, with `verdict-budget.test.ts` in its timed list. `BASE-RUN.txt` and
`TWINS-RUN.txt` hold the runs on the base in a fresh checkout and on each twin.

## Outcomes (Spark, Linux aarch64, unit i5442ac22b)

| Run | `machines.test.ts` | `verdict-budget.test.ts` |
|---|---|---|
| Base | 19 passed | skipped, INCONCLUSIVE off the reference Macs; reading: p50 0.30–0.32 ms this side, 0.31–0.32 ms the merge base |
| `slow-verdict` | 19 passed | skipped, INCONCLUSIVE; reading: p50 15.35 ms against the merge base's 0.33 ms, so on a reference Mac all five runs are over 10 ms by more than the margin: FAIL. Not proven here: needs a reference Mac |
| `conditions-ignored` | 7 failed (battery, Low Power Mode on, thermal fair, thermal serious, unknown power, unknown Low Power Mode, unknown thermal: each PASS, not INCONCLUSIVE) | skipped |
| `model-only` | 2 failed (other chip, other memory: each PASS, not INCONCLUSIVE) | skipped |

These runs resolved `@deepbuild/*` to `src/` (Node's `development` condition, vitest's native config loader), not
the built `dist/` the proof lanes use; see `BASE-RUN.txt`.
