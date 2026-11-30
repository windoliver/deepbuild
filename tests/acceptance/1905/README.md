# Acceptance tests for #1905: rules written once

Written first, blind, from issue #1905 (its report, Scope, three acceptance criteria and Proof), the design and base
commit `84146ee88`, by a job that never saw an implementation. The implementing agent doesn't edit these files
(AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding). Node's test runner and built-ins
only; the `.mjs` files hold no comments (the comment ratchet's ceiling for a new file is 0), so what they would say is
here.

| AC | ID | Test |
|---|---|---|
| AC1 | `#1905.dfe4d327` | `ac1-one-definition.test.mjs` |
| AC2 | `#1905.d9c49b8b` | `ac2-doctor-fixes.test.mjs` |
| AC3 | `#1905.6f3b1f79` | `ac3-type-check.test.mjs` (the type-check half; the suites half is a person's recorded run, below) |

Run, from the repo's root, under Node 24 (AC3 needs `npm ci` done; it type-checks every package: 45 s on a quiet Mac, 8 min under load):

```
node --test --test-concurrency=1 'tests/acceptance/1905/*.test.mjs'
```

## What was read

`AGENTS.md`; the issue; `docs/technical-design.md` (Dogfooding; Built to be hard to get wrong); suite
`tests/acceptance/1688/` for the house shape; `scripts/twins-lint.mjs`, `scripts/proof-runs.mjs` (`twinOverlay`, the
before lane's twin rules); the sites the issue names, confirmed on this base (they had moved since `6a6d6b4f` only by
line numbers); `packages/conformance/src/families.ts` (where the doctor family's codes come from) and
`packages/contracts/schemas/doctor.item@1.json`.

## The surfaces (my choice where the issue leaves it open)

- **Which sources AC1 reads.** The non-test TypeScript under `packages/<p>/src` of the ten packages the issue names
  for these rules: `asks`, `budget`, `buying`, `record`, `resolver-decisions`, `conformance` and the four check packages
  `checks-host`, `checks-numbers`, `checks-review`, `checks-work`. Block and line comments are blanked first, so a
  comment quoting a rule is no copy. Hits of one rule on lines of one file no more than three apart are one site, so a
  definition wrapped over lines counts once.
- **What a definition of each rule is.** A rule is found by what it spells, not by the name it is bound to, so a site
  that imports the one definition (under any name) is no copy, and a copy renamed is still one:
  - `isAgent`: a binding named `isAgent`, or `<w> === 'hook' || <w>.startsWith('mcp:')` inline.
  - the `{ app, cli }` writer set: an object literal of exactly the keys `app` and `cli` (the `TRUSTED` maps), an array
    literal of exactly `'app'` and `'cli'` (`YOURS`' `new Set([...])`), or `<w> === 'app' || <w> === 'cli'` inline.
  - the coverage bound: `Math.max(2 * <n>, 50)` (either argument order).
  - `letters`: a binding named `letters`, or `.replace(/[^0-9A-Za-z]/g, '')` inline (either range order).
  - `hold`: the line that refuses a result lacking `testsRun`, `failures` or `read` (its message, `the result lacks its
    testsRun, failures or read`, which a person reading a kit's finding sees).
  - `grace`: `Math.max(100, <deadline>)`.
  - `broke`: `fail(<rule>.message, [<rule>.code], ...)`.
  - `planted`: the planted runner's builder, `codes: [<rule>.code], breaks: <rule>.id`.
  - `OUTCOMES`: an array literal of exactly the seven run outcomes, in any order.
- **One, and where.** Each rule must be found exactly once. None found is a failure too (a rule the scan can't find
  can't be shown to be written once; if the one definition is spelled in a way these miss, that is a dispute for the
  blind redraft). The writer predicates' one definition must be in `packages/record/src` ("The record exports one of
  each"); the five kit helpers' in `packages/conformance/src` ("Conformance exports them once"). The coverage rule's
  home is not stated, so any one of the ten packages passes.
- **AC2's contract.** The doctor family's codes are the enum at `/properties/code` of
  `packages/contracts/schemas/doctor.item@1.json`, as `codeFamilies` reads them (`families.ts`, `SOURCES.doctor`). A
  fix line of its own is a key in `DOCTOR_FIXES` of `packages/conformance/src/planted.ts` (the issue names that object)
  whose value is a non-empty string literal, not the same text as another doctor code's line.
- **AC3's type-check.** `tsc --noEmit -p packages/<p>/tsconfig.json` with the checkout's own TypeScript, for every
  package that has a `tsconfig.json` (37 at this base; `channels`, `checks`, `jobs` and `sources` have none), and the
  ten named packages must be among them. Every one passes at this base.

## Checked by hand: the suites half of AC3

"The suites that cover the touched files pass unchanged against the merge base" is a person's recorded run, not a
test here: `node scripts/affected.mjs` on the change runs every suite that reaches the touched files, for a change over
ten packages for a long time, and its results depend on the machine's load and `known-failures.json`. The record is
that run on the change compared with the same run on the merge base, showing no new failure, plus
`git diff --stat <merge base> -- 'packages/*/test' '**/*.test.*'` showing no covering test file edited ("unchanged").
A twin can't plant that failure (the before lane refuses a twin that replaces files under the test paths), and a
tagged test that passes on every wrong program proves nothing, so neither half is asserted here. Without that record
AC3 stays INCONCLUSIVE and the pull request says `Part of #1905`, however `ac3-type-check.test.mjs` reads.

## Twins

`twins.json` names one twin, `type-error`, for AC3: its `lines.json` adds a local `const zorvanthicPlanted: number =
'a string, not a number';` at the top of `codeFamilies` in `packages/conformance/src/families.ts` (a file this issue
has no reason to touch, so its `find` line stays put). The conformance package's type-check then fails (TS2322), and so
must the test. AC1 and AC2 fail on the merge base at their assertions, so they need none.

## At the base

`BASE-FAILURE.txt` holds the base run (`84146ee88`): 1 pass, 2 fail.

- AC1 fails for the expected reason, naming each copy: `isAgent` 4 (`asks/src/answers.ts`, `budget/src/index.ts`,
  `record/src/lifecycle.ts`, `record/src/projections.ts`), the writer set 5 (`asks`, `budget`, `buying` `TRUSTED`;
  `record/src/learned.ts` `YOURS`; `record/src/lifecycle.ts` `trusted_path`), the coverage bound 2 (`asks`,
  `resolver-decisions`), `letters` 4 (`asks/src/model.ts`, `record/src/learned.ts`, `record/src/projections.ts`,
  `resolver-decisions`), `hold`, `broke` and `planted` 4 each (the four check kits), `grace` 5 (the four kits and
  `conformance/src/slots/check-kind.ts`) and `OUTCOMES` 5 (the four kits and conformance's `RUN_OUTCOMES`).
- AC2 fails for the expected reason, naming `job_failing` and `notifications_off`, and with them six more codes the
  contract gained after `6a6d6b4f` that have no fix line either: `not_loaded`, `handler_set_aside`,
  `footprint_unknown`, `proofs_unreadable`, `hook_outside_contract`, `source_unresolved`. The criterion is "every
  doctor code in the contract", so all eight need their own line.
- AC3 passes at the base, plainly: nothing has changed, and every package type-checks. Its twin is the wrong program it
  catches (the twin run is in `BASE-FAILURE.txt` too).

## Copies outside the named sites (not pinned here)

The same rules are spelled outside the packages the issue names; this suite doesn't read them, as the issue's audit
didn't list them. A follow-up issue can: `YOURS = new Set(['app', 'cli'])` in `packages/wiki/src/index.ts`; `letters`
in `packages/archive/src/index.ts`, `packages/hub/src/hub-shared.ts` and inline in `packages/readings/src/record.ts`
and `lifecycle.ts` (`readings` depends on no package); `OUTCOMES`, `grace`, `hold`, `broke` and the planted builder in
`packages/proof/src/kit.ts`; and `OUTCOMES` in `packages/verdicts/src/conduct.ts`.
