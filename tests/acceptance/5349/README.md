# Acceptance tests for #5349: readIssue reads the criteria under a `## Acceptance criteria` heading

Written first, blind, from issue #5349 (What happens, Scope, its two acceptance criteria), AGENTS.md's four invariants
(the issue links no design section) and base commit `fe5c2e690b`, by a job that never saw an implementation. Never
edit these; a dispute goes to this job's blind redraft (design: Dogfooding). The test files hold no comments, so what
they would say is here.

What this job read at base: `scripts/proof-change.mjs` (`readIssue`, `criterionId`), how `scripts/spine.mjs` and
`scripts/proof.mjs` call `readIssue`, the twin rules (`scripts/proof-runs.mjs` `twinsOf` and `twinOverlay`,
`scripts/twins-lint.mjs`, `tests/acceptance/1832/README.md` The line form), the lane file rules (`scripts/lanes.mjs`,
`scripts/lanes-lists.mjs`, `scripts/alone-lint.mjs`), and for the form `tests/acceptance/5297/`,
`tests/acceptance/1175-redraft-ids/`, `tests/acceptance/1890/` and `tests/acceptance/594/`.

## The surface

`readIssue(root, change)` from `scripts/proof-change.mjs`, called as `scripts/spine.mjs` calls it, with
`{ commits: [{ message: 'Closes #5297' }] }`, and `DEEP_PROOF_ISSUES` set to a folder of `fixtures/`, so it reads the
body from `<folder>/5297.md` and never calls `gh` or the network. The tests compare the `criteria` it returns, each
`{ id, text }`, with the expected values in `helpers.mjs`.

An ID is `#<n>.` and the first 8 hex digits of the SHA-256 of the checkbox line's text after `- [ ] ` or `- [x] `,
trimmed, with runs of white space made one space, as the private `criterionId` gives it. For #5297's two lines these
are `fcb6a357` and `4b54cbf5`, the IDs `tests/acceptance/5297/README.md` names. `helpers.mjs` writes them as
`` `#${ISSUE}.<hex>` `` so no file here carries a literal #5297 tag for the proof lanes to read as a test of #5297.

## Fixtures

- `fixtures/filed/5297.md`: #5297's body byte for byte, as `gh issue view 5297 --repo windoliver/deepbuild --json body
  -q .body` printed it on 2026-12-11: 1,774 bytes, the body's 1,773 and the newline `-q` adds. Its sections are headed
  `## What happens`, `## Scope` and `## Acceptance criteria`, the last holding two `- [x]` lines.
- `fixtures/level-3/5297.md`: the same body headed the older way, every `## ` heading made `### `, with a
  `### Proof` section added after the criteria holding one `- [ ]` line. Main reads the two criteria and not the
  Proof line, as its section ends at the next heading.

## Criteria to tests

Each test's name starts with its criterion's ID: `#5349.` and the first 8 hex of SHA-256 of the criterion's text,
trimmed, white space collapsed.

| Criterion | ID | Test | Planted twin |
|---|---|---|---|
| 1. For #5297's body, `readIssue` returns its two criteria, with the IDs `criterionId` gives for each checkbox line | `#5349.1f44fd3f` | `ac1-level-two-heading.test.mjs`: `readIssue` on `fixtures/filed/5297.md` returns exactly #5297's two criteria, in order, each with its text and ID | `ids-from-whole-checkbox-line`: `readIssue` hashes the whole matched line, `- [x] ` included, in place of the line's text. It reads both criteria with the right text and wrong IDs, so the test fails naming the IDs it found |
| 2. An issue headed `### Acceptance criteria` still returns the same criteria as on main | `#5349.cad619b2` | `ac2-level-three-heading.test.mjs`: `readIssue` on `fixtures/level-3/5297.md` returns what main returns: the same two criteria and IDs, and not the Proof section's line | `level-three-heading-unread`: after reading the body, `readIssue` turns `### Acceptance criteria` into `#### Acceptance criteria`, as a fix that reads only a level-2 heading would read it. It returns no criteria, so the test fails naming the empty list |

Each failure message prints the whole value `readIssue` returned.

The twins are kept as their wrong lines (`twins/<name>/lines.json`, The line form): one edit each of
`scripts/proof-change.mjs`. `ids-from-whole-checkbox-line` replaces the `const criteria = …` line; `level-three-heading-unread`
adds one line after `if (body === null) return …`. Neither touches the line that splits out the section, which the fix
is expected to change. If the fix rewrites either line they edit, the proof lane reads that twin as stale, and its
lines go to this job's blind redraft.

## Run

From the repo's root, with the locked dependencies installed (`npm ci --no-audit --no-fund`; `proof-change.mjs` imports
`typescript`):

```sh
node scripts/throttle.mjs test --wait 30 -- node --test --test-concurrency=1 tests/acceptance/5349/
```

Neither file builds or starts anything: each reads one fixture through `readIssue`. `lane.json` runs the folder alone
because `helpers.mjs` sets `DEEP_PROOF_ISSUES` on its own process; nothing is timed or slow.

The proof lanes lay each twin over the change as `twins.json` names it. This job asked once, under a test grant, to run
them at the base in scratch trees: `git archive HEAD scripts package.json`, this folder copied in, the checkout's
`node_modules` linked, the twin's lines laid on `scripts/proof-change.mjs`, then the same `node --test` command, with no
`GIT_*` variable in the environment. No grant came (`TWINS-RUN.txt`).

## On the base

`BASE-FAILURE.txt` records the run at `fe5c2e690b`, and `TWINS-RUN.txt` the twins' run. Both are `INCONCLUSIVE`:
no test grant came within their 30-minute waits, so no test ran, on the base or on a twin. What the base should show,
from its source: criterion 1's test fails at its assertion with `criteria: []`, as main splits the body only at
`### Acceptance criteria`; criterion 2's test passes. Each twin's lines match at exactly one place in the base's
`scripts/proof-change.mjs`.
