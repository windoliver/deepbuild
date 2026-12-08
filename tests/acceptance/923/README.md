# Acceptance tests for #923: the vehicle form of game.play@1, gates in order, the driver bot and lap bands

Written first, blind, from issue #923 (its opening paragraph, Scope, six acceptance criteria and Proof), its Oracle page,
the six design sections it links and the base commit `5e6b5d89b` (main, with #273's walker and #251's vehicle body), by a
job that never saw an implementation; none existed, and no other checkout, branch, pull request or comment was read.
The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job
(design: Dogfooding). Lean: one file per criterion, one to three tests each. The Oracle page holds no upstream test for
any criterion, so every criterion is held to this suite's fixtures, its piece and the planted programs below.

## What was read

- The issue and its Oracle page, as the job was handed them.
- `node scripts/design-section.mjs --issue 923 --all`: Checks for work beyond code; Vehicle body; Play interface
  `game.play@1`; Check input: playtest; Body `body@1`: vehicle; Curve `curve@1`. AGENTS.md, GLOSSARY.md.
- At the base, for call shapes only: `tests/acceptance/273` (all), `251` (README, helpers, `ac5-lap`), `556` and `190`
  (helpers), `291` (held actions), `939/wat.ts`; `packages/checks/playtest/{bots,types,iface,run,kit}.ts`;
  `crates/deep-logic/src/{play,track}.rs`, `piece.rs` and `piece/fires.rs` (a logic item's `fires`, its fire region),
  `crates/deep-play/src/fires.rs`, `crates/deep-canvas-physics/src/doc/inputs.rs` (drive, steer and brake fields),
  `crates/deep-replica/src/drive/{play,plant}.rs`.

What the base does, which these tests don't credit: the replica's play mode plays a document's logic items only, and
steps no physics world, so no logic item's fires reach a vehicle body and no logic item reads one; the playtest
extension knows no `vehicle` form, no gate goal, no `driver` bot and no `laps` band; nothing refuses a driver on another
form or the walker on a vehicle one; the replica takes none of this suite's plant names. What it already does, which the
tests rely on: #251's vehicle body in the physics module (drive, steer and brake inputs, `on: {logic}`); a logic item's
`fires` and its fire region; held actions (#291); the replica's play of a document from a track or a policy, its
checkpoints, final hash and replay; the host's `runCheck`, the extension's `lockPlay`, goals, the stuck rule,
`playtest.goal_missed`, `playtest.stuck`, `playtest.expect`, `playtest.band` and `playtest.replay`.

## Run them

```sh
npm ci && npm run build --workspaces                                   # once, in a fresh worktree, under scripts/lease
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR=target \
  node scripts/throttle.mjs test --wait 60 -- \
  npx vitest run --root tests/acceptance/923 --testTimeout=600000 --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/923/tsconfig.json
```

The builds, each once a file and honoring `CARGO_TARGET_DIR`: `deep-logic` (#190's helper, for the layout probe),
`deep-drive` with `env-plants` (#184's helper) and #416's assembler (#939's `wat.ts`). `lane.json` sets the folder alone
and names its slow files.

Gates. The second test of `ac6` calls the extension's own `runPlaytest` with a replica that records every call and
answers none, so it runs anywhere Node does. Every other test plays in a replica and fails `INCONCLUSIVE:` first thing
off macOS, never a pass. Cargo that can't run is `BLOCKED:`. Nothing waits real time.

## The surface

The issue and the design name the vehicle form and its fields (`units.{pos, yaw, speed, alive, self}`, `body`,
`regions`, `throttle`, `brake`, `steer` with args `stick`, `steer_full`), the gate goal `{gates, laps, unit}`, the
driver `{driver: {line, look_ahead, grip_use, wander}}`, lap bands `laps: {goal → {best, share}}`, the policy bot,
`expect: miss`, and the codes `playtest.stuck`, `playtest.goal_missed`, `playtest.expect`, `playtest.band`,
`playtest.replay`. **Every name below that the issue or the design doesn't give is this job's invention, marked
*mine***, the smallest the criteria need; the implementer builds exactly these, or a dispute goes to a blind redraft.
What stays as its own README defines it: the replica's play, its `entries`, `checkpoints`, `final` (#184, #1069); the
host and `lockPlay` (#555, #556); the vehicle body, its inputs and the world document (#251, #2009).

### The piece is a canvas document (*mine*: how it is wired)

- The play's subject is a document (`{"call": "play", "document", "assets", …}`, the replica's existing `document`
  form): its `worlds.track` is a 3D `physics.world@1` at 120 Hz holding #251's fixture car as the vehicle body `kart`
  (1,000 kg, four wheels, grip 1, `steer_max` 35°) on level ground, with static walls; its `items.race` is a logic item
  at 60 Hz; its `items.line` is a `curve@1` (`points`, `ids`, `closed: true`).
- The world declares `drive`, `steer` and `brake` on `kart` with `on: {logic: "race"}`, and the item's
  `fires: {track: ["brake", "drive", "steer"]}` (the base's fire region: a count, then each number field). The replica's
  play steps the world at its rate beside the logic, applying each step's fires as the world's entries.
- *mine*: the world's `outputs` `{from: "kart", read: "pos" | "yaw" | "speed"}` make the reads `track.kart.pos` (vec3, three
  f64, metres), `track.kart.yaw` (f64, degrees about +Y, 0 facing +Z) and `track.kart.speed` (f64, m/s along the heading),
  as #182's `<world>.<body>.<read>` names a character reading; a logic item reads each as the last physics step before
  its step left it. The layout probe (deep-logic `check` of the piece with `world_reads`) gives their offsets.
- The program (`programs.ts`): each step it reads `pad`, holds throttle and brake as #291's press and release entries
  say, fires drive 2,000 N while throttle is held, brake 4,000 N while brake is held, and steer at stick x ÷ 64 × 30°;
  copies the car's reads to `race.pos`, `race.yaw`, `race.speed`; writes `race.alive` 1, lists three rows (throttle 0,
  brake 1, steer 2) in `race.rows` and `race.count`, and counts its own laps in `race.lap` when its position enters the
  eight gates in order. Variants: ignores steer (fires 0°, criterion 1); counts a lap each time it enters the finish
  gate, gates or not (criterion 4).

### The vehicle interface as these tests write it

- `vehicle: {units: {pos: race.pos, yaw: race.yaw, speed: race.speed, alive: race.alive, self: 0}, body: "kart",
  regions, throttle: "throttle", brake: "brake", steer: "steer", steer_full: 30}`, with `actions` `throttle` and `brake`
  (`args: none`, the actions control `pad`'s actions of those names) and `steer` (`args: stick`, `pad`'s left stick),
  `values: {lap: race.lap}` and `legal: {rows, count}`.
- `body` is a body ID of the document's world (*mine*: the body's own ID, `kart`, looked up across the document's worlds).
- `regions: {name → {min: [x, y, z], max: [x, y, z]}}`, as #273's space form: a unit is in a gate when its `pos` lies in
  the box.
- The driver's entries: throttle and brake as `{action: 0 | 1, repeat: 0}` presses and `{release: 0 | 1}` releases, the
  steer as `{stick: "left", x, y: 0}`, each with the writer `bot`; a positive x is a positive (left) steer angle.

### Goals, bands and messages (*mine* where marked)

- A gate goal is `{name, when: {gates: [region], laps}}`; with `each: true` each run that misses it fails on its own.
- *mine*: a run's `playtest.stuck` names the last gate its unit passed in order, by its region name; a run's
  `playtest.goal_missed` on a gate goal names the gate the run expected next, by its region name (the first gate it
  never entered in order).
- The bands sit on the bot: `{driver: {…}, laps: {goal → {best: [s, s], share: [min, max]}}}`; a failing band is
  `playtest.band` in the test `bot <i>`, naming the goal.

### Planted programs (*mine*: the names)

All are `DEEP_DRIVE_PLANT` names of the `env-plants` replica, as #273's are; criterion 2's "planted driver in the
plug-in's conformance kit" is reached the same way.

| Name | Criterion | The wrong program |
|---|---|---|
| `driver-world-steer` | 2 | takes α as the look-ahead point's bearing in world axes, measured from +Z toward +X, in place of its angle off its unit's heading |
| `driver-ignores-curvature` | 3 | targets the same speed whatever the line's curvature, so it writes full throttle and never brakes |
| `driver-ignores-grip-use` | 5 | sets its target speed from the body's grip alone, so every `grip_use` drives the same |

The planted pieces are this suite's own: one that ignores steer (criterion 1) and one that counts a lap at the finish
line without its gates (criterion 4). `twins.json` lists the plant names by criterion.

### The judges (this suite's, `helpers.ts`)

`lapsOf` passes a run's positions through the gates in order (a gate entered out of order counts nothing) and gives
each lap's end step, the last gate passed and the next one; a lap time is its steps ÷ 60. `bendThird` places a position
in the middle third (60° to 120° of arc) of either bend; `speedsOf` is the horizontal distance a step × 60; `lineDistance`
is a position's distance from the line.

## This suite's tracks

**The oval**: the line runs up the straight x = 0 from z = 0 to 50 (+Z), round the top bend (centre (−20, 50), 20 m),
down the straight x = −40, and round the bottom bend (centre (−20, 0)); points every 2 m on the straights and 32 to a
bend, `closed`. 8 m wide; level ground; walls at x = 40, x = −80, z = −60 and z = 96, beyond any bend. Gates, 8 m
across the track: `g1` z 10 to 14, `g2` z 18 to 22, `g3` z 38 to 42 on the first straight; `g4`, `g5`, `g6` 8 m squares at
45°, 90° and 135° of the top bend; `g7` an 8 m square at the bottom bend's apex; `g8`, the finish, z −4 to 0 on the
first straight. The car starts at (0, 0, −0.1), inside the finish, heading +Z and rolling at 10 m/s, so lap 1 is
nearly a whole lap and a driver that never brakes meets the top bend above 15 m/s.

**The turned start** (criterion 2): the oval with the car at rest at (2, 0, 0) heading −90° (facing −X). The line's
nearest point is (0, 0, 0) and the point 6 m on is (0, 0, 6): ahead along +Z, to the car's left. Its pure-pursuit α is
+71.6°, a left steer; a bearing in world axes is −18.4°, a right one.

**The infield-gap oval** (criterion 4): the oval's line and walls, with the infield filled by two 2 m high boxes, x −35
to −5, z 0 to 13 and z 37 to 50, leaving a gap z 13 to 37. Gates as the oval's but `g7` z 40 to 44 and `g8`, the finish,
z 13 to 37 on the back straight, across the gap's mouth. The car starts at rest at (0, 0, 0) heading +Z. **The cut
policy**: throttle from 0.05 s to 2.05 s (4 m/s), coast through `g1` and `g2`, full right stick from 5.8 s to 7.5 s
(a quarter turn on the kinematic radius 2.5 ÷ tan 30° = 4.33 m at 4 m/s), throttle from 7.5 s to 10 s: straight across
the gap into the finish.

## Criteria to tests

IDs are `scripts/proof-change.mjs`'s rule over each criterion's text.

| # | ID | File (tests) | What it holds |
|---|---|---|---|
| 1 | `#923.1efcf4c4` | `ac1-three-laps` (2) | 20 runs at grip_use 0.8 pass, each completing the eight gates three times by step 7,200; the steer-blind piece: every run `playtest.stuck`, naming the last gate it passed (`g3`) |
| 2 | `#923.113ec427` | `ac2-own-frame` (2) | first steer entry's x > 0 and gate 1 reached in 6 s; `driver-world-steer`: first x < 0, never in `g1`, `playtest.goal_missed` naming the goal |
| 3 | `#923.26361e02` | `ac3-bend-speed` (3) | through each bend's middle third, 12.83 m/s at 0.8 and 10.20 m/s at 0.5 at most; `driver-ignores-curvature`: above 15 m/s at the top bend, more than 4 m off the line, each run's `playtest.goal_missed` naming the goal and the gate it missed |
| 4 | `#923.d4911a2b` | `ac4-shortcut` (2) | the cut policy passes `g2`, then the finish without `g3`, never completes the gates, and no `playtest.expect`; the finish-only piece: `playtest.expect` naming `lap_1` and the run |
| 5 | `#923.613096ea` | `ac5-lap-bands` (2) | wander 0.5, 20 runs each: shares of best laps in [16.5, 20] s and [20, 25] s at least 0.8, the 0.8 median lower, no failure; `driver-ignores-grip-use`: medians within 0.05 s and a `playtest.band` naming the goal |
| 6 | `#923.7b28dc21` | `ac6-replay-refusals` (3) | 20 runs: each replay without the bot has the run's checkpoints and final, no `playtest.replay`; a driver on a grid or space interface, a walker or fighter on a vehicle one: refused with no replica call, naming the form or the bot; `body` a static wall, `line` a logic item: refused before any step, naming the field |

## Readings where the issue and the design leave a choice

- "Within a 120 s span": `span: 120`. "Completes `{gates, laps: 3}`": the playtest passes and this suite's judge sees
  three laps by step 7,200.
- "Stuck, naming the last gate passed": the stuck rule `{measure: race.pos, by: 1, within: 10}`; the steer-blind car
  runs straight up x = 0 through `g1` to `g3` into the north wall.
- "The first bend" a driver that ignores curvature enters above 15 m/s is the top bend; the bottom bend comes only after
  it. "Leaves the track": more than 4 m from the line. "Through the middle third of each bend": 60° to 120° of either
  bend's arc, over all three laps of 2 runs each.
- "Misses gate 1" (criterion 2): the goal `{gates: [g1], laps: 1}` over 6 s; the driver reaches it, the world-axes driver
  doesn't.
- "The gate goal stays unreached in every run": both goals carry `expect: miss` on the policy bot, so no
  `playtest.expect` may name either; "naming the run": the failure names `run 0`.
- "Gives both levels one median": the two levels' median best laps within 0.05 s. "Fails a band, naming it": a
  `playtest.band` failure in the test `bot 0` or `bot 1` naming the goal.
- "Every driver run replays": the playtest's own replays of 20 runs, each without the bot.
- 20 runs where a criterion says 20 or "every"; 2 elsewhere.

## What the implementer adds outside this folder

The vehicle form in `game.play@1`, the replica's play of a document's physics world beside its logic (fires in, the
vehicle reads out), the gate goal, the driver and lap bands in the playtest extension and wherever the driver runs,
the refusals of criterion 6, `deep_kinds` entries, and the three `DEEP_DRIVE_PLANT` names.

## Not covered, because no criterion reaches it

A driver on a `field` interface (no field form exists at the base); `reset`; `trigger` args for throttle and brake;
`look_ahead` other than 6; `unit` other than self on a gate goal; `deep_kinds` listing the new kinds.

## At the base (`BASE-FAILURE.txt`)

See the file: the run, each file's result and why.
