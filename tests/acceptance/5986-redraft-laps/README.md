# Acceptance tests for #5986, the driver's laps as criterion 5 now reads

The owner amended criterion 5 on December 25, 2026: the driver looks 12 m ahead, and the lean is read against the curve
the bike rides. These three files replace the files of the same names in `tests/acceptance/5986/laps/`, which ride the
laps as the criterion read before. `ac6-unchanged.test.ts` there holds the rest of criterion 6 and stays.

Written first, blind, that day, from the issue as amended, the design sections it links and base commit `d1986341d0` with
`tests/acceptance/5986/laps/` on it (commit `9a85f5d6be`), by a job that saw no implementation and no other worktree,
branch or pull request. The implementer doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft.

## Files

| Criterion | File | Test | What fails it |
|---|---|---|---|
| AC5 `#5986.9682f8d1` | `ac5-laps` | laps | the playtest not passing its one run; the eight gates not passed in order three times in 120 s; a bend's lean off by more than 1°; a step whose lean passes 45°, or at which neither wheel touches; the replica, the bake, the `lean` output and the logic read `track.kart.lean` disagreeing |
| | | twin: a bike whose `locks` hold its roll | no failure naming a bend and a lean of 0° |
| AC6 `#5986.0e4d4f58`, the parts that start from the laps | `ac6-seeks` | seeks | a restore from a checkpoint whose step hash or vehicle state differs from the straight run's, naming the first step and the fields; the state holding no `lean` or no `roll_rate` |
| | | golden | not recorded on macOS; the linux/amd64 replay not PASS, `machines: different`, step for step equal |
| | | twin `checkpoint_drops_balance` | no failure naming a step and `lean` or `roll_rate` |
| AC7 `#5986.d182e3ea` | `ac7-taste` | taste | a recording's bake without what it is for; a frame not drawn, or with the bike on under 1% of it; no call on these recordings (INCONCLUSIVE); `looks_wrong` |

The IDs are `scripts/proof-change.mjs`'s, taken from the issue's text; only criterion 5's changed.

## Names

No new name. As in the earlier suite, whose README marks them as its own inventions: the plant
`deep-physics --planted checkpoint_drops_balance`, the state names `lean` and `roll_rate` in the bike's entry of
`vehicles`, and the variables `DEEPBUILD_EVIDENCE_DIR` and `DEEPBUILD_TASTE_5986`.

Criterion 5 names no planted program. Its twin is a wrong world the base can already make: the same bike with no
`balance`, its roll and pitch held by `locks`, which the issue says takes the lean away.

## What is kept from `tests/acceptance/5986/laps/`

Imported, because the amendment doesn't touch it:

- `bike.ts`: the fixture bike, its `balance` and the upright bike's `locks`.
- `scenes.ts`: the three scenes, their cameras, the wheelie's ramp and the fall.
- `helpers.ts`: the oval's world (`ovalWorld`, a checkpoint every 300 steps); the bake of the driver's inputs
  (`replayed`); the judges of the three laps, of the bake matching the replica and the `lean` readings, of `lean_max` and
  the contacts, and of the seeks.

Written here, in `laps.ts`, because it no longer holds or isn't exported there:

- `driverLaps`: the ride, with `look_ahead: 12` in the driver and no other parameter but its line. The program's forces are
  #923's scaled by the bike's mass, 400 N of drive and 800 N of brake, since #923's 2,000 N would lift the bike's wheel.
- `bendFailures`: the lean in the bends, against the curve ridden.

`ac7-taste.test.ts` is the earlier file on the new laps: a test file exports nothing to import.

## Readings where the issue leaves a choice

- **The middle third of a bend** is the line's: 60° to 120° of arc about the bend's centre, #923's `bendThird`. Three laps
  hold six of them, and all six are judged.
- **The curve it rides there** is one curve a middle third, since the issue gives R as a length ÷ an angle over it. The
  path is the body's position at each step, seen from above. Its length is the sum of the steps between the first and the
  last; the angle is between the path's directions at those two steps, each taken from the step before to the step after.
- **The body's position is its centre of mass**, 0.9 m above the wheels' line, so in a lean its curve is about 0.55 m
  tighter than its wheels'. Speed and radius are both the centre's: that is the v² ÷ R that gravity balances. The wheels'
  curve would ask for about 0.75° more.
- **Its speed there** is that length ÷ the time it took.
- **"Its lean reads … within 1°"**: the mean of the lean over the middle third, against the one angle its speed and radius
  give. A reading at every step would fail a correct bike: the driver's stick has whole steps of 30° ÷ 64, and this bend
  asks for about 8.5 of them, so the stick moves between 8 and 9, whose leans are about 3° apart. A failure prints the least and
  the greatest lean too.
- **The sign.** Lean is positive to the bike's left, and the oval turns right, so both the lean and the angle it is held to
  are negative there. A bike that leans out of the bend fails.
- **"Both wheels' contacts end"**: a step from step 1 on at which neither wheel is `touching`.
- **"A seek from each checkpoint"**: every checkpoint the laps' bake keeps before its end.
- **The golden** is recorded in the test, on macOS, and replayed in the lane's linux/amd64 image; none is stored.

## The taste call

`bends.apng` is the driver's first 20 s on the new laps; `wheelie.apng` and `fall-at-rest.apng` are the earlier suite's
scenes. The test prints each file and its SHA-256 and keeps them in `DEEPBUILD_EVIDENCE_DIR`, or in
`<tmp>/deep-5986-taste`. `DEEPBUILD_TASTE_5986` names the record, in the form `tests/acceptance/5986/laps/README.md` gives
under "The taste call", with `"criterion": "#5986.d182e3ea"`. No record, or one made on other recordings, reads
`INCONCLUSIVE` and fails the test; `looks_wrong` fails it.

## Run them

```sh
npm ci && npm run build --workspaces        # once, under scripts/lease
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/5986-redraft-laps \
  --testTimeout=3600000 --hookTimeout=5400000 --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/5986-redraft-laps/tsconfig.json
```

The laps and the drawing need macOS on Apple silicon with a Metal device; the golden's second leg needs docker.

## At the base

`balance` is an unknown field there, so every bike world with one is refused. No test here was run, at the base or
elsewhere. The folder type-checks.

A script outside the repository ran `laps.ts`'s bend judge on made-up poses. Circles of 17, 18.5 and 23 m, to either side,
read back as their own radius and speed. A toy bike driven by a copy of the driver's rule at 12 m was tried at six rates of
answering its lean, 4 to 12 rad/s. At 5, 6 and 7 the judge finds nothing wrong; at 6, the means are within 0.3° and single
steps up to 2.3° off. At 4 and 8 the toy weaves, its lean swinging by 13° or more inside a middle third, and the judge fails
it by 1.3° to 2.5° in the mean; at 12 it falls. So a bike that still weaves in mid-bend can fail criterion 5. At a look-ahead
of 6 m the toy falls at every rate. The judge also fails the ride at 6 leaned the other way, leaned 1.5° too far, or cut
short in the first bend, and it fails a toy bike held upright in all six middle thirds at 0.00°.
