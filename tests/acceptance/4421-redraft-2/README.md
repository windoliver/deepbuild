# Acceptance tests for #4421 (redraft 2): scoped waivers approved by a person, and no carried PASS on unobserved reads

Written blind by a job that saw only issue #4421, the design and base commit `813bf1947` (`main`; the brief named
`e78fd92d8`, an ancestor whose `packages/verdicts` is the same). No implementation existed. The implementing agent
doesn't edit these files (AGENTS.md, Proof). A dispute goes to a blind redraft of this job (design: Dogfooding).

This folder covers two of the issue's criteria only: `#4421.980904f9` (waivers) and `#4421.41187580` (carry). The
TLA+ criterion, the learned-layer criterion and the "all #28, #62, #355 and #356 suites pass unchanged" half of the
carry criterion are not asserted here.

## What was read

- Issue #4421 as of December 3, 2026 (open): its findings 3 and 4, Scope, acceptance criteria and its one comment.
- The design: `node scripts/design-section.mjs --issue 4421` (The learned layer, and How runs become one of five
  verdicts: its rule table, Pinned to a commit, Known failures are waivers). AGENTS.md.
- At the base, for surfaces and never for expected values: `packages/verdicts/src/index.ts`, `types.ts` (`ClaimInput`,
  `Waiver`, `Run.reads`) and `engine.ts` (`waivedFailure`, `Selection.carry`, `declaredCarry`, `readChanged`,
  `isCovered`, `selectReruns`, `judge`). `tests/acceptance/28/helpers.ts`, whose builders these tests reuse, and
  `tests/acceptance/4470/` for the format. `scripts/proof-runs.mjs` (`twinOverlay`) and `scripts/twins-lint.mjs`.

## Run them

```sh
npm ci
node node_modules/vitest/vitest.mjs run tests/acceptance/4421-redraft-2
node node_modules/typescript/bin/tsc -p tests/acceptance/4421-redraft-2/tsconfig.json
```

Run from the checkout's root. The tests import `verdict` and `selectReruns` from `@deepbuild/verdicts`'s entry,
`packages/verdicts/src/index.ts`, as #28's suite does, so no build is needed. Pure and fast; no lane.json. On the base
`tsc` reports the waivers' `test` field, which `Waiver` lacks there; the criterion names that field.

## Criteria to tests

Each tag is `#4421.` plus the first 8 hex of the SHA-256 of the criterion's text, trimmed and with white space
collapsed, as `criterionId` in `scripts/proof-change.mjs` computes it.

| Tag | File | Test |
|---|---|---|
| `#4421.980904f9` | `waivers.test.ts` | a waiver approved_by codex does not waive a claude-code claim's failure, where the same waiver approved by you does |
| `#4421.980904f9` | `waivers.test.ts` | a waiver for (check, test_A, "timeout") fails to waive (check, test_B, "timeout"), and still waives test_A |
| `#4421.41187580` | `carry.test.ts` | a passed run of A with reads = [] does not carry across a change to package-lock.json / package.json / Cargo.lock, which another check's glob covers: A runs again and is not PASS (one test per path) |
| `#4421.41187580` | `carry.test.ts` | the same passed run of A, with its reads recorded, still carries PASS across a change to docs/guide.md that another check's glob covers |

### Waivers

One check, `flaky`, ended, with one failed run on the claim's commit whose one failure is `test_A` or `test_B` with
message `timeout`. The claim's agent is `claude-code`. The waiver is `{ check: 'flaky', test, error: 'timeout', owner:
'you', approved_by, ends: { date: now + 20 days } }`. Expected, from the design's table: a failure no waiver accepts
fails the check (`FAIL`, its reasons naming the test); a run whose every failure is waived leaves the check unwatched,
`INCONCLUSIVE`. The control (approved by `you`, for `test_A`, failing on `test_A`) shows the waiver itself would apply,
so each test isolates one thing: who approved it, or which test it names. On the base, both `FAIL` expectations get
`INCONCLUSIVE`.

### Carry

Check `A` declares `src/a/**`; check `shared` declares `*.json`, `*.lock` and `docs/**`. Each passed once on the parent
commit. The claim's commit changes one path. With `A`'s run reading nothing recorded (`reads: []`) and the change a
lockfile or manifest `shared`'s glob covers, `A` must be in `selectReruns(...).rerun` and its result in `verdict(...)`
must not be `PASS`. On the base it carries: `declaredCarry` holds because the path is covered by another check, and
`readChanged` finds nothing in an empty read set. The last test is the control: with `A`'s reads recorded
(`src/a/index.ts`) and a change to `docs/guide.md`, which only `shared` declares, `A` keeps its carried `PASS`, so the
first tests are about unobserved reads and a shared file, not about carrying in general.

## Twins

`twins.json` maps each criterion to its twins. Each is a `lines.json` editing `packages/verdicts/src/engine.ts`; every
`find` matches exactly once at the base. A fix is likely to change the waiver lines and `declaredCarry`'s line; if it
does, the implementer replaces the `find` text with the fixed lines, keeping `wrong` as it is.

| Twin | Criterion | What it plants | Caught by |
|---|---|---|---|
| `waiver-ignores-test` | `#4421.980904f9` | `waivedFailure` accepts only `approved_by === 'you'` but matches on check and error alone, ignoring `test` | the test_A/test_B test: test_B is waived, `INCONCLUSIVE` |
| `waiver-any-other-approver` | `#4421.980904f9` | `waivedFailure` scopes by `test` but accepts any approver other than the claimant | the codex test: codex's waiver applies, `INCONCLUSIVE` |
| `manifest-only-package-lock` | `#4421.41187580` | `declaredCarry` refuses the carry only for `package-lock.json` | the `package.json` and `Cargo.lock` tests |
| `rerun-keeps-carried-pass` | `#4421.41187580` | `selectReruns` reruns a check whose runs recorded no reads, but the verdict still counts the carried run | each reads = [] test: `A` is `PASS` |

## Readings where the issue and the design leave a choice

- **A trusted human approver** is `you`, the design's name for the person (`applied_by: "you"`, "your approval").
  `codex` is an agent's name, not the claimant's, so it is the issue's cross-agent case.
- **"Rejected"** is read through `verdict`: the failure stays a failure, so the check is `FAIL`.
- **"Does not carry PASS"** is read as the check being in `selectReruns`' rerun list and its verdict result not
  `PASS`; which non-PASS result it has while its rerun is to come is the engine's.
- **"Shared manifest"** is `package.json` at the root; the lockfiles are `package-lock.json` and `Cargo.lock`.

## Not asserted

The TLA+ models, the learned layer's taint and loosening rules, `global_inputs`, `isFix` overlap of failing tests,
whether a check with observed reads carries across a lockfile change, and the #28/#62/#355/#356 suites.
