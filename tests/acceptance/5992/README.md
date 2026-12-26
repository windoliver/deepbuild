# Acceptance tests for #5992: the craft form of game.play@1, the pilot bot, 3D gates in order and lap bands

Written first, blind, from issue #5992 (its body only: opening paragraph, Scope, seven acceptance criteria and Proof),
the design sections it links and the base commit `a98f272d5d` (main), by a job that never saw an implementation; no
comment, linked pull request, branch, worktree or other session was read. The issue names no Oracle page. The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design:
Dogfooding). Lean: one file per criterion, two tests each but criterion 4's five. Every criterion is held to this
suite's fixtures, its piece and the planted programs below.

## What was read

- The issue body. `node scripts/design-section.mjs --issue 5992 --all`. AGENTS.md (Proof), GLOSSARY.md.
- At the base, for call shapes only: `tests/acceptance/923` (all, the model for this folder), `923-redraft`,
  `known-failures/acceptance-923.json`, `273`, `556`, `190`, `251` (the kart world), `184` (helpers), `939/wat.ts`;
  `packages/checks/playtest/{bots,iface,params,run,index}.ts`; `crates/deep-logic/src/{play,driver,walker,grid_bot,piece}.rs`;
  `crates/deep-replica/src/drive/{play,plant,vehicle}.rs`; `crates/deep-canvas-scene3d/src/curve.rs`.

