# Acceptance tests for #3922: a dispute that can't clear by itself comes to a person once

Written first and blind. The implementing agent doesn't edit these files (AGENTS.md, Proof). A dispute goes to a blind redraft of this job.

## Sources read

- Issue #3922, as saved verbatim for this job, and issue #1328, which it changes.
- `docs/technical-design.md`: the Dogfooding bullet of How we know version 0 works, and Disputes under What done means, fixed at the start.
- `AGENTS.md`, `GLOSSARY.md`.
- The base commit `91f756592`: `tests/acceptance/1328/` (README, `helpers.ts`, `dispute.test.ts`), `packages/hub/src/acceptance.ts` for the shape of the ask line it already raises, `scripts/proof-change.mjs` for the criterion's tag, `scripts/lanes.mjs`, `lanes-lists.mjs` and `alone-lint.mjs` for `lane.json`.

No other branch, worktree, PR, transcript or `reports/` was read.

## The decision: a single redraft that also fails on the work

The criterion reads: "When two redrafts of a disputed blind test disagree on the work (one passes, one fails) — or when a dispute fails to clear automatically — `Acceptance.settle` raises one ask naming the criterion, test, and redraft outcomes instead of settling silently as `stands`."

The design's Dogfooding bullet says "When the new draft also fails on the work, the test stands and no one is asked", and #1328's AC4 says the same. #3922 is newer, and its criterion does state this case:

- On the base, `settle` ends a dispute silently as `stands` in exactly two cases: the first redraft fails on the work, and a redraft that passes is followed by a third draft that fails. The first clause names the second case. The "or when a dispute fails to clear automatically" clause would add nothing unless it covers the first, and it ends "instead of settling silently as `stands`", which is the first case's outcome.
- The issue's body lists the first case as its first finding, and its fix direction names it: "or when the redraft also fails and the work still disputes the test".
- A dispute clears automatically when the hub settles it with no person: the swap. A redraft that agrees with the disputed test leaves the work still failing it, so the dispute hasn't cleared.

So a dispute whose single redraft also fails on the work raises one ask too. What #3922 doesn't state stays as #1328 has it: that redraft starts no third draft, the test stays in place on the branch while the ask waits, and a further dispute on that test starts no job.

## Criteria to tests

| Criterion | Tag | Test |
| --- | --- | --- |
| A dispute whose redrafts disagree on the work, or that fails to clear automatically, raises one ask naming the criterion, the test and the redraft outcomes | `#3922.f8075d67` | `settle.test.ts`: a redraft that passes and a third draft that fails; a redraft that also fails |

Each test asserts the dispute's outcome is `asked`, exactly one ask is raised, the ask's line (its `question` and `options`) names the criterion's tag, the test's file and name, and each redraft's job ID with how it did on the work (`pass…` or `fail…` in the same clause as the ID), and that a further dispute replies `{ job: null, settled: true }` and adds no job or ask.

The scene is #1328's, imported from `../1328/helpers.ts`: its surfaces (README there, Surfaces assumed) are this folder's. The first draft expects navy, the work turns the widget blue, a `BLUE` redraft passes on the work and a `TEAL` one fails on it.

## Reading the test file

The file carries no comments (the comment ratchet allows none in a new file), so its two helpers are named here. `theAsk` reads the one ask raised since the scene opened and returns its line's words: its `question` and its `options`. `names` checks that the ask names a redraft's job ID and, in the same clause, how that redraft did on the work.

## How to run

On macOS, with Node 24.22 first on `PATH`, the packages built and deep-hook built under `target/`:

```sh
npm run build --workspaces
cargo build -p deep-hook
node_modules/.bin/vitest run tests/acceptance/3922 --testTimeout=600000
```

Each test starts its own hub, which runs deep-hook from `target/`, so the folder is alone (`lane.json`). Base results: `BASE-RESULTS.txt`.
