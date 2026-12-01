# Blind redraft of #1328's dispute tests, after #3922

Written blind. The implementing agent doesn't edit these files (AGENTS.md, Proof). Why this redraft exists: `DISPUTE.md`.

## Sources read

- Issues #3922 and #1328, as saved verbatim for this job.
- `docs/technical-design.md`: the Dogfooding bullet of How we know version 0 works, and Disputes under What done means, fixed at the start.
- `AGENTS.md`, `GLOSSARY.md`.
- The base commit `91f756592`: `tests/acceptance/1328/` (README, `helpers.ts`, `dispute.test.ts`), `packages/hub/src/acceptance.ts`, `scripts/proof-change.mjs`, `scripts/lanes.mjs`, `lanes-lists.mjs` and `alone-lint.mjs`.

No other branch, worktree, PR, transcript or `reports/` was read.

## Decision

A dispute that ends with the test in place and no swap now raises one ask: when a redraft passes and a third draft fails on the work (the criterion's first clause), and when the single redraft also fails on the work (a dispute that fails to clear automatically). The issue is newer than the design's Dogfooding bullet and #1328's AC4, and its criterion states both cases. Full reasoning: `tests/acceptance/3922/README.md`, The decision, which this folder agrees with. What #3922 doesn't state is kept as #1328 has it: no third draft after a failing redraft, the test in place while the ask waits, at most two redrafts, and no job on a further dispute.

## Criteria to tests

All in `dispute.test.ts`, with the stage imported from `../1328/helpers.ts`.

| Criterion | Tags | Tests |
| --- | --- | --- |
| #1328 AC4 | `#1328.1533f79d` | the two passing drafts swap; a planted hollow redraft; a planted hollow third draft; the guard on the swap; no gate identity |
| #1328 AC4, as #3922 changes it | `#1328.1533f79d #3922.f8075d67` | a redraft that also fails on the work goes to one ask; a redraft that passes and a third draft that fails go to one ask |
| #1328 AC5 | `#1328.3cf9c8d9` | no job after a test stood; no job after a swap; no draft meets the base rule |

## Reading the test file

The file carries no comments (the comment ratchet allows none in a new file), so what the first draft's comments said is here. The scene is #1328's: a real hub, on an attempt with real work on its branch. The disputed first draft expects navy, so it fails on the base at its assertion and on the work, where the widget is blue. Each redraft is a fresh job, and the hub runs each draft on the work and on the base itself. The guard's test runs the real guard.

- `stood`: the attempt's branch is still at the work, with the first draft, so no swap touched the test.
- `swapped`: the one scene, played once, where the redraft and the third draft both pass on the work and fail on the base. Three tests read it.
- `plantedSwap`: a dispute whose redraft and third draft pass on the work, one of them on the base too. That swap is refused, naming the test.
- In AC5's last test, one redraft passes on the base (`HOLLOW`) and the other fails there away from any assertion (`ELSEWHERE`).

## How to run

On macOS, with Node 24.22 first on `PATH`, the packages built and deep-hook built under `target/`:

```sh
npm run build --workspaces
cargo build -p deep-hook
node_modules/.bin/vitest run tests/acceptance/1328-redraft-3922 --testTimeout=600000
```

Each test starts its own hub, which runs deep-hook from `target/`, so the folder is alone (`lane.json`). The whole file takes several minutes. Base results: `BASE-RESULTS.txt`.
