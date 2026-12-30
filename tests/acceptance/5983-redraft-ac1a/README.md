# Acceptance test for #5983's first criterion: what a side interface's `self` may name

**Criterion `#5983.e2fb74e3`.** "A side interface whose `self` names an f64 array, or an i32 array of count 2, fails
every check that reads it with `play.missing` before any run, naming the name; one whose `self` is the number 1 plays
the jumper's fixture course with the same tracks as at the merge base. A planted gate that takes any number array and
reads its first element lets the runs start and fails, naming the name."

- **Surface.** The playtest extension's check kinds run through the hub (`runCheck`), their plays in `deep-drive`
  replicas, on a side interface (`game.play@1`) whose `side.units.self` is an array path or a number.
- **Expected value.** For each of the two arrays, in each check: a failure that starts `play.missing` and names
  `units.self`, `testsRun` 0, and no replica call that played a step. For the number 1: 20 of 20 runs of the jumper on
  #1069's gap course pass, and each run's seed, track hash and entries equal those of the merge base's `deep-drive`.
- **Wrong program.** `DEEP_DRIVE_PLANT=side-self-takes-any-number`: the side form's gate takes any number array for
  `units.self` and reads its first element. Its runs start on both arrays, and the first test's judge fails it, naming
  `units.self`.

Nothing is BLOCKED. Written blind from issue #5983, the design sections it links and the base `ee0281f002`, by a job
that read no implementation, other draft, branch or pull request. One exposure: the job's starting context listed the
subject lines of five commits on the implementing branch, one of which names `controls.agree`; that check is here
because `agree.ts` at the base reads `units.self`. The implementing agent doesn't edit these files
(AGENTS.md, Proof). The job ran nothing: no test, build, type check or lint.

## What was read at the base

`tests/acceptance/1069`, `939`, `6001`, `940`, `556`, `184`, `190` and `416/interfaces` for helpers and conventions;
`packages/checks/playtest` (`iface.ts`, `run.ts`, `feel.ts`, `agree.ts`, `edges.ts`, `judge.ts`, `bots.ts`, `index.ts`);
`crates/deep-logic/src` (`grid_bot.rs`, `jumper.rs`, `play.rs`) and `crates/deep-replica/src/drive/plant.rs`.

## The files

- `course.ts`: #1069's course program (`courseProgram`) under other arrays, the interface with a given `self`, and the
  specs of the checks.
- `ac1-self.test.ts`: the two tests. Replicas, hubs and the merge base's `deep-drive` come from #6001's `stage.ts`.

## Choices the issue leaves open

- **"Every check that reads it"** is taken as the kinds that accept a side interface and read its units: `playtest`,
  `side.feel`, `controls.agree` and `logic.edges`.
- **"Naming the name"** is taken as `units.self`, the label form the base gives a side unit's name (`units.pos` in
  #939's test).
- **The number 1** needs a second unit, which #1069's piece lacks. The piece here publishes two rows in each unit array and
  writes the course's runner to the second; the first stays all zeros and never moves. A program that took unit 0
  would write no entries.
- The playtest has no `stuck` rule, since the criterion names none.

## Names

| Name | Whose |
|---|---|
| `side-self-takes-any-number` | given to this job with the task |
| `hero.self`, the array the interface names (all zeros: it names unit 0) | *mine* |
| `REQ-5983-PLAYTEST`, the requirement the three other checks' specs name | *mine* |

## Run it

On Linux or a Mac, with the packages built:

```sh
NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  npx vitest run --root tests/acceptance/5983-redraft-ac1a --testTimeout=600000 --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/5983-redraft-ac1a/tsconfig.json
```

## Expected at the base

- Test 1: the number-1 half holds, then the `playtest` of the f64 array fails the judge: the base reads a `self` that
  is no number as unit 0, so 2 runs are counted and no `play.missing` is given.
- Test 2: fails on the replica refusing the plant: `no planted replica side-self-takes-any-number`.
