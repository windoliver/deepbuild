# Blind redraft b of #5979's criterion 1: a character body boards a parked car and rides in its seat

One criterion, `#5979.75d0f64c`, written blind from issue #5979 (its body only), the design sections it links and the
base commit `688ae8c4f2` (main), by a job that never saw an implementation, another draft, a comment, a pull request or
another branch. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to another blind
redraft.

## What was read

- The issue: `gh issue view 5979 --repo windoliver/deepbuild --json body --jq .body`.
- `node scripts/design-section.mjs --issue 5979 --all`: Body `body@1`: character; Body `body@1`: vehicle; Input track
  entries; Play interface `game.play@1`; the two playtest sections. AGENTS.md.
- At the base, for call shapes only: the suites `251` (README's car, helpers, ac2, ac4), `182` (helpers, ac6, ac12),
  `924` (its structure), and the helpers those import (`522`, `1918`, `2009`); `crates/deep-physics-rapier/src`
  (`character.rs`, `vehicle.rs`, `lib.rs`, `occurrences.rs`, `runner.rs`, `runner/walk.rs`) and
  `crates/deep-canvas-physics/src` (`doc.rs`, `doc/character.rs`, `doc/inputs.rs`, `track.rs`, `occurrence.rs`).

## Run it

```sh
scripts/lease npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 RUSTC_WRAPPER= \
  node scripts/throttle.mjs test --wait 30 -- npx vitest run --root tests/acceptance/5979-redraft-b \
  --testTimeout=600000 --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/5979-redraft-b/tsconfig.json
```

The file builds `deep-physics` once through #251's helpers (#2009's build) and copies it out of `target/`, so
`lane.json` sets the folder alone. Nothing leaves the machine and no model is called.

## The surface

`deep-physics` on stdin, one `bake` a test, no mocks. These names were given to this job, fixed for the suite:

- A vehicle body takes `anchors: {seat, exit_left, exit_right}`, points in its own frame.
- A character body takes `character.board: {seat, exits, reach, leave_below}`.
- An input of kind `board` targets the characters; its entry is `{step, kind: "board", target: <character>, data:
  {body: <vehicle>}}`.
- Each state of a character, `bodies.<id>[k].character`, gains `seated`: the boarded body's ID, or `null`.
- A taken board writes a row of kind `board` naming both bodies. A refused one writes `board_refused` naming both, in
  either order, with `why`: `far` or `taken`.
- `deep-physics --planted board_keeps_capsule`: a board that seats the body and leaves its capsule in the world.

## The fixture

#251's car (1,000 kg, a chassis 1.6 × 0.3 × 3 m on four wheels, heading +Z) parked at its settled height, sleep off,
with its seat at (0.3, 0.6, −0.2) and its exits 1.4 m to each side at a standing capsule's centre height. #182's capsule
(radius 0.3 m, half height 0.6 m) stands three times: `hero` 1.0 m beyond `exit_left`, `rival` 1.0 m beyond
`exit_right`, `distant` 3.0 m beyond `exit_left`. None is within 1.5 m of the seat itself, so a board is taken by an
exit. The seat is off the car's centre, so its world position needs the car's rotation, and the seated capsule reaches
into the chassis, so one left in the world overlaps it.

`distant` boards at step 12, while the seat is free; `rival` and `hero` board at step 24, written in that order. From
step 48 the car takes 4,000 N for 3 s, to about 12 m/s, then rolls; from step 288 it steers 5°, so it turns by more
than a right angle on its way. A static sensor stands across the first metres of road, above the wheels' rays and at the
height of both the chassis and the seated capsule.

## How each part is judged

| Part of the criterion | Judge | Tolerance |
|---|---|---|
| 1.0 m from a parked car's `exit_left` | read from the states at the board's step | 5 mm; speed under 0.01 m/s |
| boards it | `seated` is `null` up to state 24 and the car's ID in every state after | none |
| its pose equals the seat anchor's world position at every step | state k of the body against the anchor carried by state k of the car, for every k after the board | 1 mm, the issue's |
| with the boarded body's rotation (Scope) | each of its axes against the car's | 0.001 on unit axes |
| while the car drives 100 m | the length of the car's path from step 48 | at least 100 m |
| no contact or sensor row names its capsule | no `contact_begin`, `contact_end`, `hit`, `force`, `sensor_enter` or `sensor_exit` row names it | none |
| a board from 3.0 m is refused `far` | the list of `board_refused` rows, with their bodies and `why`; `distant` sits at no step's end | none |
| a second body on the same step is refused `taken` | the same list; one `board` row, `hero`'s; `rival` doesn't sit | none |
| the planted board fails, naming the step | the ride's own row judge names the first step whose row holds the body and the car, with the capsule's distance to the chassis at that state under its radius | none |

## Readings where the issue leaves a choice

- An entry stamped k applies in the step from state k to state k + 1, as #251 and #522 read it, so the body sits from
  state 25.
- Leaving the floor may write the body's last `contact_end` as it boards. That row is allowed until the car drives; a
  row that begins a contact or a sensing is not, from the board on.
- "Canonical (priority, ID) order": every priority here is 0, so `hero` sits before `rival` by its ID.
- "From 3.0 m" is measured to `exit_left`, the nearest of the car's anchors.
- The rows' own step isn't asserted: neither the issue nor the design writes it.

## Gates

The suite has not been run or typechecked: no grant came in the wait. `BASE-RUN.txt` says what was tried, what is open
and what the base code should answer. The car's speeds and turn above are worked out from its forces, so the first run
also checks the fixture. `twins.json` names the planted program.
