# #29: whose checks count (group `own`)

Blind acceptance tests for two of #29's criteria, written from the issue, the design and the base commit only.

- **Base:** `c48d119468004d08eaaf6735a57409d79c4c85b2`.
- **Read:** issue #29's text, saved verbatim for this job (Scope, "Whose checks count", and criteria 21 and 22);
  `AGENTS.md`; `docs/technical-design.md` (Done gate, Whose checks count); the harness `tests/acceptance/29/helpers.ts`,
  `h-a.ts`, `h-c.ts`, `h-d.ts` (only `helpers.ts`'s `makeRepo`, `commitFiles` and `git` are imported);
  `tests/acceptance/28-ids-runs/` (README, twins, tsconfig) and `tests/acceptance/1832/README.md` for the folder and
  twin format. Product code at the base: `packages/gate/src/own.ts`, `claim.ts`, `index.ts`;
  `packages/verdicts/src/engine.ts` and `types.ts`; `packages/hub/src/gate-runner.ts` (`verdictOf`, `ownChanged`,
  `headOf`) and `claim-changes.ts` (`changesOf`). No other test, PR, branch, issue comment or git log message was read.

## The surface and its production caller

`ownChanges` and `claimVerdict` from `@deepbuild/gate`'s public entry. The hub calls both in production:
`GateRunner.verdictOf` (`packages/hub/src/gate-runner.ts`) takes, for each check, `ownChanged(c, e)` =
`ownChanges(c.changes, headOf(e).read)`, the claim's changed files that are the check's own by what its last run on the
snapshot read, and passes the check to `claimVerdict` with `source: 'own'` when that list isn't empty, else its locked
source (`definition`). The tests make the same two calls in the same order. The claim's changes come from a real git
repository, read the way the hub's `changesOf` reads them: `git diff --name-only --no-renames <base>`, and `scripts` true
when package.json's `scripts` differ. `changesOf` isn't on the hub's public entry, so the test reads git itself.

A run's read files are given as its runner would record them for a vitest run, `make test` or `just test`: the
command's script file (package.json, Makefile or justfile), `src/cart.ts`, `test/cart.test.ts` and
`test/__snapshots__/cart.snap`.

`checkSource` in `packages/gate/src/own.ts` also compares the Makefile or justfile *target's* body. Nothing outside
tests calls it, so it isn't tested here (see Not proven).

## Criteria

| Criterion | Tests (`it`, in `own.test.ts`) | Twins and what each breaks |
|---|---|---|
| `#29.984b5b39` an approved check whose read files, or the package script, Makefile or justfile target it runs, the diff changed is the agent's own: it can send back, never pass; the assertion-only fixture never reaches PASS, its clean twin does | an assertion-only diff of `test/cart.test.ts` is own and INCONCLUSIVE on three passing runs, naming the agent's own check and `npm test`; the clean twin (only `src/cart.ts`) is PASS; an own check failing three times is FAIL with a send-back naming `npm test`; a change to the `test` script `npm test` runs is own, not PASS; package.json changed outside `scripts` stays counted and PASS; a change to the Makefile `test` target (`make test`) or the justfile `test` recipe (`just test`) is own, not PASS | `never-own`: no changed file is ever the check's own; `own-passes`: the engine lets an own check pass a requirement; `own-cant-fail`: an own check's runs never reach the engine, so it can't send back; `scripts-not-own`: a changed package script doesn't count; `make-just-not-own`: a changed Makefile or justfile doesn't count; `any-package-json-own`: any package.json change counts, scripts or not; `every-read-is-own` (shared): every read file is own |
| `#29.9e49e316` `npm test` reads `src/cart.ts` and `test/cart.test.ts`: only `src/cart.ts` changed stays counted and can PASS; also changing `test/cart.test.ts` or `test/__snapshots__/cart.snap` makes it own | `src/cart.ts` alone: no own file, PASS; plus `test/cart.test.ts`: own names it, INCONCLUSIVE; plus `test/__snapshots__/cart.snap`: own names it, INCONCLUSIVE | `every-read-is-own`: the rule the criterion names, which leaves the first INCONCLUSIVE; `never-own`; `own-passes`; `test-files-only`: only `*.test.*`/`*.spec.*` files are own, so the snapshot isn't |

Each twin is one line edit (`twins/<name>/lines.json`); every `find` occurs exactly once at the base (checked with
`node -e`). Every tagged `it` should fail at an assertion on at least one twin under its own id.

## Readings

- "Read files" are the check's own files among what its run read (test, fixture, snapshot and script folders), not
  every file it read. Criterion 22 rules out the other reading.
- The snapshot `test/__snapshots__/cart.snap` is in the run's recorded reads, as a vitest run with `toMatchSnapshot`
  reads it. Criterion 22 says the check "reads `src/cart.ts` and `test/cart.test.ts`". If the snapshot is meant to be
  own even when the run's record doesn't list it, these tests don't cover that.
- "The package script it runs changed" is tested as the `test` script changing. A change to package.json outside
  `scripts` keeps the check counted. These tests don't decide a change to a *different* script, or to a different
  Makefile or justfile target. At the base, `ownChanges` counts any `scripts` change and any change to a Makefile or
  justfile the run read. That is stricter than the issue's "the target it runs". It never lets a wrong claim pass, but
  it can leave a claim INCONCLUSIVE that should be counted. Only `checkSource`, which has no production caller,
  compares the target's body.
- "Can send it back" is read as: an own check whose runs fail makes the claim FAIL, with a send-back naming it.

## Not proven

- The hub's own glue: the line in `GateRunner.verdictOf` that turns a non-empty `ownChanged` into `source: 'own'`, and
  `changesOf`'s reading of the diff, aren't exercised. A twin there would pass these tests. A hub-flow test would need
  the supervisor's recorded reads from a real sandboxed run, which this job couldn't run.
- The `c.host` path, where a run on an extension host records no read files and every changed own-named file counts.
- Test runner configs and files a config names (`loadedByTool`). The issue doesn't name them.
- Type-check: `node_modules` is missing in this worktree, so `tsc --noEmit -p tests/acceptance/29-ids-own/tsconfig.json`
  wasn't run. No test was run here, by the brief's machine rules.
