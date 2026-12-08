# Acceptance tests for #273: the space form of game.play@1, the walker and the roamer

Written first, blind, from issue #273 (its opening paragraph, Scope, Fields, nine acceptance criteria, the section
"Amended (Nov 8): a roamer …" with its four added criteria, and Proof), its Oracle page, the five design sections it
links and the base commit `e2634409e` (main with #271's typed links), by a job that never saw an implementation; none
existed, and no other checkout, branch, pull request or comment was read. The implementing agent doesn't edit these
files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding). Lean: one file per
criterion, one to three tests each. The Oracle page holds no upstream test for any criterion, so every criterion is held
to this suite's fixtures, its piece and the planted programs below.

## What was read

- The issue and its Oracle page, as the job was handed them.
- `node scripts/design-section.mjs --issue 273 --all`: Checks for work beyond code; Play interface `game.play@1`; Check
  input: playtest; Control: actions, key repeat and gamepads; Asset job: navigate. AGENTS.md, GLOSSARY.md.
- At the base, for call shapes only: `tests/acceptance/1069` (all), `183` (README, level, helpers), `271` (level,
  graph, helpers), `556` and `184` (helpers), `939` (programs, helpers, wat), `190` and `416/interfaces` (helpers);
  `packages/checks/playtest/{index,bots,run,iface,legal,reach,kit}.ts`; `crates/deep-logic/src/{play,grid_bot}.rs`
  (the bot plumbing), `track.rs` (look and stick entries); `crates/deep-replica/src/drive/plant.rs`.

What the base does, which these tests don't credit: the playtest extension knows no `walker` or `roamer` (bots.ts names
the walker only to refuse it on a side interface); a walker or roamer run plays as no bot, so it holds no entry;
`deep-logic` reads no `space` form, so a space interface passes every type gate; nothing refuses the grid checks and
bots on a space interface or the walker on a grid one; the replica takes none of this suite's plant names. What it
already does, which the tests rely on: the navigate job and its nav.graph@1/@2/@3 (#183, #271), run by Node; the
replica's play of a logic piece from a track or a policy, its checkpoints, final hash and fuel; the host's `runCheck`,
the extension's `lockPlay` and its playtest (goals, the stuck rule, the replay, bands, `playtest.goal_missed`,
`playtest.stuck`).

## Run them

```sh
npm ci && npm run build --workspaces                                   # once, in a fresh worktree, under scripts/lease
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- \
  npx vitest run --root tests/acceptance/273 --testTimeout=600000 --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/273/tsconfig.json
```

