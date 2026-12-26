# Acceptance test for #5979's criterion 1: board, the seated drive and the refused boards (blind redraft a)

Written blind from issue #5979 (its opening paragraph, Scope, Fields, Design line and first acceptance criterion), the
design sections it links and the base commit `688ae8c4f2` (main, holding #182, #251, #924 and #2371), by a job that never
saw an implementation nor another draft of this suite. The implementing agent doesn't edit these files (AGENTS.md,
Proof); a dispute goes to another blind redraft (design: Dogfooding). It covers `#5979.75d0f64c` only; criteria 2 to 7
are not drafted here.

## What was read

- The issue's body, live, and `node scripts/design-section.mjs --issue 5979 --all`: Body `body@1`: character and
  vehicle; Input track entries; Play interface; the walker and the roamer; the driver and the vehicle form. AGENTS.md
  and GLOSSARY.md.
- At the base, for call shapes: the suites `182` (helpers, README), `251` (helpers, `ac4-contacts`), `924` (its
  structure), and the helpers `251` stands on (`2009`, `1918`, `522`); `crates/deep-physics-rapier/src`
  (`character.rs`, `occurrences.rs`, `lib.rs`'s step, `runner/walk.rs`) and `crates/deep-canvas-physics/src`
  (`doc.rs`'s body and anchors, `doc/character.rs`, `track.rs`).

## Run it

```sh
scripts/lease npm ci                                                   # once, in a fresh worktree
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 RUSTC_WRAPPER= \
  node scripts/throttle.mjs test --wait 30 -- \
  npx vitest run --root tests/acceptance/5979-redraft-a --testTimeout=600000 --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/5979-redraft-a/tsconfig.json
```

The file builds the shipped `deep-physics` once with cargo (#2009's helper, honoring `CARGO_TARGET_DIR`), runs it from a
copy out of `target/`, and deletes the copy. Each bake is one process, stopped by its own timeout. `lane.json` runs the
folder alone for that build; nothing in it is timed.

## The surface

`deep-physics`'s `bake` of a world document, as #182 and #251 drive it, and its reply's `bodies` and `occurrences`.
What this suite needs beyond the base:

| Where | Name |
|---|---|
| a vehicle body | `anchors: {seat, exit_left, exit_right}`, points in its own frame, as `doc.rs` reads them at the base |
| a character body | `character.board: {seat: "seat", exits: ["exit_left", "exit_right"], reach: 1.5, leave_below: 0.5}` |
| the world's `inputs` | a kind `board`, its `targets` the characters |
| a track entry | `{step, kind: "board", target: <character>, data: {body: <vehicle>}}` |
| each state of a character, `bodies.<id>[k].character` | `seated`: the boarded body's ID, or `null` |
| `occurrences` | `board_refused` naming the character and the vehicle as `a` and `b` in either order, with `why` |
| the planted twin | `deep-physics --planted board_keeps_capsule` |

**The car** is #251's: 1,000 kg on four wheels, chassis half extents 0.8 × 0.15 × 1.5 m, heading +Z, its left +X, starting
settled at the origin. Its `seat` is off its centre on every axis, (0.3, 0.45, −0.2), so a seat held at the body's origin
or without its rotation shows. Its exits lie 1.5 m to either side at a standing capsule's height.

**The person** `hero` is #182's capsule (radius 0.3 m, half height 0.6 m), standing 1.0 m from `exit_left` and 2.2 m from
the seat, so the exit is what lets it board. `rival` stands 1.0 m from `exit_left` too, clear of `hero`, and
`walker_far_off` 3.0 m from it.

**The drive** boards at step 30, drives at 1,000 N from step 60 and steers −3° from step 900, 1,920 steps in all. Across
the road lie a sensor, `gate`, that the chassis enters, and a static `beam` 1.5 m up: the car passes below it, and a
capsule left in the seat with its collisions wouldn't. Without them an empty road would hardly show a capsule left in the
world. The gate starts 0.65 m up, over the wheels' rays, since the base's rays don't leave out sensors.

## How the criterion is judged

| Part | Judge |
|---|---|
| boards from 1.0 m | `seated` first reads `kart` in state 31, the state the board's own step ends in, and at every state after |
| drives 100 m | the path the car's origin travels, summed state by state, is at least 100 m, and its heading ends over 45° from its start |
| pose equals the seat's within 1 mm at every step | for every state from 31 to 1,920, the capsule's centre, top and front each lie within 1 mm of where the seat anchor and the car's rotation in the same state put them |
| no contact or sensor row names its capsule | the sensor's `sensor_enter` names the car; no `contact_begin`, `contact_end`, `hit`, `force`, `sensor_enter` or `sensor_exit` row after step 30 names `hero`, but for the `contact_end` with the ground it stood on |
| 3.0 m is refused `far` | a board at step 20, the seat still free, writes the one `board_refused` of `walker_far_off` and `kart`, `why` `far`, and its `seated` stays `null` |
| the second is refused `taken` | `rival`'s entry is written before `hero`'s on step 30; `hero` sits, `rival` gets the one `board_refused`, `why` `taken`, and its `seated` stays `null` |
| the planted board | under `board_keeps_capsule` the same row judge fails, naming the step a row names `hero` and `kart` and how far the capsule lies inside the chassis at that step's end |

## Readings where the issue leaves a choice

- **Steps** are #522's: an entry stamped k applies in the step from state k to state k + 1, and a row's `step` is the
  state its step ends in.
- **"Its pose equals the seat anchor's world position"** takes in the Scope's "with the boarded body's rotation": the
  top and the front of the capsule are held to the same 1 mm as its centre, and no tolerance in degrees is invented.
- **"3.0 m"** is measured from `exit_left`, as the criterion's 1.0 m is; the seat and `exit_right` are farther.
- **Distances** are between points in space; the capsule's centre and the exit are at one height, so a distance along
  the ground reads the same.
- **The order of the two boards.** Both bodies have priority 0, so (priority, ID) order puts `hero` before `rival`.
- **The ground's `contact_end`.** A body that stands on the ground and then sits stops touching it, which the design
  writes as `contact_end`. It belongs to the walk, not the drive, so one before the drive starts (step 60) isn't counted.
- **"Overlapping the chassis"** is the capsule's depth in the chassis box, worked out from both poses at that step's
  end. A correct seat lies in the same place, so depth alone proves nothing: the failure needs a row that names the
  capsule, which only a capsule still in the world gets.

## Not covered here

The `board` occurrence row (Scope only), `no_seat` (criterion 6), `leave` and its refusals (criterion 2), move and jump
while seated (criterion 3), checkpoints and seeks (criterion 4), and boarding a dynamic or a kinematic body (Scope only).

## At the base (`BASE-RUN.txt`)

Not run: the install got no build grant in its 30 minutes. The file says what is owed before this suite is relied on, the
type check included, and what was checked without the program.
