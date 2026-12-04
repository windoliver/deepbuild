# Acceptance tests for #4415: landing in turn, hardened

Written first, blind, by a job that saw only issue #4415, the design and base commit `5aee25592`. No implementation
existed. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this
job (design: Dogfooding).

## What was read

- Issue #4415 as of December 3, 2026 (open; one comment saying the cited code is still on main and nothing was
  reproduced): its four findings, Scope, four acceptance criteria and Proof, with its evidence-status note (the
  findings were claimed from a code read, no model was run). Epic #4366 was not read.
- The design: `node scripts/design-section.mjs --issue 4415 --all` (Landing in turn, One event log). AGENTS.md.
- At the base, for surfaces and never for expected values: `packages/hub/src/landing.ts` (`Landing`, `onlyWindow`,
  `mainWatch`, `stopMain`, `landOne`, `landIn`), `packages/hub/src/plant.ts`, `scripts/main-watch.mjs`,
  `scripts/proof-change.mjs` (`criterionId`), `formal/tla/README.md`, and the suites `1331` (its world and fixture
  forge, imported by path), `1333` and `4468` (format; `model.test.ts` copied from there).

## Run them

```sh
npm ci
npm run build --workspaces
cargo build -p deep-hook
NO_COLOR=1 JAVA=<a java 11+> TLA2TOOLS=<path to tla2tools.jar> \
  node node_modules/vitest/vitest.mjs run tests/acceptance/4415 --testTimeout=600000
```

Run from the checkout's root. On this Mac `JAVA` is `/private/tmp/tla/jdk-21.0.13.1+2-jre/Contents/Home/bin/java` and
`TLA2TOOLS` is `/private/tmp/tla/tla2tools.jar`. The folder runs alone by its `lane.json`: three files start #1331's
world (a real hub, the fixture forge on 127.0.0.1, Vitest checks per judgement) and kill that hub by PID. No network
beyond 127.0.0.1, no model. A missing Java or jar, or a hub that won't start, fails with `BLOCKED:`, never passes.

## Criteria to tests

| ID | Criterion, in short | File | Twin |
| --- | --- | --- | --- |
| `#4415.a2982afc` | hardened `LandingInTurn.tla`, 0 violations of the four invariants | `model.test.ts` (2 tests) | `model-without-a-spec` |
| `#4415.08253b1a` | a `FAIL` or `INVALID` claim with one open `budget-window` requirement is held | `only-window.test.ts` | `only-window-lands-fail` |
| `#4415.dc9bed8e` | main moved between judgement and merge: the CAS refuses, main untouched, judged again | `moved-main.test.ts` | `judges-on-a-stale-main` |
| `#4415.c75a6e33` | hub crash right after the forge merge: recovery from `landing.intent`, read-back, repo-wide pause, close once | `crash.test.ts` (2 tests) | `trusts-forge-merged` |

- **Model.** `LandingInTurn.tla` and `.cfg` in `formal/tla/`, the folder's convention. The first test is #4468's: each
  invariant defined and named in the `.cfg`, TLC completes with no error and exits 0. The second holds the model to
  the folder's other rule: each invariant is reported violated by TLC under some planted `LandingInTurn.<twin>.cfg`,
  so a model that can't express the base's four findings doesn't pass on an empty state space.
- **onlyWindow.** `onlyWindow` imported from `packages/hub/src/landing.ts`, the function the criterion's twin plants.
  `FAIL` and `INVALID` with R1 `PASS` and R2 `budget-window` `pending` read false; `pending` with the same rows reads
  true, the case the Scope names, so a constant false doesn't pass.
- **Moved main.** #1331's world; the forge pushes a commit of someone else's onto main the moment the lander first asks
  it to merge (`PUT /pulls/:n/merge` or `PATCH /repos/:repo/git/refs/heads/main`). `forge.ts` adds the ref update
  GitHub's way: with `force: false` it moves main only by a fast-forward from main's current commit, else 422. Two
  `deep land` rounds. Asserted: every commit on main's first-parent line since the base is that other push or has a
  tree a `deepbuild/verdict` status covers; after the first round main is that push or such a commit; and a verdict
  sits on a merge whose first parent is the moved main.
- **Crash.** #1331's world; the forge kills the hub (SIGKILL, its PID and its children's) right after its merge
  succeeded and before it answers, then the test starts the hub again. Clean: the record holds a `landing.intent`
  for the PR (read as an event of that kind, or `landing.made` with step `intent`), the issue (linked `Part of`, so the
  forge's closing words don't close it) is closed, the PR merged once across two more rounds, and main's tree is the
  judged one. Mismatch: the forge drops a file from main in the same merge; after the restart a round in the checkout
  names the file in `stopped`, `deep land` from a second `git worktree` of the checkout lands nothing, and
  `scripts/main-watch.mjs status` there reads `landings paused` (exit 1).

## Twins

Each is a `lines.json` laid over the change. `model-without-a-spec` drops the `SPECIFICATION Spec` line from the
design `.cfg`, so TLC checks nothing; the wrong programs of the model itself are the implementer's
`LandingInTurn.<twin>.cfg` files, which the second model test runs. `only-window-lands-fail` puts the base's
`onlyWindow` body back. `judges-on-a-stale-main` sends the ref update on main with `force: true`, so a moved main
takes the merge judged on the old one and the other push drops off main. `trusts-forge-merged` takes the judged tree
for the one read back. The last three find lines as they are at the base, `judges-on-a-stale-main` as the change
holds them; one the fix rewrites leaves its twin stale, to be redrafted.

## Redraft

`judges-on-a-stale-main` first dropped main from the lander's fetch. Against the change, `moved-main.test.ts` passed with
it: the ref update still refused, main kept only judged trees and the change was judged again on the new main, so it
was no wrong program for `#4415.dc9bed8e`. It now forces the ref update, the one line that makes the CAS take a moved main: main is overwritten
and the change is never judged on the new main.

## Readings where the issue and the design leave a choice

- "Re-judges against the new main" may happen in the round that was refused or the next; two rounds are run.
- "Pauses landings across all worktrees" is read through `deep land` and main watch's `status` run in a second
  worktree of the hub's checkout, both after the recovered round in the first.
- "Closes the issue idempotently" is read as the issue closed and the PR merged once after two rounds past the
  restart.

## Not asserted

- The full `#1331` and `#1333` suites the Proof names: the implementer reruns them.
- `synchronous=FULL`, the projection's tables, and a power cut; only a killed hub is.
