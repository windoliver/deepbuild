# Blind redraft for #5983, criterion 1: what `units.self` may name on the side form

Criterion `#5983.e2fb74e3`, "A side interface whose `self` names an f64 array ...".

- **Surface:** the play interface's side form as the checks that read `units.self` take it: `playtest`, `side.feel` and
  `controls.agree`, run through the extension host's `runCheck` over `deep-drive`, and the jumper's recorded tracks.
- **Expected value:** with `self` naming an f64 array, or an i32 array of count 2, each of the three checks fails with
  `play.missing`, naming the name, counts 0 runs, and no replica play runs a step. With `self` the number 1, 20 of 20
  jumper runs on #1069's gap course pass, and each run's track hash and entries equal the merge base's.
- **Wrong program:** `side-self-takes-any-number` (`DEEP_DRIVE_PLANT`, the env-plants build): the side form's gate takes
  any number array for `units.self` and reads its first element. The runs start, and this suite's judge fails it, naming
  `units.self`.

Written from the issue, the design sections it links and the base commit `ee0281f002`, by a job that saw no
implementation and no other draft. The implementing agent doesn't edit these files (AGENTS.md, Proof).

## What was read

The issue and its four design sections; AGENTS.md; `docs/parallel-proof.md` on twins and lane files. At the base, for call
shapes and to see what it does today: `tests/acceptance/1069`, `939`, `6001`, `940`, `556`, `190`, `184` and
`416/interfaces`; `packages/checks/playtest`; `crates/deep-logic/src/grid_bot.rs` and `jumper.rs`;
`crates/deep-replica/src/drive/play.rs`; `scripts/proof-runs.mjs` and `twins-lint.mjs`.

## Tests

| Test (`gate.test.ts`) | Fails on |
|---|---|
| both wrong arrays are refused by the three checks before any run, and `self: 1` plays the merge base's tracks | the base; a gate in only some of the checks; a refusal after a run; a number read as another unit |
| planted `side-self-takes-any-number` lets the runs start and is failed, naming the name | a replica without the plant; a plant that still refuses |

The two halves of the criterion share the first test because the second half alone holds at the merge base, where no test
of it could fail.

## Fixtures

The course, its level, regions, form, jumper, seed 1069, 20 runs, 720 steps and logic program are #1069's
(`GAP_COURSE`, `courseProgram`), with #939's library.

- **One unit**, for the wrong arrays. The piece also publishes `hero.who` (f64, count 1) and `hero.pair` (i32, count 2).
  Nothing writes them, so their first element is 0, the course's one living unit, and a gate that lets them through has a
  playable run.
- **The second of two units**, for `self: 1`. The unit arrays have count 2 and the program's unit is written at row 1. Row
  0 stays at zero with `alive` 0, so a jumper that reads row 0 writes no entry and the run doesn't pass.

The merge base's `deep-drive` is built and started by #6001's `baseStage` (`git merge-base HEAD origin/main`). Both
replicas play under this checkout's playtest extension, so the comparison is of the replica's jumper.

## Readings

- **"Every check that reads it":** the side form's checks whose code reads `units.self` at the base: the three above.
- **"Naming the name":** a `play.missing` message that names `units.self` or the array's path; the issue doesn't say which.
- **"The jumper's fixture course":** #1069's gap course at jitter 0. No stuck rule is set, since this issue changes what a
  stuck rule's measure reads.
- **"Lets the runs start and fails, naming the name":** the failure is this suite's judge's, as #939's gate twin's is. The
  planted playtest's own outcome is not asserted.

## Names

`side-self-takes-any-number` was given to this job. *Mine*: the arrays `hero.who` and `hero.pair`, and the label
`REQ-5983-PLAYTEST`. An implementer builds none of them.

## Run

```sh
npm ci && npm run build --workspaces
NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  npx vitest run --root tests/acceptance/5983-redraft-ac1b --testTimeout=600000 --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/5983-redraft-ac1b/tsconfig.json
```

No test is limited to macOS.

## At the base

Not run by this job: neither the tests nor the type check. Expected from reading the base:

- The first test fails at its first check. The base reads a `self` that isn't a number as 0, so the playtest of
  `hero.who` starts its 20 runs and gives no `play.missing`.
- The second test fails as the replica starts: `no planted replica side-self-takes-any-number`.
