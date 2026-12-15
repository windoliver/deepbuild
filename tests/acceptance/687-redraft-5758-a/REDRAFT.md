# Blind redraft for #687 AC16: one taste call on the piece's contact sheet

Written blind for dispute #5758 from issue #687's body, the design and the base commit `9be34d6237` ("Merge pull
request #5787"), by a job that never saw an implementation of #687. The implementing agent doesn't edit these files
(AGENTS.md, Proof).

## What it read

- Issue #687's body (its scope, its sixteen acceptance criteria and its Proof line), not its comments.
- The design: `node scripts/design-section.mjs --issue 687`, and in `docs/technical-design.md` the sections Ask, An
  ask and your answer getting back, and How we know version 0 works.
- At the base: `AGENTS.md`, `GLOSSARY.md`, `scripts/taste.mjs` (the taste records, the lane and `verdict`),
  `scripts/evidence-media.mjs` (how `push` commits a picture onto `refs/evidence/<n>` and lists it in
  `docs/evidence/<n>/media.json`), `scripts/proof-approvals.mjs` (`show`, `signersIn`), the record files and
  `media.json` files under `docs/evidence/`, and `tests/acceptance/3423`, `1592-redraft-ac4` and `2423-redraft-ac7b`
  for how suites read a record.

## The criterion

AC16, `#687.b78765b2`: "Whether the drawn look reads like a book's illustration and whether the lesson teaches its
point is one taste call on the piece's contact sheet, answered in the app and recorded; without it the run stays
INCONCLUSIVE, never PASS, and no criterion above reads a picture to judge it".

## How the judge decides

`judge(root)` in `taste-call.test.ts` reads one checkout:

1. The pictures held: each row of `docs/evidence/687/media.json` whose commit is on `refs/evidence/687` (`git
   merge-base --is-ancestor`) and holds `docs/evidence/687/<name>` with exactly the row's bytes and SHA-256. A row
   whose commit the object store lacks makes the run BLOCKED, naming `git fetch origin
   refs/evidence/687:refs/evidence/687`. A row whose commit is here but not on that ref (a sheet kept in the source
   tree), or whose bytes differ, holds nothing.
2. The records: `node scripts/taste.mjs lane` lists every taste record; those naming criterion `#687.b78765b2` count.
   A record speaks only for the pictures its `screenshots` name by SHA-256; one naming no picture, or a picture not
   held as step 1 found, is set aside.
3. The reviewed picture is the one the deciding record speaks for: among the records left, a call (`reads_as: call`,
   a person's or one an approver signed) comes before a reading, and the newest `when` first. `node scripts/taste.mjs
   verdict` on that one record gives the outcome: PASS for a person's looks right, FAIL for looks wrong, INCONCLUSIVE
   for an agent's reading no approver signed. No record left is INCONCLUSIVE.

The judge reads bytes and hashes only; it never looks at what a picture shows.

## Criterion, test and planted wrong programs

Every test is in `taste-call.test.ts`, its title tagged `AC16 #687.b78765b2`. Each planted program is a scratch git
repository under the OS temp folder: a 2 × 1 PNG committed onto `refs/evidence/687` as `push` does (a commit-tree of
`docs/evidence/687/<name>`, its parent the ref's last commit), `media.json` rows written as `push` writes them, and
records committed on `main`.

| Criterion | Test | Planted program | Reads |
| --- | --- | --- | --- |
| AC16 | this checkout's call on the sheet held on `refs/evidence/687` looks right | this checkout | PASS once the sheet is pushed and a person's call recorded |
| AC16 | planted: a right program | the newest sheet pushed under the same name, a person's looks_right on it, and an older person's looks_wrong on the older sheet beside it | PASS; a judge letting the older record decide fails it |
| AC16 | planted: no call | the sheet pushed, and the only call on it names another criterion | INCONCLUSIVE |
| AC16 | planted: a call on another hash | a person's looks_right on an older sheet, then a newer sheet pushed under the same name with no call | INCONCLUSIVE |
| AC16 | planted: bytes the ref does not hold | the called hash listed in `media.json`, and the ref's commit holding other bytes under that name | INCONCLUSIVE |
| AC16 | planted: a picture kept in the source tree | the sheet committed on `main`, its `media.json` row naming that commit, no evidence ref | INCONCLUSIVE |
| AC16 | planted: an agent's reading | an agent's looks_right on the held sheet, no approver's tag | INCONCLUSIVE |
| AC16 | planted: a person says looks wrong | a person's looks_wrong on the held sheet | FAIL |

## Not covered here

- "Answered in the app": a record can't show where the answer was given; the test holds the record to be a person's
  call on the held sheet, which only the app or a person writes.
- "No criterion above reads a picture to judge it" is a property of the other criteria's tests, which this blind job
  doesn't see. The judge here reads no pixels.

## How to run

From the repo root, with `node_modules` present:

```
NO_COLOR=1 node scripts/throttle.mjs test --wait 30 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/687-redraft-5758-a
node node_modules/typescript/bin/tsc -p tests/acceptance/687-redraft-5758-a/tsconfig.json
```

A plain clone lacks `refs/evidence/687`; once `media.json` lists the sheet, fetch it first with `git fetch origin
refs/evidence/687:refs/evidence/687`, or the checkout's test reads BLOCKED. `BASE-RUN.txt` holds the run at the
base: the checkout's test fails as INCONCLUSIVE (no record, no sheet), and the seven planted programs are its 7 passed
tests, each asserting the outcome the table gives. The default reporter names only the failing test; a rerun with
`--reporter=verbose` got no test grant within 12 minutes, so the per-program lines were not recorded.
