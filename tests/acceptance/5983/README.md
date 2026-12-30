# Acceptance tests for #5983: a party the player switches between

Written first, blind, from issue #5983, the design text it links and the base commit
`ee0281f002733cc95fc21c7aed7fec060b087d56`, by a job that never saw an implementation. The implementing agent doesn't
edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft (design: Dogfooding). Nothing here has been run:
the job was allowed to read and write files only, so the suite has not been type-checked, and the failures at the base
below are read from the source, not observed.

At the base, for call shapes and conventions only: `tests/acceptance/` 183, 184, 190, 271, 273, 416, 556, 939, 1069,
4277 and 6001, `packages/checks/playtest`, and `crates/deep-logic/src` (`grid_bot.rs`, `jumper.rs`, `walker.rs`, `play.rs`).

## Each criterion: surface, expected value, wrong program

| Tag | Surface | Expected | Wrong program |
|---|---|---|---|
| `#5983.e2fb74e3` | the `playtest` and `side.feel` checks on a side interface, and the replica's play reply | `self: hero.lean` (f64) and `self: hero.pair` (i32, count 2): `play.missing` naming that name, 0 runs, no step played. `self: 1` on #1069's gap course: 20 runs whose track hashes and entries equal the merge base's | `side-self-takes-any-number` in the replica: the runs start, and the gate's judge fails it, naming the name |
| `#5983.910adbcf` | the playtest result's `runs[i].goals.home.step` | the first step at which red lies in `red_exit` and blue in `blue_exit`, as this suite reads them from its own play of the run's track; later than red's arrival, when blue still stands at x = 20 | a judge in `judges.ts` that reads only the controlled unit: it reports red's arrival step, and `goalFaults` fails it, naming `home` and blue |
| `#5983.07e50fb1` | the playtest result and the entries in the run's play reply | `home` reached in 20 of 20 runs; exactly one switch entry each, stamped at red's arrival step + 1 | `jumper-plans-unit-0` in the replica: blue's x stays 20, and `playtest.goal_missed` names `blue_exit` |
| `#5983.88e11306` | the same, on three units | two switch entries, which leave `self` at 1 and then 2; the goal is reached | a planted piece whose switch changes nothing: three switch entries, then `playtest.stuck` naming the step and `self` |
| `#5983.eec26220` | the playtest result on a space interface | `home` reached in 20 of 20 walker runs | `walker-plans-unit-0` in the replica: `playtest.goal_missed` names `blue_spot` |
| `#5983.3d5b2a27` | the checkpoints and final hash of each run's play reply and of its replay's | equal at every checkpoint, for the 20 jumper and 20 walker runs | `jumper-writes-self` in the replica: `playtest.replay` names the run and the first step that differs |
| `#5983.4d58ccb3` | the playtest result's failures | `play.self` on the run, naming step 60 and 2; with `self` at a unit whose `alive` is 0, step 60 and that unit's number, 1 | a judge in `judges.ts` that clamps the value into the unit range: it finds nothing, and `selfFaults` fails it, naming step 60 |

The judges for criteria 2 and 7 are planted in the suite, as #4277's are, so `twins.json` names only the four plants the
replica takes in `DEEP_DRIVE_PLANT`.

## The levels

- Two units, 40 m wide, 60 Hz, run 6 m/s, jump 2.5 m. The floor is a hazard. A platform at y = 3 runs from x = 0 to 26
  and another from 33 to 40, a 7.0 m gap. Red starts at x = 2 and its exit is centred on x = 36. Blue starts at x = 20;
  a ladder at x = 24 climbs 4 m, from y = 3 to 7, to the ledge that holds its exit.
- Three units: the same level, with green at x = 10 and blue as unit 2. The goal lists red, then blue.
- Two rooms, 12 m by 6 m, parted at x = 6 by a wall with a 2 m doorway. Both units start in the west room, and each has a
  region in the east room.

The pieces keep `self` in the published `hero.me` itself, so a write to it from outside the logic changes what is played.
A switch press selects the next unit, cyclically. A unit that isn't controlled gets no stick and no jump.

## Names that are *mine*

Neither the issue nor the design gives these. The implementer builds exactly the four plants; the rest are this suite's own.

| Name | What it is |
|---|---|
| `side-self-takes-any-number` | `DEEP_DRIVE_PLANT`: the side form's gate takes any number array for `units.self` and reads its first element |
| `jumper-plans-unit-0` | `DEEP_DRIVE_PLANT`: the jumper plans for unit 0 alone and never presses the switch |
| `walker-plans-unit-0` | `DEEP_DRIVE_PLANT`: the walker does the same |
| `jumper-writes-self` | `DEEP_DRIVE_PLANT`: in place of a switch press, the jumper writes the next unit into the array `self` names, and its track holds no entry for it |
| `home`, `red_exit`, `blue_exit`, `red_spot`, `blue_spot` | the goal and the regions |
| `hero.me`, `hero.pair`, `hero.lean` | the pieces' i32 of count 1, i32 of count 2 and f64 |
| pad action `switch` (KeyQ, north) | the control the interface's `switch` action names |

## Readings the issue leaves open

- **`to`.** The issue doesn't say how a bot's `to` and an `every` goal go together. The bots are given `to` as today, a
  list of region names in the goal's listed order; the units come from the goal.
- **The step of `play.self`.** A run's record holds at step k the values as step k left them, and the playtest's other
  failures number steps that way. The piece writes `self` during step 60, so the failure names step 60.
- **The step of `playtest.stuck`** on a dead switch. The issue says "the step". The test takes the step the unit last
  moved, the step it was found stuck, the third press's step or the one after.
- **`self` in that message** is the word `self`, alone or in `units.self`.
- **Stuck rules.** Only criterion 4 names one, so only its runs have one.
- **Green** is no part of the three-unit goal: the criterion speaks of presses to reach blue.

The scope's "a stuck rule's measure reads the controlled unit's position" and the `switches` param have no criterion of
their own; beyond the default of three presses, nothing here tests them.

## Expected at the base

| Test | Fails because |
|---|---|
| gate, both names | the base reads a `self` that is no number as 0, so the runs start and nothing says `play.missing` |
| gate, `self: 1` | nothing: this half guards what the base already does. It sits in the gate's test, which fails before it |
| the four planted replicas | the replica refuses the unknown plant name |
| criteria 2 to 6, the clean runs, and the dead switch | an `every` goal is refused before any run, so 0 runs are played |
| `play.self`, both tests | the same refusal, so there is no `play.self` failure |

## Run them

On the Spark or a Mac; no test calls a macOS-only gate.

```sh
npm ci && npm run build --workspaces
NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  npx vitest run --root tests/acceptance/5983 --testTimeout=600000 --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/5983/tsconfig.json
```
