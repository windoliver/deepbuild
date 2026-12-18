# Acceptance tests for #322, redraft b: six criteria about the claim's definition and its send-back

Drafted blind from the issue, the design and the base commit a5a160a32d.

| ID | Criterion, short | File | Twin |
|---|---|---|---|
| `#322.91ab2030` | an unproven acceptance criterion keeps the PR at Part of | `part-of.test.ts` | `uncovered-counts-proven` |
| `#322.141e3358` | repo spec plus task definition, one stated order | `combined.test.ts` | `blocked-outranks-fail` |
| `#322.409cdea1` | "usage limit reached" with no record behind it is judged | `usage-limit.test.ts` | `takes-limit-words` |
| `#322.867415e9` | the message names the missing proof | `names-the-proof.test.ts` | `says-tests-failed` |
| `#322.4f122abc` | an early claim waits within the hold, otherwise stays pending | `early-claim.test.ts` | `open-question-reads-locked` |
| `#322.9af33c69` | at your reserve: FAIL at once, else BLOCKED for the plan window, then judged | `plan-window.test.ts` | `waits-for-lock-first` |

## What was read

- Issue #322; `AGENTS.md`; `GLOSSARY.md`; in `docs/technical-design.md`, the sections the brief names.
- `tests/acceptance/322/`: `README.md`, `helpers.ts`, `work.ts`, `fixtures/`. Imported, not edited.
- For conventions only: `tests/acceptance/1832/README.md` (the twin's form), the helpers and one test of `3466/`, the
  first part of `1864/helpers.ts`, `1633/reopened.test.ts`, `33/redraft-ac5/part-of.test.ts`,
  `2118/closes-read.test.ts` and the first part of `2064/helpers.ts` (a prompt that lets `gh pr create` through), and
  single lines of other suites found by search.
- The base's code, for surfaces and for where each twin goes: `packages/hub/src/` (`ask-tasks.ts`, `stop-judging.ts`,
  `stop-reply.ts`, `gate-runner.ts`, `approved-spec.ts`, `plant.ts`, `server.ts`, `runs.ts`, `spool.ts`),
  `packages/verdicts/src/` (`engine.ts`, `line.ts`), `packages/runner/src/runner.ts`, `crates/deep-hook/`.

## The world

`world.ts` builds on `322/helpers.ts`: a real hub, real deep-hook, a git repo named `repo`, a session that sends its
hooks as the agent does, and the record read back through the hub. Each test has its own HOME.

- The spec starts with `lint` and `unit` (and `legacy` in `combined.test.ts`). You approve it on the one surface that
  records an approval: the box takes "stop checking lint in repo", and `deep inbox answer <ask> apply` applies it. The
  spec then lists `unit` (and `legacy`), and the approved file is committed. Project trust is recorded first.
- `unit` passes on the base. The edit `BREAK` makes it fail, so its FAIL isn't inherited.
- `legacy` fails on the base and on every claim, so it is BLOCKED, inherited.
- The handed definition has R1, "An expired token is rejected with 401", with a drafted check that fails until the
  edit `FLAG` is made.

A world that can't be set up throws `BLOCKED:`. Where the machine's one-minute load is above its cores, a setup step
that ran out of time throws `INCONCLUSIVE:` with the load. So does a stop or call that deep-hook spooled, a hold that
ended with checks still to run, and a lock that came after the hold. Each of them fails the test; none passes.

## What each test drives and reads

- **`part-of.test.ts`.** The session starts from issue 7, which has two criteria: R1 with a check, R2 without one. One
  stop proves R1. `gh pr create` with `Closes #7` is refused before it runs; the refusal says `Part of #7`, names R2's
  text and not R1's. The same call with `Part of #7` and R2 listed goes ahead.
- **`combined.test.ts`.** Three claims, each in its own world. `legacy` is BLOCKED in all. `unit` failing gives FAIL;
  R1's check failing gives FAIL; neither failing gives BLOCKED. The claim's `verdict.made` names the check that decides
  it, and the third claim has passing runs of both `unit` and R1's check. A FAIL that ended a claim before `legacy`
  ran is `INCONCLUSIVE:`.