What the base does, which these tests don't credit: game.play@1 knows no `craft` form, the playtest and the replica know
no `pilot` bot, nothing refuses a craft form beside another form or a pilot on another form, and the replica takes none of
this suite's plant names. What the tests rely on from the base: the replica's play of a document's logic items from a
bot or a track, its `entries`, `values`, `checkpoints`, `final` and replay; the vehicle form, the driver and its
refusals (#923); gate goals `{gates, laps}` with `each`, lap bands, `playtest.goal_missed`, `playtest.band`,
`playtest.replay`, `play.missing`; the host's `runCheck`, the extension's `lockPlay`; the `drops-first-bot-entry` plant;
a logic item's `quat` write type; `curve@1` with `mode: "linear"`.

## Run them

```sh
npm ci && npm run build --workspaces                                   # once, in a fresh worktree, under scripts/lease
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR=target \
  node scripts/throttle.mjs test --wait 60 -- \
  npx vitest run --root tests/acceptance/5992 --testTimeout=600000 --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/5992/tsconfig.json
```

The builds, each once a file and honoring `CARGO_TARGET_DIR`: `deep-logic` (#190's helper, for the layout probe),
`deep-drive` with `env-plants` (#184's helper) and #416's assembler (#939's `wat.ts`). `lane.json` sets the folder alone
and names its slow files.

Gates. Every test plays in a replica and fails `INCONCLUSIVE:` first thing off macOS, never a pass. Cargo that can't run
is `BLOCKED:`. Nothing waits real time. Criterion 7's "and on Spark" isn't reachable from this suite: on the reference
Mac it proves the Mac half; Spark's half is the release preflight's, and off macOS this file reads `INCONCLUSIVE`.

## The surface

The issue and the design name the craft form and its fields: `craft: {units: {pos, rot, speed, alive, self}, regions,
throttle, brake, yaw, pitch, roll, turn_accel}`, each of `yaw`, `pitch`, `roll` `{action, rate}` in °/s at full stick,
`pos` a vec3 in metres, `rot` a quaternion (x, y, z, w) with forward +Z and up +Y, `speed` in m/s; the pilot
`{pilot: {line, look_ahead, turn_use, wander}}`; the gate goal `{gates, laps, unit}`; lap bands
`laps: {goal → {best, share}}`; and the codes `play.missing`, `playtest.goal_missed`, `playtest.band`, `playtest.replay`.
**Every name below that the issue or the design doesn't give is this job's invention, marked *mine***, the smallest the
criteria need; the implementer builds exactly these, or a dispute goes to a blind redraft.

### The piece is a canvas document (*mine*: how it is wired)

- The play's subject is a document: `items.craft` is a logic item at 60 Hz that reads `pad` and writes `pos` (vec3),
  `rot` (quat), `speed` (f64), `bank` (f64, degrees), `alive` (i32), `rows` (12 i32) and `count` (i32); `items.line` is
  a `curve@1` (`points`, `ids`, `closed: true`, `mode: "linear"`). The pieces of criterion 1 also hold #251's kart world
  as `worlds.track` (body `kart`) and a `mark.box@1` item `crate`.
- The control `pad`: actions `throttle` (index 0) and `brake` (index 1), sticks `left` and `right`, dead zone 0.
- The program (`programs.ts`), each step: holds throttle and brake as press and release entries say; speed changes by
  +4 m/s² under throttle, −8 m/s² under brake and −1 m/s² (drag) under neither, kept in [0, 30] m/s; it publishes
  `craft.pos`, `craft.rot`, `craft.speed`, `craft.bank`, `craft.alive` 1, and lists one row per action
  (`craft.rows`, `craft.count`).

### The three fixture crafts and their sign conventions (*mine*)

A stick's x runs −64 to 64 (full stick 64, as the driver's). Positive is the sign of #923's vehicle body: **a positive
yaw stick turns the unit left**.

- **Yawing craft** (criteria 1, 2, 3, 4, 6, 7): yaw on the left stick at 60°/s full, pitch on the right stick at 30°/s
  full. A positive yaw x rotates the unit about its own up by a positive angle (at rest, forward +Z swings toward +X,
  the unit's left). A positive pitch x rotates it about its own right (−X at rest) by a positive angle: **nose up**.
  Both are body-axis rates, applied each step as `rot ← rot ⊗ yaw(+ωy·dt) ⊗ rot_about_right(+ωp·dt)` and renormalised;
  their combined rate is scaled so speed × |ω| ≤ 12 m/s². It moves along its own forward at its speed.
- **Banking craft** (criterion 5): roll on the left stick at 90°/s full, pitch on the right at 30°/s full, no yaw
  action. A positive roll x raises its bank; **positive bank lowers its left wing (+X at rest) and turns it left**. Bank is
  kept within atan(12 ÷ 9.81) = 50.7° and pitch within ±45°; its heading turns about the world's up at
  g × tan(bank) ÷ max(speed, 1). It publishes `rot = about_Y(heading) ⊗ about_X(−pitch) ⊗ about_Z(−bank)` and
  `craft.bank` in degrees.
- **Line rider** (criterion 4): throttle and brake alone; it advances its distance along the line at its speed and
  publishes the line's interpolated position and the quaternion of the segment it is on.

### The craft interface as these tests write it

- `craft: {units: {pos: craft.pos, rot: craft.rot, speed: craft.speed, alive: craft.alive, self: 0}, regions,
  throttle: "throttle", brake: "brake", yaw: {action: "yaw", rate: 60}, pitch: {action: "pitch", rate: 30},
  turn_accel: 12}`; the banking craft has `roll: {action: "roll", rate: 90}` and pitch, no yaw; the rider neither.
  *mine*: `rot` names a logic write of type `quat` (the issue's four f64, x, y, z, w).
- `actions`: `throttle`, `brake` (`args: none`), `yaw` or `roll` (`args: stick`, `pad`'s left stick), `pitch`
  (`args: stick`, `pad`'s right stick); `legal: {rows, count}`; the banking craft adds `values: {bank: {name: craft.bank,
  range: [-90, 90]}}` (*mine*: how criterion 5 reads its bank).
- `regions: {name → {min: [x, y, z], max: [x, y, z]}}`: a unit is in a gate when its `pos` lies in the box.
- The pilot's entries (*mine*): throttle and brake as presses and releases of `pad` actions 0 and 1, yaw or roll as
  `{stick: "left", x, y: 0}`, pitch as `{stick: "right", x, y: 0}`, each with the writer `bot`.

### Goals, bands and messages (*mine* where marked)

- A gate goal is `{name, when: {gates, laps}}`; with `each: true` each run that misses it fails on its own, in the test
  `bot <i> run <j>`.
- *mine*: a run's `playtest.goal_missed` on a gate goal names the goal and the gate the run expected next.
- A refusal of a craft form whose `rot` names a vec3: `play.missing` naming `rot`; beside a vehicle form: `play.missing`
  naming `craft` and `vehicle`. A pilot on a vehicle form names `vehicle form` or `pilot`; a driver on a craft form names
  `craft form` or `driver`; a pilot whose line is a box names `line`.
- The bands sit on the bot; a failing band is `playtest.band` in the test `bot <i>`, naming the goal.

### Planted programs (*mine*: the names)

The pilot plants are `DEEP_DRIVE_PLANT` names of the `env-plants` replica, as #923's are; criterion 3's "planted pilot
in the extension's conformance kit" is reached the same way. `twins.json` lists them by criterion.

| Name | Criterion | The wrong program |
|---|---|---|
| `pilot-world-axes` | 3 | takes the look-ahead point's yaw and pitch angles in world axes (its unit's attitude taken as the identity) |
| `pilot-ignores-curvature` | 4 | targets no speed from the line's curvature: full throttle, never brakes |
| `pilot-wings-level` | 5 | rolls toward a bank of 0 whatever the turn it wants |
| `pilot-ignores-turn-use` | 6 | sets its target speed from `turn_accel` alone, as if `turn_use` were 1 |
| `drops-first-bot-entry` | 7 | the base's plant: a run's track loses its first bot entry, so its replay differs |

The planted piece is this suite's own: the yawing craft that ignores the pitch stick (criterion 2).

### The judges (this suite's, `helpers.ts`)

`lapsOf` passes a run's positions through the eight gates in order and gives each lap's end step, the last gate passed
and the next; a lap time is its steps ÷ 60. `bendThird` places a position in the middle third (60° to 120° of arc) of
either half turn; `speedsOf` is the 3D distance a step × 60.

## This suite's courses (*mine*: everything the issue doesn't give)

**The climbing course** (criteria 2, 4, 6, 7): the line runs up the straight x = 0 at height 0 from z = 0 to 60 (+Z),
round a half turn of 25 m (centre (25, 60)) climbing 30 m, down the straight x = 50 at height 30 from z = 60 to 0, and
round a half turn (centre (25, 0)) falling 30 m; points every 0.25 m of horizontal arc, `closed`, `mode: "linear"`. The
helix's slope is eased over 8 m either side of each joint, so its least radius of curvature, 28.65 m, holds through each
middle third. Gates, 8 m cubes centred at `g1` (0, 0, 20), `g2` (0, 0, 45), `g3` (25, 15, 85), `g4` (50, 30, 40),
`g5` (50, 30, 15), `g6` (25, 15, −25), `g7` (3.35, 5, −12.5), `g8` (0, 0, 5). The craft starts at rest at (0, 0, 0)
heading +Z.

**The level oval** (criterion 5): the climbing course with no climb; gates as above at height 0. The banking craft
starts at (0, 0, 0) heading +Z at 10 m/s.

**The turned start** (criterion 3): a closed rectangle whose first side rises along +Z at slope 0.25, from
(0, −5, −20) to (0, 25, 100), then (80, 25, 100), (80, −5, −20); points every 0.25 m. The yawing craft starts at
(2, 0, 0) heading −90° (facing −X) at 8 m/s. Gate 1 is the 8 m cube centred at (0, 8, 32). The line ahead lies to the
unit's left (+Z) and above it: its own-frame yaw and pitch are both positive; in world axes the yaw is negative (a right
turn), and that pilot passes gate 1's z more than 9 m to its −X side.

## Criteria to tests

IDs are `scripts/proof-change.mjs`'s rule over each criterion's text.

| # | ID | File (tests) | What it holds |
|---|---|---|---|
| 1 | `#5992.28383a97` | `ac1-refusals` (2) | `rot` naming `craft.pos`, a craft form beside a vehicle form: `play.missing` naming `rot`, or `craft` and `vehicle`; a pilot on a vehicle form, a driver on a craft form, a pilot whose line is `crate`: refused, naming the form, the bot or `line`; each with no run counted and no replica step |
| 2 | `#5992.d8dcea15` | `ac2-three-laps` (2) | 20 runs pass, each completing the eight gates three times by step 9,000; the pitch-blind piece: both runs pass `g2` but never `g3`, each `playtest.goal_missed` naming the goal and `g3` |
| 3 | `#5992.95ca0f8e` | `ac3-own-frame` (2) | first yaw x > 0, first pitch x > 0, gate 1 reached in 6 s; `pilot-world-axes`: first yaw x < 0, never in gate 1, `playtest.goal_missed` naming the goal |
| 4 | `#5992.6f1aec22` | `ac4-bend-speed` (5) | yawing craft and line rider at 0.8 and 0.5: every step in either middle third at most 16.88 or 13.41 m/s; `pilot-ignores-curvature`: above 21.4 m/s entering the first turn, never in `g3`, each run's `playtest.goal_missed` naming the goal and `g3` |
| 5 | `#5992.cab3ffc6` | `ac5-banking` (2) | 20 runs pass, three laps each by this suite's judge, every middle-third step's bank within 3° of 44.4°; `pilot-wings-level`: bank and x stay 0, never in `g3`, each run's `playtest.goal_missed` naming the goal and `g3` |
| 6 | `#5992.7ef0f1a4` | `ac6-lap-bands` (2) | wander 0.5, 20 runs each: shares of best laps in [15.5, 19] s and [19, 24] s at least 0.8, the 0.8 median lower, no failure; `pilot-ignores-turn-use`: medians within 0.05 s and a `playtest.band` naming the goal |
| 7 | `#5992.71adc2c9` | `ac7-replay` (2) | 20 runs, wander 0.5: each replay without the bot has the run's checkpoints and final, no `playtest.replay`; `drops-first-bot-entry`: `playtest.replay` |

## Readings where the issue and the design leave a choice

- "Within a 150 s span": `span: 150`. "Finishes `{gates, laps: 3}`": the playtest passes with the goal `each: true`
  and this suite's judge sees three laps by step 9,000.
- "Misses gate 3, naming it": each run's `playtest.goal_missed` names `g3`, and the run's positions pass `g2` but never
  `g3` (the pitch-blind craft stays at height 0 under the climb).
- "Misses gate 1, naming the goal" (criterion 3): the goal `gate_1 = {gates: [g1], laps: 1}` over 6 s.
- "Reaches the first turn at 21.9 m/s": its speed the first step past z = 60 exceeds 21.4 m/s; "misses its gate": never
  in `g3` over 20 s, which is the gate its `playtest.goal_missed` names.
- "Through the middle third": 60° to 120° of either half turn's arc, over every step of 2 runs, 150 s each.
- "Holds a bank of 44.4° within 3°": `craft.bank` at every step whose position is in either bend's middle third.
- "Gives both levels one median": the two levels' median best laps within 0.05 s. "Fails a band, naming it": a
  `playtest.band` failure in the test `bot 0` or `bot 1` naming the goal.
- 20 runs where a criterion says 20 or "every"; 2 elsewhere.

## What the implementer adds outside this folder

The craft form in `game.play@1` and its refusals, the pilot in the playtest extension and wherever it runs, the four
`pilot-*` `DEEP_DRIVE_PLANT` names, and `deep_kinds` entries.

## Not covered, because no criterion reaches it

The flying and floating bodies of #5989 and #5988; `unit` other than self; `look_ahead` other than 12; a craft with
yaw, pitch and roll at once.

## At the base (`BASE-FAILURE.txt`)

See the file: the run, each file's result and why.
