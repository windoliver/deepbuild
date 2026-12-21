# Acceptance tests for #5990: racing rivals, race.lib@1

Written first, blind, from issue #5990 (its body: the opening paragraph, Runs on, Scope, Fields, the design line, seven
acceptance criteria, Proof and Depends on), the six design sections it links and the base commit `ee0024e7c9` (main,
"Merge pull request #6183"), by a job that never saw an implementation; none existed, and no other branch, worktree,
pull request or session was read. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to
a blind redraft of this job (design: Dogfooding). One file per criterion, one or two tests a criterion plus its planted
twin.

## What was read

- The issue, live (`gh issue view 5990`, body only), and `node scripts/design-section.mjs --issue 5990`: Logic: library
  interfaces (with its As built paragraphs), Logic: library interfaces: nav.lib@1, Body `body@1`: vehicle, Check input:
  playtest: the driver and the vehicle form, Pack: kind rules and the kind kit, technical design: Library interfaces.
  AGENTS.md, GLOSSARY.md.
- At the base, for call shapes only: `crates/deep-logic/src/{interfaces,driver,play,lib}.rs` (fixture refusals and their
  `names` word, `judge_interface`, the driver's course, the web runner), `packages/checks/playtest/{run,iface,bots,types}.ts`,
  `scripts/proof-change.mjs`; suites `923` (oval, vehicle form, driver, hub), `1834` (fires), `925` (an interface's pack,
  fixtures, planted libraries, claims), `1255` (relocatable programs, the built table as asset 0, headless Chrome),
  `251` (the fixture car), and the shared tools of `190`, `416/interfaces`, `556` and `184` they import.

What the base does, which these tests don't credit: #923's vehicle form, driver and the replica's play of a document's
physics world beside its logic; #1834's fires; #416's interfaces, fixtures, planted libraries and pack check; the web
runner. Nothing at the base names `race.lib@1`, `racelib`, `race.line`, a logic item's `race`, the kind rules
`race.on_course` and `race.ram`, a playtest's `race.field`, or any planted name below.

## Run them

```sh
npm ci                                                                  # once, if node_modules is missing
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/5990 --testTimeout=600000 --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/5990/tsconfig.json
```

Each file builds `deep-logic` (#190's helpers) and #416's assembler; the replica files build `deep-drive` with
`env-plants` (#184's helpers) and start replicas and a hub (#556's); `ac7` starts headless Chrome (#190's `inChrome`).
`lane.json` sets the folder alone. A replica test off macOS fails `INCONCLUSIVE:` (#184's `macOnly`); a missing Chrome
or a cargo that can't build is `BLOCKED:`. Nothing waits on a clock.

## The surface

The issue names the pack, the interface, the reference library, the `race` field, `step`'s inputs and what it writes,
the kind rules, the band and their numbers, but no signature, memory layout, encoding or message. **Every name and
shape below marked *mine* is this job's invention**: the smallest the criteria need, after nav.lib@1 (#925) and
separation@1 (#1255). The implementer builds exactly these, or a dispute goes to a blind redraft.

### The first-party pack

`{"call": "first_party"}` lists the pack `racelib` (origin `first_party`) whose `interfaces` hold `race.lib@1` with
`exports` exactly `[{"name": "step", "params": ["i32", "i32", "i32", "i32", "i32"], "results": ["i32"]}]` (*mine*),
`fixtures`, `planted` and `plants` (`{name → asset}`, as nav.lib@1's, naming the six planted libraries below), and
`libs` holding one library implementing it, `race.line@<version>`.

### `step(s, t, q, c, o) → i32` (*mine*)

All addresses in the caller's memory, little-endian. Returns the number of cars, negative when it refuses its table.

- `s`: the library's state, zero before the first call, at most 64 KiB.
- `t`: the race table, `race.table@1`: `+0` u32 point count P, `+4` u32 closed (1), `+8` f64 width, `+16` u32 car count
  N (≤ 16), `+24` f64 g, `+32` f64 the logic step's length (s); from `+40`, 64 bytes a car: `skill`, `drive_max`,
  `brake_max`, `line_error`, wheelbase, least wheel grip, `steer_max` (deg) as f64, then 8 zero bytes; then P points of
  16 bytes, x and z as f64, sampled every 0.5 m along the line.
- `q`: the 64-byte query: `+0` i32 `player` (−1 none), `+4` u32 catch_up set (0 or 1), then f64 `look_ahead` `+8`,
  `gap` `+16`, `pass` `+24`, `lead` `+32`, `ease` `+40`, `push` `+48`, and `+56` the seed `init`
  is given as u64, which is the run's own (every playtest here sets `piece_seed: run`).
- `c`: 40 bytes a car, in the table's order: `pos` (x, y, z), `yaw` (deg), `speed`, as the logic reads them.
- `o`: `race.out@1`, 704 bytes: `drive` f64 × 16 at `+0` (N), `steer` f64 × 16 at `+128` (deg), `brake` f64 × 16 at
  `+256` (N), `lane` f64 × 16 at `+384` (m), `along` f64 × 16 at `+512` (m) and `state` i32 × 16 at `+640` (0 racing,
  1 passing, 2 following, 3 waiting). A piece that declares those six arrays first, in that order, as f64 × 16 and
  i32 × 16, has them at the head of its write region and passes its `writes_at` as `o`.
- `along` (*mine*): the distance along the line from its first point to the car's nearest point, plus one line length
  for each lap the car has completed since step 0.

### A logic item's `race` field (*mine* where marked)

`race: {line, width, cars: [{body, skill, drive_max, brake_max, line_error}]}` as the issue writes it. At check, a
document's item builds `race.table@1` from it (the line's curve@1 sampled every 0.5 m; each car's wheelbase, least wheel
grip and `steer_max` from its vehicle body; the world's gravity; the item's step length) as the item's asset 0, which
the program reads at its `assets_at` after a u32 of its length (*mine*, as separation@1's table). A logic-only piece
(criterion 7, the fixtures) carries the same table in its own memory.

### This suite's pieces

A canvas document played by the replica, as #923's: `worlds.track` holds #251's fixture car as vehicle bodies `c0`,
`c1`, … on level ground at 120 Hz, each with world inputs `c<i>_brake`, `c<i>_drive`, `c<i>_steer` on `{logic: rivals}`
and outputs `c<i>_pos`, `c<i>_yaw`, `c<i>_speed` (reads `track.c<i>.pos`, `.yaw`, `.speed`); `items.line` is #923's
oval line; `items.rivals` is a logic item at 60 Hz that links `race.line`, declares `race`, `fires: {track: [c0_brake,
c0_drive, c0_steer, c1_brake, …]}` and imports `step` from `lib:race.lib@1`. Each step its program (`programs.ts`)
copies each car's reads into `c`, writes `x`, `z`, `yaw` and `v` (the `.speed` read) per car, calls `step` with the
built table, its query and `o` at its write region, and fires each raced car's `drive`, `steer` and `brake` from `o`. A
held car (criterion 3) is fired brake 4,000 N, drive 0 and steer 0; the player's car (criteria 5 and 6) is fired from
the pad as #923's program does, and its reads are written to `ppos`, `pyaw`, `pspeed` for the vehicle form.

The programs' memory is 32 pages: reads at 0, fires at 4,096, writes at 8,192, their own data last from 16,320 (the
query, then in the logic-only piece the table and the cars' states), `assets_at` 262,144 and `s` at 1 MiB. A linked
library's data follows the program's, so it has from there up to 262,144.

### The kind rules and the band (*mine* where marked)

- The playtest extension runs `race.on_course` and `race.ram` on every run of a piece whose logic item declares `race`,
  from the declared line and the bodies' outputs. A failure is in the run's test (`bot <b> run <i>`), its message starts
  with the rule's code and names the car by its body ID (`c3`) and the play's step as `step <k>` (*mine*: the logic
  step its values are indexed by).
- `race.field` sits on the playtest's input as `race: {field: {laps, spread, share}}`; `laps` is *mine*: a car is home
  at the first step its body has gone `laps` line lengths along the line from where it started; a run's gap is the last
  car home's time less the first's. A failing band's message starts `race.field` and names `spread`.
- The arrays these tests read reach the plays through a goal, `arrays_read`, that reads each of `rivals.x`, `z`, `yaw`,
  `v`, `along`, `lane` and `state` at index 0, so the playtest asks the replica for them.

### Planted libraries (*mine*: the names)

Each is in `race.lib@1`'s `planted` and `plants`, and each is a `DEEP_DRIVE_PLANT` name of the `env-plants` replica,
which then links that planted library wherever a piece links `race.line`.

| Name | Criterion | What it does wrong |
|---|---|---|
| `race_ignores_curvature` | 1 | targets the straight's speed everywhere: full drive, never brakes for a bend |
| `race_never_passes` | 2 | never moves its lane offset: behind a slower car it follows at `gap` |
| `race_ignores_cars_ahead` | 3 | reads no other car: drives the line at its target speed through a car ahead |
| `race_ignores_skill` | 4 | targets every car's speed at skill 1, so every car drives alike |
| `race_ignores_catch_up` | 5 | never scales a car's target speed by `catch_up` |
| `race_reports_on_line` | 6 | steers each car toward a point 5 m outside the line, while writing `lane` 0 and `along` as the line's nearest point advanced at the car's speed |

The pack's fixtures must make each fail one of them (criterion 7). Criterion 2's and 5's "fails the fixture" is a
check of a piece linking the planted library as claiming `race.lib@1`: refused `link_refused` naming the interface, a
fixture of it and the library, and carrying `car` (criterion 2) or `lap` (criterion 5) as the fixture's `names` word
for the array that failed (#925).

## Criteria to tests

IDs are `scripts/proof-change.mjs`'s rule over each criterion's text. `twins.json` lists each criterion's planted names.

| # | ID | File (tests) | What it holds |
|---|---|---|---|
| 1 | `#5990.59b147b9` | `ac1-bends` (3) | a lone car at 0.8 and at 0.5 from rest: through each bend's middle third at or under 12.83 and 10.20 m/s by its speed read, best of three laps in [16.5, 20] and [20, 25] s, no rule failure; `race_ignores_curvature`: `race.on_course` naming `c0` and a step in the first bend where the car is off course |
| 2 | `#5990.456a907a` | `ac2-pass` (2) | `c0` at 0.8 20 m behind `c1` at 0.3: `along[0] > along[1]` before `c0` ends lap 2, shapes ≥ 0.5 m apart at every step, no rule failure; `race_never_passes`: never ahead over five laps of `c1`, closing within 2 × gap, and its claim refused naming `car` |
| 3 | `#5990.5dc4725e` | `ac3-stopped-car` (2) | seven cars at 0.8 to 0.5 two abreast with `line_error` 0.5 m and `c7` held on the back straight's middle, 20 runs: no `race.ram`, all pass, each car finishes two laps and reads `passing` or `waiting` within 2 × gap behind `c7`; `race_ignores_cars_ahead`: `race.ram` naming a racing car and a step where it is under 4 m from `c7` |
| 4 | `#5990.0c71cbae` | `ac4-field` (2) | the same seven without `c7`, 20 runs with `race.field {laps: 2, spread: [5, 15], share: [0.8, 1.0]}`: no `race.on_course`, all pass, all home in every run, share in spread ≥ 0.8; `race_ignores_skill`: home within 1 s of each other in every run and a `race.field` failure naming `spread` |
| 5 | `#5990.2fd74d1a` | `ac5-catch-up` (2) | player `c0` driven by #923's driver at `grip_use` 0.5, rival `c1` at 0.8 with `catch_up {lead: 60, ease: 0.25}`: lead within [30, 90] m over the rival's laps 3 to 6 once past 60 m; `race_ignores_catch_up`: lead past 200 m by lap 6, and its claim refused naming `lap` |
| 6 | `#5990.6596178b` | `ac6-bodies` (2) | `race_reports_on_line`: `race.on_course` naming `c0` and a step where its `lane` reads 0 and its body is off course; the driver's recorded track on a lone player car is the same beside `race.line` and beside `race_ignores_curvature` |
| 7 | `#5990.7842d010` | `ac7-hosts-and-pack` (3) | a logic-only piece of eight cars over 120 steps: two native bakes and headless Chrome give the same arrays at every step and full-state hash at every checkpoint, `step` answering 8 and steering and driving; every step's fuel within the largest fixture `fuel` of `race.lib@1`, whose fixtures all pass on `race.line`; `pack_check` admits racelib with its six planted libraries and refuses it, naming `race.lib@1`, with `race.line` as its only planted |

## Tracks and grids

The oval is #923's: the line up x = 0 from z = 0 to 50 (+Z), round the top bend (centre (−20, 50), 20 m), down x = −40,
round the bottom bend; 225.66 m, 8 m wide. On course is within 3.2 m of the line (4 m less half the car's 1.6 m).
Every car starts at rest, heading +Z unless said. Lone: `c0` at (0, 0). Pair: `c0` at (0, 0), `c1` at (0, 20). Seven:
two abreast at x = ∓1.5, rows at z = 40, 32, 24, 16, skills 0.8 to 0.5 by 0.05 from the front. Stopped: the seven and
`c7` at (−40, 25) heading −Z, held. Chase: player `c0` at (1.5, 10), rival `c1` at (−1.5, 10). Laps, `along` from this
suite's side and the lead are measured from the bodies' positions along the oval (`fixtures.ts`), never from the
library's arrays except where a criterion names `along`.

## Readings where the issue leaves a choice

- "20 seeded runs" (criteria 3 and 4): the issue draws `line_error` from the run's seed, "so runs differ". The playtest's
  default `piece_seed: own` gives `init` the document's one seed in every run, so every playtest here sets `piece_seed:
  run`, and both tests hold that no two of the 20 runs drive the same paths: a library that ignores its seed fails them.
  Criterion 3 states no draw, so its seven carry criterion 4's `line_error` 0.5 m and grid.
- "Laps inside #923's band": the best of three laps from rest in 80 s. "Leaves the course in the first bend": the step
  `race.on_course` names lies between 50 m and the bend's end plus 8 m along the line.
- "Follows at gap for five laps": never ahead over the slower car's five laps, closing within 2 × gap.
- "Over laps 3 to 6": the rival's laps, from its start. "Passes 200 m by lap 6": before the rival ends lap 6.
- "In the app and in headless Chrome": the logic module's own bake natively, twice, and the web runner's bake in
  headless Chrome, as #925 and #1255 run theirs; the replica's physics play has no web runner at the base.
- "Eight cars stay within the fixture's fuel ceiling": this suite's eight-car piece's every step within the largest
  `fuel` a `race.lib@1` fixture states.
- "The playtest's driver links no race.lib@1": swapping the library the piece links leaves the driver's track unchanged.

## Not covered

Push (`catch_up.push`) and its grip cap; passing toward the side with more space and its 1.5 m/s cap; `lane` and
`state` beyond the readings above; a piece without a player marked; refusals of a `race` field with more than 16 cars.

## At the base (`BASE-FAILURE.txt`)

See the file: the run and why each test fails.