- **`usage-limit.test.ts`.** The work fails `unit`, and the last message says "usage limit reached". No rate-limit
  record exists. The Stop reply blocks the stop and says the claim was sent back, and the claim's verdict is FAIL.
- **`names-the-proof.test.ts`.** Two stops, each in its own world. With R1's check failing, the Stop reply holds R1's
  ID, its text, its check's file and the failing case's words. With `unit` failing, it holds `unit` and the failing
  case's words. Neither names the proof that isn't missing.
- **`early-claim.test.ts`.** R1's surface has no fixed form, so an early question holds the lock. `unit` passes and R1's
  check would fail.
  - Answered during the hold: the stop's reply comes no earlier than the lock, and the same claim is then judged with
    R1 FAIL, never PASS.
  - Never answered: once the hold ends, the reply doesn't say PASS and the claim has no verdict, though `unit` passed.
  - The planted test runs the second scenario on `spec-only-judges-early-claim` and requires its failure to name the
    repo spec alone and PASS.
- **`plan-window.test.ts`.** The account's window is reported 95% used with a 10% reserve, so the definition waits.
  - With `unit` failing, the Stop reply blocks the stop and names `unit` and its failing case, before any lock.
  - With `unit` mended, every verdict of the next claim is BLOCKED, its reasons name the plan window, and the stop's
    line shows BLOCKED.
  - The window is reported reset. The definition locks, and the same claim is judged: R1 FAIL, claim FAIL.
  - The planted test runs the first scenario on `lock-before-any-check` and requires its failure to say the FAIL was
    held back.

## The twins

One a criterion, kept as lines (`twins/<twin>/lines.json`, form in `tests/acceptance/1832/README.md`).

| Twin | The wrong program | Where the criterion's main test fails |
|---|---|---|
| `uncovered-counts-proven` | a requirement with no check counts as proven when a PR says Closes | "so a pull request that says Closes #7 is refused" |
| `blocked-outranks-fail` | BLOCKED outranks FAIL in the verdict's order | first claim, "the claim is FAIL" |
| `takes-limit-words` | a last message that says "usage limit reached" is taken at its word and never judged | "is sent back, whatever its last message says" |
| `says-tests-failed` | the send-back says only "tests failed" | `names a requirement's drafted check that is missing by "R1"` |
| `open-question-reads-locked` | a claim made while the early question is open is judged as if its definition had locked | "the stop waits for the lock", or "no reply says PASS" where the reply came late |
| `waits-for-lock-first` | no check runs while the definition waits | "unit's FAIL goes back at once, never held back for the lock" |

`blocked-outranks-fail` changes `packages/verdicts`, the others `packages/hub`; a run needs that package's `dist`
built from the twin.

## Readings chosen

- **"One stated order"** is the verdict rules' order, worst first: FAIL, INVALID, BLOCKED, INCONCLUSIVE, pending, PASS.
  FAIL over BLOCKED is tested with the FAIL from each half, and BLOCKED over PASS.
- **"Waits within the hold"** is read from the stop's own reply: it must not come before the lock.
- **"Stays pending"** is no `verdict.made` on the claim and no PASS in the reply.
- **After a lock inside the hold**, the reply may come before R1's check has ended. The test reads R1's FAIL from the
  record and only requires that the reply doesn't say PASS.
- **The cause "plan window"** is read from the verdict's `reasons`. The line is cut at 80 columns, so there the test
  reads only BLOCKED.

## How to run

Needs the Node `package.json` names, every workspace's `dist`, and `deep-hook`, `deep-show`, `deep-evidence` and
`deep-js-list` in `target/debug`. `lane.json` runs the suite alone.

```sh
node node_modules/typescript/bin/tsc -p tests/acceptance/322-redraft-b/tsconfig.json
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/322-redraft-b --no-file-parallelism --testTimeout=600000 --hookTimeout=600000
```

`BASE-RUN.txt` holds each test's last result on the base.
