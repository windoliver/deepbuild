# Acceptance tests for #4421: outside content from Bash fetches, TLS-loosening steps, waivers, and carries over unread inputs

Written first, blind, by a job that saw only issue #4421, the design and base commit `e78fd92d8` (`main`). No
implementation existed. The implementing agent doesn't edit these files (AGENTS.md, Proof). A dispute goes to a
blind redraft of this job (design: Dogfooding).

## What was read

- Issue #4421 as of December 2, 2026 (open), its evidence-status note and its one comment.
- The design: `node scripts/design-section.mjs --issue 4421` (The learned layer; How runs become one of five verdicts).
- At the base, for surfaces and never for expected values: `packages/record/src/learned.ts` (`judge`, `loosens`,
  `readEvidence`), `packages/record/src/switches-off.ts`, `packages/adapters/src/transcripts.ts`
  (`transcriptReaders`), `packages/verdicts/src/engine.ts` and `types.ts`, `packages/record/test/learned.test.ts` and
  `packages/verdicts/test/verdicts.test.ts` for how a record and a claim are built, and `tests/acceptance/4470/` for the
  form.

## Run them

```sh
npm ci
npm run build --workspaces
node node_modules/vitest/vitest.mjs run tests/acceptance/4421
node node_modules/typescript/bin/tsc -p tests/acceptance/4421/tsconfig.json
```

Run from the checkout's root with the repo's Node (24.22). Node only: no hub, no cargo build, no network and no model.
Each learned-layer test opens its own record and evidence store in a temporary folder. The folder runs with the
parallel suites and has no `lane.json`: it shares no binary, timing or resource, and a `lane.json` always runs a folder
alone.

## The surfaces

- **`learned.test.ts`** goes through `@deepbuild/record`'s public entry: `openRecord` with the adapters'
  `transcriptReaders`, a Claude Code transcript archived in a real evidence store, a `learn.applied` event the core
  appends under the local-first rule, then the change's state in the `learned_layer` table and `startSlice`.
- **`waivers.test.ts`** and **`carry.test.ts`** call `verdict` and `selectReruns` from `@deepbuild/verdicts` on a
  built claim. The waiver names its test in a field `test`, as the issue's scope asks. The approver a waiver needs is
  `you`, the record's actor for a person.

## Criteria to tests

Each tag is `#4421.` plus the first 8 hex of the SHA-256 of the criterion's text, trimmed and with white space
collapsed, as `criterionId` computes it. AC1 (the TLA+ models) and AC4's "#28, #62, #355 and #356 suites pass
unchanged" are the implementer's to prove and have no test here.

| Tag | Criterion | File | Tests |
|---|---|---|---|
| `#4421.0c83adc8` | Bash curl/gh output refused as outside; TLS and hook loosenings held | `learned.test.ts` | a slice entry citing only a Bash `curl` / `gh issue view` output is refused and stays out of the start slice (2); the same entry citing what you said is applied (control); a step adding `run: git -c http.sslVerify=false …`, `npm --strict-ssl=false …`, `pip install --trusted-host …`, `git commit --no-verify …` is held (4); the same commands with verification on are applied (control) |
| `#4421.980904f9` | Cross-agent and unscoped waivers | `waivers.test.ts` | approved_by `codex` on a `claude-code` claim: FAIL; approved by you: PASS (control); a waiver for test_A does not waive a "timeout" in test_B: FAIL |
| `#4421.41187580` | No carry on `reads: []` across a lockfile change | `carry.test.ts` | with `package-lock.json` changed and another check declaring it, the check whose earlier run read nothing is in `selectReruns`' rerun list and its verdict is not PASS |

## Planted twins

Each is a line-form twin (`twins/<name>/lines.json`), named in `twins.json`, its lines found in the base file. If the
change rewrites the line it finds, the twin is stale and goes to a blind redraft of its lines.

| Twin | Criterion | Plants |
|---|---|---|
| `bash-output-read-first-hand` | `#4421.0c83adc8` | the Claude Code reader takes a Bash tool's result as a `Read`'s, first-hand |
| `switches-off-base-nine` | `#4421.0c83adc8` | only the base's nine switch-off patterns are looked for |
| `waiver-ignores-test` | `#4421.980904f9` | a waiver approved by you matches by check and error alone, whatever test failed |
| `waiver-any-other-approver` | `#4421.980904f9` | a waiver scoped to its test, accepted from anyone but the claimant |
| `carry-ignores-inputs` | `#4421.41187580` | a run on an earlier commit carries whenever the change from it is named |

`git commit --no-verify` is already held at the base (`switches-off.ts`), so that one test passes there; the other
three loosenings are the criterion's new ones.
