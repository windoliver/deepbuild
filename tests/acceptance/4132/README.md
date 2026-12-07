# Acceptance tests for #4132: #164's physics labs keep three statics the canvas lint refuses

Written first, blind, from issue #4132 (its table, Scope, Acceptance criteria and Proof), `docs/technical-design.md`
(Dogfooding, Repo guards) and base commit `16ebe63b5` (`origin/main`), by a job that never saw an implementation. The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

## What was read

- At the base, for surfaces only: `scripts/canvas-lint.mjs` (one line per finding, a `PASS` or `FAIL` verdict line;
  a finding `lint/canvas/accepted.json` accepts with the scan's count prints no line), `lint/canvas/accepted.json`
  (it holds all three files at the base, each with its static named in `why`), `scripts/known-lists.mjs` (`knownText`:
  `scripts/known-failures.json` merged with its `known-failures/` parts), `tests/acceptance/164/` (lane.json, twins.json).

## Criteria and tests

| Criterion | ID | Test |
| --- | --- | --- |
| 1. `node scripts/canvas-lint.mjs` prints no line for the three files | `#4132.14f795e4` | `lint.test.ts`: runs the lint on the checkout; it must reach a `PASS` or `FAIL` line, print no line naming any of the three files, and get that silence from the code, not from `lint/canvas/accepted.json` (which must name none of them) |
| 2. #164's suites pass as before, and each planted program still fails its criterion | `#4132.1fdfe299` | none here: the proof is `tests/acceptance/164/` itself, run on the change, and its before lane with `tests/acceptance/164/twins.json` (each planted program must still fail its criterion) |
| 3. Neither list names any of the three | `#4132.a99edc10` | `lists.test.ts`: `scripts/known-failures.json` with its parts, and `lint/canvas/accepted.json`, name none of the three files or statics |

Criterion 1 is read as the issue's Proof means it: on the base the lint already prints nothing for the three files,
because `accepted.json` accepts each one's static; the criterion is met only when the lint's own scan finds nothing there.

## Run them

```sh
export PATH="$HOME/.nvm/versions/node/v24.22.0/bin:$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH"
npm ci
node node_modules/vitest/vitest.mjs run --root tests/acceptance/4132 --no-file-parallelism
```

`lint.test.ts` runs cargo clippy over every canvas scope crate in the checkout's target (lane.json: alone, slow).
At the base both test files fail; `BASE-FAILURE.txt` holds the output.
