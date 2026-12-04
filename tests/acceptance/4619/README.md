# Acceptance tests for #4619: lifecycle numbers count a person's review

Written first and blind, on December 3, 2026, at the base `0590d3c01`, by a job that saw only issue #4619, the design
and the base commit. No other branch, worktree, pull request or stash was read. Per AGENTS.md, the implementing agent
doesn't edit these files; a dispute goes to a blind redraft by this job (design: Dogfooding). The code files carry no
comments; what they do is said here.

## What was read

- The issue: its Scope, five acceptance criteria and Proof line. `AGENTS.md`. From `docs/technical-design.md`, the two
  sections the issue links: First-party extensions that ship on by default (its sentence on lifecycle numbers) and How
  we know version 0 works.
- At the base: `packages/hub/src/forge.ts` (`Forge::page`, `get`, `all`, `merged`), `packages/readings/src/lifecycle.ts`
  (`lifecycleNumbers`) and its export from `packages/readings/src/index.ts`, `packages/hub/src/numbers.ts` (the one
  caller, which hands `merged()`'s list to `lifecycleNumbers`), `scripts/proof-change.mjs` (`criterionId`) and #4405's
  suite as the model.

## The surface under test

The path `numbers.ts` takes: `Forge.merged(owner, repo)` on a stub forge, its list handed unchanged to
`lifecycleNumbers('acme/widgets', list)`. `Forge` is imported from `packages/hub/src/forge.ts`, since the hub's public
entries don't export it (as #4405 does); `lifecycleNumbers` from the readings' public entry,
`packages/readings/src/index.ts`. The readings are found by name: `reading:acmewidgetsfirstreview`,
`reading:acmewidgetsfirstpass`, each read as `{ value, n }`.

`Forge` is built as `new Forge(<stub>, undefined, 50_000)`: no token, and a budget no loaded machine reaches. The stub
forge (`StubForge` in `helpers.ts`) is a `node:http` server of the test's own on `127.0.0.1`, port 0, serving
GitHub-shaped JSON from the pull requests a test writes; nothing else is contacted. It answers:

- `/repos/acme/widgets/pulls`: no pull request for `state=open` (absent is open), every one for `closed` or `all`,
  sorted as GitHub sorts by `sort` (`created`, the default, `updated`, `popularity`, `long-running`) and `direction`
  (default `desc` for `created`, else as GitHub's), ties by number.
- `/pulls/<n>`, `/pulls/<n>/reviews`, `/issues/<n>` and `/issues/<n>/timeline`. Every account carries `login` and
  `type` (`User` or `Bot`). The timeline holds the test's `ready_for_review` and `convert_to_draft` events
  (`created_at`) and a `reviewed` event per review (`submitted_at`, state in lower case), in time order. A refused
  timeline answers 403 `Resource not accessible by integration`.
- Every list 30 to a page, whatever `per_page` asks, the next page named by an absolute `Link: …; rel="next"`; 404 for
  any other path.

Every pull request is authored by `pr-author`, merged, `draft: false` (as a merged one reads), and its body closes no
issue, so `issuetomerge` is never produced.

## Criteria and tests

Each ID is `#4619.` and the first 8 hex digits of the SHA-256 of the criterion's text, trimmed, white space collapsed
(`criterionId`). Each test's name starts with its ID.

| ID | File | What it asserts | On the base |
|---|---|---|---|
| `#4619.3ab17dbd` (bot's review) | `first-review.test.ts` (2) | Opened 09:00, a review at 09:05 by `review-helper` (`type: Bot`), then by `lint-checker[bot]` (`type: User`), and a person's at 15:00: `firstreview` reads 6 h (21 600 000 ms), `n` 1 | FAIL, both: `expected 300000 to be 21600000`, the 5 min of the bot's review |
| `#4619.5f9c77b9` (ready for review) | `ready.test.ts` (2) | Opened 09:00 day 1, `ready_for_review` 13:00 day 2, a person's review 15:00: reads 2 h, `n` 1. Then ready 10:00, draft 11:00, ready 13:00, review 15:00, draft 15:30, ready 16:00: still 2 h, from the second ready, not a ready after the review | FAIL, both: `expected 108000000 to be 7200000`, the 30 h from the opening |
| `#4619.5307c6e2` (first pass) | `first-pass.test.ts` (2) | Five merged: changes requested then approved by a person; approved by a person; changes requested by `code-review-app[bot]` alone; two with no review. `firstpass` reads `{ value: 0.5, n: 2 }`, and exactly one more reading of the repo beside `issuetomerge`, `firstpass` and `firstreview` reads 3 | FAIL, both: `firstpass` reads `{ value: 0.6, n: 5 }` (3 of 5), and no reading beside it (`[]` for `[3]`) |
| `#4619.1253a726` (merged last) | `merged-last.test.ts` | 40 merged: #1 merged 2025-11-02 and updated today, #2 to #40 merged in October and November 2026, each updated at its merge. `Forge.merged` lists #11 to #40, and not #1 | FAIL: the list contains #1, named in the failure; `sort=updated` read #1 and #12 to #40 |
| `#4619.fa7166f8` (timeline refused) | `timeline-refused.test.ts` | Four reviewed by a person, 1 h, 2 h and 3 h after opening, and #4 30 min after, its timeline refused: `firstreview` reads `{ value: 2 h, n: 3 }` | FAIL: `{ value: 1 h, n: 4 }`, #4's wait taken from its opening |

`BASE-FAILURE.txt` holds the run at the base. Each test fails at its assertion, for the reason its criterion names;
none at an import or a crash.

## Readings where the issue leaves a choice

- **A bot**: the forge marking the account `type: Bot`, or its login ending in `[bot]` whatever its type. Each is a
  test of its own, so a reader that checks one alone fails the other.
- **"Made ready"**: a `ready_for_review` event on the pull request's timeline (`/issues/<n>/timeline`, as Scope says
  "read from its timeline"), and "made a draft again" a `convert_to_draft` event. The second ready test adds a draft and
  a ready after the review, so a reader that takes the last ready of all, not the last before the review, fails it.
- **"3 are counted as not reviewed by a person"**: a reading of its own beside first-pass merges, as Scope says, read as
  the one reading of the repo besides `issuetomerge`, `firstpass` and `firstreview`, by its `value`. Its name and unit
  are the implementer's.
- **Changes requested by a person, then approved**: not a first pass, as on the base: a person sent it back once.
- **"The 30 read are the 30 merged last"**: `Forge.merged`'s list itself, read by number, since `lifecycleNumbers`
  doesn't say which pull requests it counted. The stub serves only the REST pull request list, so a fix lists by
  `created`, or pages the list and sorts by `merged_at`; a search or GraphQL query gets 404.
- **"Counts one fewer"**: `firstreview`'s `n` is 3 where 4 were reviewed. The refused pull request's wait from its
  opening sits below the other three, so a reader that counts it also reads a different value (1 h for 2 h). An odd
  count is expected, so the median isn't a choice between two middles.
- **No `lane.json`**: every test runs with a server of its own on port 0, builds nothing and reads no binary, clock
  gate or shared resource, so the suite stays in the parallel block.

## Changes made after the first draft

The first draft's `timeline-refused.test.ts` gave the refused pull request a 48 h wait from its opening, which left the
median at 2 h with or without it, so only `n` told the planted reader apart. It now waits 30 min, so the value does too.

## Run them

With Node 24, from the repo root, after `npm ci` and `npm run build --workspaces --if-present` (vitest loads
`vitest.config.ts` only once the workspaces are built):

```sh
node node_modules/vitest/vitest.mjs run tests/acceptance/4619 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/4619/tsconfig.json
```

A few seconds. Each stub server is closed after its file.
