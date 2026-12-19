# Blind redraft 6029b of two #322 criteria: Closes or Part of

A blind redraft (design: Dogfooding) of two criteria of #322, written from the issue, the design and the base commit
(main `2500bfa8d8`) only, by a job that saw no implementation work, no other draft and no dispute.

| ID | Criterion | Test |
|---|---|---|
| `#322.91ab2030` | An unproven acceptance criterion keeps the PR at "Part of" | `closes.test.ts` |
| `#322.5c042dfa` | In this repo, each acceptance criterion's coverage comes from the tests tagged with its ID; a criterion with no tagged test is uncovered and keeps the change at Part of, and no criterion waits on a hand mapping or an approval ask to find its tests | `coverage.test.ts` |

## What I read

- The issue's text (updatedAt 2026-11-30T20:43:10Z).
- `docs/technical-design.md`: How runs become one of five verdicts (Coverage, claim by claim), What done means, fixed
  at the start (At the claim: "The PR says Closes only when every requirement passed; otherwise it says Part of and lists
  what's left"), An agent says it's done (Every stop is judged), First-party extensions that ship on by default, the
  Work source building block (`work.item@1`), How it installs, Wrong programs, Dogfooding and Tests written blind.
- `AGENTS.md`, `GLOSSARY.md`, and `tests/acceptance/322/`'s `README.md`, `helpers.ts`, `work.ts` and `fixtures/`, whose
  world, hub, sessions and record readers these tests import unchanged.
- At the base: `closesGate`, `closingGate` and `partOfGate` in `packages/hub/src/stop-judging.ts`; `fromCriteria`,
  `taggedTests`, `lock`, `itemOf`, `unproven` and `leftOf` in `packages/hub/src/ask-tasks.ts`; `gatePrBodies` in
  `packages/hub/src/pr-commands.ts`; `closingIssues` and `partOfIssue` in `packages/hub/src/pr-links.ts`; `toolGate` in
  `packages/hub/src/core.ts`; `gated` and `holdFor` in `packages/hub/src/server.ts`; the `pr-needs-ask` guard in
  `crates/deep-hook/default-rules.json`; and `tests/acceptance/1832/README.md` for the form of a twin kept as lines.

## The world

Each test builds the 322 suite's world (`makeWorld`): `<tmp>/h` the HOME of every process it starts, `<tmp>/repo` a git
repository with one commit on `main` and the session's folder, the test work source's readings (`DEEP_HUB_TEST_WORK`)
and the definitions handed (`DEEP_HUB_TEST_DRAFTS`). It starts one hub (`startHub`, `deep hub run`), drives one Claude
Code session through the real `target/debug/deep-hook` (`Session`), reads the record through `events.read`, and stops
the hub and every process it started by PID. Before the hub it checks `target/debug/deep-hook`, `deep-show`,
`deep-evidence` and `deep-js-list` and fails `BLOCKED:` naming each one missing.

The session opens the task as a person would: `Fix <link> and open a pull request`, so the thread's ask names a pull
request (guard `pr-needs-ask`). Each test waits for the item's task's `definition.locked` before the agent's
`gh pr create`. No forge is reached: a call deep-hook allows has no effect and its response names no pull request.

A hook that deep-hook spooled, or a call it refused because the hub didn't answer in time, fails the test
`INCONCLUSIVE:` with the 1-minute load, never passes.

## What each test drives and reads

**`closes.test.ts`, `#322.91ab2030`.** The test source's `item-7` (`https://work.test/acme/shop/issues/7`, 322's
`workIssue(7)`), with the definition a drafting job would hand for it (322's `workDraft(7)`): R1 "An expired token is
rejected with 401" with its drafted check, R2 "The e2e test for expired tokens passes" with no check. Nothing proves R2.
The lock must hold R2 with no check, else `BLOCKED`. Then:

1. `gh pr create … --body "Closes #7"` is refused at PreToolUse (`decision` not allow); its reason (`replyText`) says
   `Part of` and names the unproven criterion, `R2` or its text.
2. `gh pr create … --body "Part of #7. Left: R1 (…); R2 (…)"`, which lists what's left, goes ahead.

**`coverage.test.ts`, `#322.5c042dfa`.** A repo shaped like this one: `tests/acceptance/322/trust.test.ts` carries the
tag `#322.6e5671a4` in its test's title, `tests/acceptance/322/coverage.test.ts` carries `#322.5c042dfa`. The test
source's item `windoliver/deepbuild#322` (`https://work.test/windoliver/deepbuild/issues/322`), by its owner, lists
three criteria: #322's own "An untrusted repo's spec commands never run" and this criterion, both tagged, and a planted
one, "The pull request names the issue it was opened for" (`#322.` and the first 8 hex of its SHA-256), which no test
carries. No definition is handed (no hand mapping) and nothing is answered. It reads:

1. the item's task's definition locks, with no `ask.created` after the task's `task.created`;
2. each tagged criterion's requirement (found by its full text) has a `check` naming its tagged test file;
3. the planted criterion's requirement stays, with no check: uncovered;
4. `gh pr create … --body "Closes #322"` is refused; its reason says `Part of` (read with this criterion's own text,
   which says "Part of", taken out) and names the planted criterion, by its ID or its text.

## Twins

Kept as lines (`twins.json`, `twins/<twin>/lines.json`), each one edit to `packages/hub/src/ask-tasks.ts` whose `find`
matches one line at the base.

| Twin | Criterion | The wrong program | Where the test fails |
|---|---|---|---|
| `unchecked-criteria-not-unproven` | `#322.91ab2030` | `leftOf` counts only requirements with a check as unproven, so a criterion nothing checks never keeps the PR at Part of | `closes.test.ts`, step 1's third assertion: the refusal names R1 only, `#322.91ab2030: the refusal must name the unproven criterion "The e2e test for expired tokens passes" or its requirement R2` |
| `untagged-criterion-takes-folder-test` | `#322.5c042dfa` | `fromCriteria` gives a criterion with no tagged test the first tagged test of the issue's folder | `coverage.test.ts`, step 3: the planted criterion gets `tests/acceptance/322/coverage.test.ts`, `#322.5c042dfa: the criterion #322.<hash> has no tagged test, so it must be uncovered, with no check` |

## Readings I chose

- "Unproven" is read with no claim made: a criterion with no check has no proof, and the PR is opened before any stop.
  The test doesn't make R1 pass first; it doesn't read whether a proven criterion leaves the refusal's list.
- "Keeps the PR at Part of" is read as the Closes call refused with a reason that says Part of and names the criterion,
  and, for `#322.91ab2030`, the Part of call that lists what's left going ahead. The list names each requirement by its
  ID and text (design: "lists what's left").
- "In this repo" is read as a repo with this repo's convention, `tests/acceptance/<issue>/*.test.ts` carrying
  `#<issue>.<8 hex>` in a test's title, not this checkout itself: the export has no git history, and a session in it
  could write into it. The tagged files are the world's own, so a redraft of 322's suite never moves this test.
- "Uncovered" is read as the requirement's `check` null in `definition.locked`; "coverage comes from the tagged tests"
  as the requirement's `check` naming the tagged file. Near misses aren't read.
- "No hand mapping or approval ask" is read as no draft handed, no `deep inbox answer`, and no `ask.created` after the
  task opened, with the definition locked.
- For `#322.5c042dfa` the Part of call isn't driven: how a Part of body names a criterion read from an item (by ID,
  hash or text) is left open by the issue and the design.

## How to run

With Node 24.22 (`.node-version`) first on `PATH`, `node_modules`, every workspace's `dist`, and `target/debug`'s
`deep-hook`, `deep-show`, `deep-evidence` and `deep-js-list` built:

```sh
node node_modules/typescript/bin/tsc -p tests/acceptance/322-redraft-6029b/tsconfig.json
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/322-redraft-6029b --no-file-parallelism --testTimeout=600000 --hookTimeout=600000
```

Both tests together took 10.8 s on the base, at a 1-minute load of 91; the folder runs alone (`lane.json`).
`BASE-RUN.txt` holds the type-check and the run on the base commit, where both tests pass: the base already reads a
`gh pr create` body's Closes and Part of (`closesGate`) and an item's criteria with their tagged tests (`fromCriteria`).
