# Acceptance tests for #4421: waivers a person approves for one test, and no carried PASS across a shared manifest

Written blind, as redraft 1, by a job that saw only issue #4421, the design and the base commit `813bf1947` (`main`;
the brief named `e78fd92d8`, whose `packages/verdicts` is byte-identical). No implementation existed. The implementing
agent doesn't edit these files (AGENTS.md, Proof). A dispute goes to a further blind redraft (design: Dogfooding).

This folder covers two of the issue's four criteria. The TLA+ criterion and the learned-layer criterion are not here.

## What was read

- Issue #4421 as of December 3, 2026 (open): its evidence status note, four findings, Scope, acceptance criteria and
  Proof, and its one comment (the waiver line is still on `main`).
- The design: `node scripts/design-section.mjs --issue 4421` (Verdicts: known failures are waivers, approved by you,
  never by the agent whose claim it would cover). AGENTS.md.
- At the base, for surfaces and never for expected values: `packages/verdicts/src/index.ts`, `engine.ts`
  (`Selection.carry`, `declaredCarry`, `isCovered`, `waivedFailure`) and `types.ts` (`Waiver`, `Run.reads`,
  `ClaimInput`); `packages/verdicts/test/verdicts.test.ts` and `tests/acceptance/28/rules.test.ts` for how claims and
  waivers are written, where `approved_by: 'you'` is the person; `scripts/proof-change.mjs` (`criterionId`) and
  `scripts/twins-lint.mjs`; `tests/acceptance/4470/` for the format.

## Run them

```sh
npm ci
npm run build --workspaces
node node_modules/vitest/vitest.mjs run tests/acceptance/4421-redraft-1
node node_modules/typescript/bin/tsc -p tests/acceptance/4421-redraft-1/tsconfig.json
```

From the checkout's root with the repo's Node. Pure calls into `@deepbuild/verdicts`: no hub, cargo, network or model.
The folder takes well under a second and runs with the parallel suites, so it has no `lane.json`.

## Criteria to tests

Each tag is `#4421.` plus the first 8 hex of the SHA-256 of the criterion's text, trimmed and white space collapsed.

| Tag | File | Test |
|---|---|---|
| `#4421.980904f9` | `waivers.test.ts` | a waiver for (check, test_A, "timeout") stamped approved_by codex on a claude-code claim is rejected, so the failure is FAIL, while the same waiver approved by you accepts it |
| `#4421.980904f9` | `waivers.test.ts` | a waiver approved by you for (check, test_A, "timeout") does not waive (check, test_B, "timeout"), which is FAIL |
| `#4421.41187580` | `carry.test.ts` | selectReruns runs the check with r.reads = [] again when %s changed, though another check's glob covers that file (`package-lock.json`, `Cargo.lock`, `package.json`) |
| `#4421.41187580` | `carry.test.ts` | verdict does not count the PASS of the check with r.reads = [] from before %s changed, so neither the check nor the claim is PASS (same three files) |

### Waivers (`#4421.980904f9`)

The claim's agent is `claude-code`. Check `check` has one failed run on the claim's commit whose one failure is test
`test_A` (or `test_B`) with message `timeout`. The waiver names `check`, `test` and `error: 'timeout'`, owner `you`,
ends 30 days after `now`. Each rejection is paired with the same claim and waiver approved by `you` on `test_A`, which
must not be FAIL, so the rejection is the approver's or the test's and nothing else. The waiver is built as a value,
not a typed literal, so the folder compiles whether or not `Waiver` declares `test`.

On the base both tests should fail at their first assertion: `codex` differs from `claude-code`, and the base matches
error text only.

### Carry (`#4421.41187580`)

Check `unread` declares `src/a/**` and passed on the parent commit with `reads: []`. Check `manifests` declares the
three shared files and passed on the claim's commit. The only change from the parent is one shared file. The claim's
outcome then hangs on whether `unread`'s PASS carries. On the base it carries (the file is not `unread`'s input, and
`manifests` covers it), so `unread` is kept, not rerun, and the claim is PASS.

Not asserted: whether a check with observed reads, or a declared `global_inputs`, carries across such a change; what
`unread`'s result is once it does not carry (pending is expected, the test only says not PASS); and the criterion's
second half, that the `#28`, `#62`, `#355` and `#356` suites pass unchanged, which is the implementer's to run.

## Twins

`twins.json` names three line-form twins in `packages/verdicts/src/engine.ts`. Each `find` matches the base once.
Each `wrong` compiles at the base (`'test' in w` narrows `Waiver` there). The fix is likely to change the lines they
find. If it does, the implementer replaces the `find` text with the fixed lines it covers, keeping `wrong` as it is,
and removes nothing else.

- `waiver-ignores-test` (`#4421.980904f9`): `waivedFailure` accepts only `approved_by === 'you'` but matches by
  check and error text alone. Caught by the test_B test.
- `waiver-any-other-approver` (`#4421.980904f9`): `waivedFailure` binds the waiver to `f.test` but accepts any
  approver other than the claim's agent. Caught by the codex test.
- `carry-unread-covered-manifest` (`#4421.41187580`): `Selection.carry` restored to the base's rule written out in
  place, carrying when no changed path is a declared input and every changed path is covered by some check's glob.
  Caught by both carry tests.

## Readings where the issue and the design leave a choice

- A trusted person approver is `you`, as the design and every existing waiver fixture write it.
- "Shared manifest" is read as `package.json` beside the two lockfiles the issue names.