The builds, each once a file and honoring `CARGO_TARGET_DIR`: `deep-logic` (#190's helper, for the layout probe),
`deep-drive` with `env-plants` (#184's helper) and #416's assembler (#939's `wat.ts`). The navigate tool runs by Node.
`lane.json` sets the folder alone and names its slow files.

Gates. `ac08-refusals` calls the extension's own `runPlaytest`, `runLegal` and `runReach` with a replica that records
every call and answers none, so it runs anywhere Node does. Every other test plays in a replica and fails
`INCONCLUSIVE:` first thing off macOS, never a pass. Cargo that can't run is `BLOCKED:`. Nothing waits real time: a
second of play is 60 of its steps.

## The surface

The issue and the design name the space form and its fields (`units.{pos, yaw, alive, side, hp, self}`, `nav`,
`regions`, `move`, `turn`, `rate`, `links.{jump, wall, open}`), the args `stick` and `look`, the goal `{region, unit}`,
the walker `{walker: {to, every, max_turn, skill: {jitter}}}`, the roamer's fields (`cell_m`, `band_m`, `track`,
`round_steps`, `trap_rounds`) and findings (`fell`, `trapped`, `unreached`, `trap`), the brief's `kill_y` and
`bounds`, `play.missing`, `playtest.stuck`, `playtest.goal_missed`, `playtest.replay`, `playtest.trap`, bands and the
policy bot. **Every name below that the issue or the design doesn't give is this job's invention, marked *mine***, the
smallest the criteria need; the implementer builds exactly these, or a dispute goes to a blind redraft. What stays as
its own README defines it: the replica's play, its `entries`, `checkpoints`, `final` and `fuel` (#184, #1069); the
host and `lockPlay` (#555, #556); the navigate job and the graph's bytes (#183, #271).

### The space interface as these tests write it

- `regions: {name → {min: [x, y, z], max: [x, y, z]}}` (*mine*: a box as two corners, metres, inclusive), a unit in a
  region when its `pos` lies in the box.
- `nav`: the graph's SHA-256, the asset the piece's one logic item names in its `assets` and the piece's `assets` map
  holds, baked by the navigate job from this suite's world.
- `turn` is an action with args `look` on the actions control's `look`; `rate: 1` is the degrees one look unit (one
  `dx`) gives. The sign (*mine*, the one criterion 3's (−64, 0) fixes): a unit at yaw ψ faces (sin ψ, 0, cos ψ) and
  its right is (−cos ψ, 0, sin ψ), a stick's +x moves it right and +y forward, and a look's +dx turns it right, lowering
  its yaw by `rate` × dx.
- `legal: {rows, count}`: the piece lists a row (action index, 0, 0) for each live action, the interface's actions in
  declaration order: `move` 0, `turn` 1, `jump` 2, `wall` 3. The walker acts only through listed rows.
- `links.open` names an i32 array a link of the graph (#271's overlay), 1 open.
- On the walker's entries: a move is `{stick: "left", x, y}` and a turn `{dx, dy}` on the actions control `pad`, jump
  and wall `{action: 0 | 1, repeat: 0}`, each with the writer `bot`, stamped at the next step.

### The roamer (*mine* where marked)

- Bot: `{roamer: {cell_m, band_m, track: [expression], round_steps, trap_rounds, kill_y, bounds: {min, max}, report:
  ["trapped" | "unreached"]}}`. `kill_y` and `bounds` sit on the bot (*mine*: the issue's "the brief's"), and `report`
  (*mine*) is the requirement's list that turns `trapped` and `unreached` into failures; unlisted, they are readings.
- Its findings are on the playtest's result, `roamer: [{run, seed, kind, step, cell, nodes, track}]` (*mine*): `run` the
  run's test name (`bot 0 run <i>`); `kind` one of the four; `step` the step a `fell` happens at when `track` is played
  from the start; `cell` `[ix, band, iz]` as `floor(x / cell_m)`, `floor(y / band_m)`, `floor(z / cell_m)`; `nodes` an
  `unreached` finding's node indices in the graph; `track` the replica's track entries reproducing it from step 0.
- Codes (*mine*): `fell` fails the playtest with `playtest.fell`, naming the run and the step; a listed `trapped` or
  `unreached` with `playtest.trapped` or `playtest.unreached`; a finding whose track doesn't reproduce it without the
  bot fails `playtest.replay`, naming the roamer, the run and the finding's kind.

### Planted programs (*mine*: the names)

All are `DEEP_DRIVE_PLANT` names of the `env-plants` replica, as #1069's are; criterion 3's "planted walker in the
plug-in's conformance kit" is reached the same way.

| Name | Criterion | The wrong program |
|---|---|---|
| `walker-world-stick` | 3 | writes the move stick in world axes: x along +X, y along +Z |
| `walker-never-replans` | 5 | keeps its first route however far its unit strays |
| `walker-in-piece` | 6 | runs its search inside the piece's logic item, its fuel charged to the piece |
| `walker-ignores-listing` | 7 | writes its move entry whether or not the piece lists the move row |
| `walker-presses-once` | 9 | presses jump once on a gap link, whatever its `presses` |
| `walker-jitter-by-step` | 9 | draws each press's jitter by hash(the run's seed, the step) |
| `roamer-writes-position` | 13 | moves its unit by writing the unit's position, not through the controls |

The planted pieces are this suite's own: one that ignores the move stick (criterion 2) and one whose jump does nothing
(criterion 4). `twins.json` lists the plant names by criterion.

### The judges (this suite's, `helpers.ts`)

`stuckOf` is the design's stuck rule over a run's own positions; `fuelDiffering` names the first step whose summed
logic fuel differs from a policy bot's play of the same entries; `crossingDiffering` the first of 20 runs that crosses
on one piece and not on its twin; `entriesStampedIn` each walker move entry stamped at steps 201 to 261, by its step.

## This suite's piece and levels

**The piece** (`programs.ts`, `helpers.ts`): one logic item `hero` at 60 Hz reading the actions control `pad`, which
has `jump` and `wall` actions, a left stick and a `look`. It holds the level's axis-aligned boxes and each step moves
its unit at 4 m/s from the move stick in its own frame (a stick past full tilt is cut to it), turns it by the look,
steps up to 0.35 m, is blocked by a box whose top is higher than that and whose bottom is below its 1.8 m head, falls
under 9.81 m/s², jumps 0.75 m when grounded (and `air jumps` more in the air after a jump), climbs a wall box at 2 m/s
while the wall action is pressed within 1 m of it and its overlay is open, dies below −10 m and then stays put. It
writes `pos` (vec3), `yaw` (f64), `alive`, `side`, `hp`, its listed rows and their `count`, and on the wall level the
overlay `open`. Variants: ignores the stick; jump does nothing; wall link closed; pushed 3 m along +X at step 300;
move row unlisted at steps 200 to 260; rows listed from step 1. Sine and cosine are its own series, so it has no
import. The jump (0.75 m, plus the 0.35 m step) clears the 1.0 m block and a 0.8 m pit wall, not a 1.2 m one.

**Levels** (`fixtures.ts`), each baked by the navigate job with its own params:

- **twelve**: #183's 12 × 12 m level, its params, its start; regions `first`, `second`, `third` 1 m boxes around its
  three goals. The piece leaves out the two ramps (rotated boxes); no route goes near them.
- **holed**: the same with the floor in four boxes around the missing tile x 9 to 10, z 9 to 10 (read as the 1 m
  tile whose corner is (9, 0, 9)).
- **corridor**: a 0.7 m corridor x 1.7 to 2.4 from z 0 to 5.3 and an arm z 4.6 to 5.3 east to x 10 (#183's params:
  one column of nodes at x 2.05, one row at z 4.95), the unit at (2.05, 0, 1.05) facing −90°, the region `end` at x 8.5
  to 9.5. So the route runs straight along +Z, then east. A walker that writes world axes while facing its next node
  always moves along +Z, so it leaves the corridor's end and never reaches `end`.
- **lanes**: a 12 × 30 m floor split by a 2 m divider at x 5.8 to 6.2 from z 0 to 24 (cell 0.25), the unit at
  (3.625, 0, 1.125), the region `east` at x 8.5 to 9.5, z 1.5 to 2.5: the route runs north up the west lane, round the
  divider and south down the east lane. A push of 3 m along +X at step 300 lands the unit in the east lane.
- **blocks**, **walls**, **pit**: #271's three-block level, its wall level (the 3 m box `box_3` and `box_6` climbable)
  and its gap course (two floors across a 3.5 m pit, `presses` 2), each with #271's params. Regions: `block` over the
  1.0 m block's top, `wall_top` over the 3 m box's, `far` on the far floor. On the pit the piece has one air jump and
  lets its unit slip off a floor once its centre is within 0.38 m of the floor's edge (*mine*), so a press delayed by
  jitter 8 at 4 m/s can come too late.
- **trap 1.2 / trap 0.8**: a 5 × 5 m walled floor with a 1 m pit at x 3 to 4, z 3 to 4, its bottom 1.2 m or 0.8 m down
  (cell 1 m). **room / open**: a 10 × 10 m floor inside 0.5 m walls 2 m high (cell 0.5 m), with or without a walled 2 × 2 m
  room at x 5 to 7, z 5 to 7. #271's bake erodes every cell beside a wall, so the room keeps its inner 2 × 2 cells, and
  a 0.5 m post against its east wall erodes one more: the room holds three nodes. Walls one cell thick leave no node on
  a wall top.

## Criteria to tests

IDs are `scripts/proof-change.mjs`'s rule over each criterion's text. That script reads only the "Acceptance criteria"
section, so the four amended criteria's IDs (10 to 13) are the same rule applied to their text.

| # | ID | File (tests) | What it holds |
|---|---|---|---|
| 1 | `#273.ade0f97b` | `ac01-gate` (2) | pos naming the f64 `hero.yaw`: play.missing naming it, before any run; grid and space both: play.missing naming both; the right types: both runs played |
| 2 | `#273.ae0950e0` | `ac02-twelve` (2) | 20 walker runs reach first, second, third in order within 3,600 steps, with move and look entries; the stick-blind piece: every run `playtest.stuck` naming the step its unit last moved |
| 3 | `#273.25e68850` | `ac03-frame` (2) | first move entry (−64, 0), the first metre within 0.3 m of the route; `walker-world-stick`: (0, 64), `playtest.goal_missed` naming `end` |
| 4 | `#273.a9b8a7db` | `ac04-blocks` (3) | 20 runs reach `block`, each pressing jump; the jump-dead piece: 20 runs stuck at the block's foot, naming the step; wall link open: both runs reach `wall_top` pressing wall; closed: no wall press, `wall_top` missed |
| 5 | `#273.96a53610` | `ac05-replan` (2) | pushed across the divider at step 300, both runs reach `east`; `walker-never-replans`: stuck, naming the step |
| 6 | `#273.fb612753` | `ac06-replay` (2) | 20 runs: replay without the bot, same checkpoints and final; a policy bot of the same entries spends the same fuel each step; `walker-in-piece`: more fuel, the judge names the step |
| 7 | `#273.53dffa46` | `ac07-listing` (2) | moves before 201 and after 261, none stamped 201 to 261; `walker-ignores-listing`: one there, named by its step |
| 8 | `#273.74261457` | `ac08-refusals` (3) | legal, explorer, descender, model bots, rules.legal and grid.reach on a space interface, the walker on a grid one, a space interface on a game project: each refused before any replica call, naming the form, the bot or the check |
| 9 | `#273.008d12ba` | `ac09-gap` (3) | jitter 0: 20 of 20 pass pressing jump twice; `walker-presses-once`: one press, falls, stuck naming the step; jitter 8: share in [0.3, 0.9] and no `playtest.band`, the same runs cross on the twin listed from step 1; `walker-jitter-by-step`: they differ, the judge names the run |
| 10 | `#273.25c6272b` | `ac10-fell` (2) | 20 roamer runs of 2,000 steps each report `fell` and fail `playtest.fell` naming its step; each track replayed in a fresh replica puts the unit below −2 first at that step; a walker reaches the three goals, nothing fails |
| 11 | `#273.6c5d5de0` | `ac11-trapped` (2) | 1.2 m walls: `trapped` at cell (3, 3); 0.8 m: no finding |
| 12 | `#273.9a56394b` | `ac12-unreached` (2) | the room's three nodes, and only those, `unreached` in each run; the open level: none |
| 13 | `#273.0dd20339` | `ac13-roamer-replay` (1) | `roamer-writes-position`: `playtest.replay` naming the roamer and its finding's run and kind |

## Readings where the issue and the design leave a choice

- "Fails every check that reads it": the playtest; rules.legal and grid.reach refuse a space interface anyway
  (criterion 8).
- "A goal on the 3 m wall box" on "#271's three-block level": #271's three-block level has no 3 m box, so the wall goal
  is on #271's wall level, its 3 m `box_3`.
- "Reaches them in that order": the first step each region holds the unit rises from first to third.
- "Ends stuck, naming the step": `playtest.stuck` names the step the stuck rule (1 m in 180 steps) gives over the run's
  own positions, the step the unit last moved.
- "Fails, naming the entry / the first step whose fuel differs / the first run that differs": this suite's judges, as
  #1069's: the playtest has no rule that compares two plays or reads the listing.
- "Within the brief's band": the bot's `share: {far: [0.3, 0.9]}`; the test reads the share from the runs' positions
  and asks that no `playtest.band` failure is raised.
- 20 runs where a criterion says 20 or "every"; 2 (or 1) elsewhere.

## What the implementer adds outside this folder

The space form in `game.play@1` (types gate, `play.missing` for both forms), the walker and the roamer in the playtest
extension and wherever their play runs, the refusals of criterion 8, the roamer's findings and codes, and the seven
`DEEP_DRIVE_PLANT` names.

## Not covered, because no criterion reaches it

`every` above 1; `max_turn` other than 30; a turn on a stick; drop links; ride links; `track` expressions in the
roamer's archive key; `trap` findings; `hidden` names; nav.graph@1 without links on a jump.

## At the base (`BASE-FAILURE.txt`)

See the file: the run, each file's result and why.
