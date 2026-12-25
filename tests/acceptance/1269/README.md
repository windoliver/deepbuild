# Acceptance tests for #1269: road traffic, roads@1

Written first, blind, from issue #1269 (scope, fields, kind rules, six acceptance criteria), the design sections it
links and the base commit `658b8cd641`, by a job that never saw an implementation or any other branch, worktree, pull
request or session. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind
redraft of this job (design: Dogfooding). One file a criterion, one or two tests each, and criterion 2's four planted
libraries.

## What was read

- The issue's body, and its design sections: Logic: library interfaces (with its As built paragraphs) and Geometry in
  `docs/canvas-primitives.md`, Library interfaces and Navigation in `docs/technical-design.md`. AGENTS.md, GLOSSARY.md.
- At the base, for call shapes only: `crates/deep-logic` (pieces, regions, `check`, `bake`, `playback`, `judge`,
  `web_plan`, the step meter), `crates/deep-canvas-geo` (the projection), `packages/jobs/import/geo` (`geo.shapes@1`
  lines), and the suites `190`, `416/interfaces`, `981`, `1181`, `1255`, `1362` and `5990`.

The base already imports the lines, links first-party and planted libraries, copies a check-built table to a program's
`assets_at`, runs a piece in the app and in headless Chrome, and meters a step. Nothing at the base names `roads@1`, a
logic item's `roads`, a `roads.*` rule or any planted name below, and a `projection@1` item is refused beside a logic
item in the logic module's calls.

## Run them

```sh
npm ci                                                                  # once, if node_modules is missing
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/1269 --testTimeout=600000 --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/1269/tsconfig.json
```

Each file builds `deep-logic` (#190's helpers) and #416's assembler; `ac4` and `ac6` start headless Chrome (#190's
`inChrome`), and a missing Chrome is `BLOCKED:`. `lane.json` sets the folder alone. Nothing waits on a clock: criterion
6 is fuel times the recorded nanoseconds a fuel unit.

The base run is `INCONCLUSIVE`: no grant came. `BASE-FAILURE.txt` says what was checked without one, and what wasn't.

## The surface

The issue names the interface, the item's fields, the arrays and the seven kind rules, but no library signature, memory
layout, table row or reply. **Everything marked *mine* is this job's invention**, the least the criteria need. The
implementer builds exactly these. What this page leaves open is open: any program that satisfies the issue passes.

### The first-party pack

`{"call": "first_party"}` lists a pack (its name is yours) whose `interfaces` hold `roads@1` with `exports` exactly the
three below, and `plants`, `{name → asset}` as nav.lib@1's, naming the four planted libraries. The pack's `libs` hold
one library with `implements: ["roads@1"]`, the reference. A program links it under its own name and imports it as
`lib:roads@1`.

| export (*mine*), no results | when the program calls it | what it does |
| --- | --- | --- |
| `graph(s: i32, g: i32)` | once, first in `init` | starts the state at `s` from the table at `g`, its streets empty |
| `vehicle(s: i32, lane: i32, before: f64, speed: f64, class: i32)` | in `init`, after `graph`, once a vehicle | puts a vehicle on lane `lane`, its front `before` metres before the lane's end, moving at `speed` m/s. It has entered, though by no counted edge, and takes its turns by the shares as any other |
| `go(s: i32, k: i64, out: i32)` | once a step, k = 0, 1, 2, … | writes the arrays at `out` as they stand at t = k ÷ `step_rate` seconds. At k = 0 no time has passed: placed vehicles are where they were put |

`programs.ts` is the only program: it calls these and nothing else. `ac6` calls `vehicle` 2,080 times in one `init`,
under the item's 10,000,000 fuel. The seed is the `roads` field's; `init`'s own is not used.

### Memory (*mine*)

256 pages (16 MiB) at `budget: {fuel: 10000000, memory: 16}`, `step_rate` 10.

| address | what |
| --- | --- |
| 0 | the read region |
| 4,096 | the program's data, the library's after it, all below 1 MiB |
| 1,048,576 | the write region: `out` |
| 1,572,864 | `assets_at`: asset 0, the table check builds from the `roads` field: its length as u32, then at 1,572,868 (`g`) its bytes, ending below 4 MiB |
| 4,194,304 | `s`, the library's state, up to the end of memory |

The table carries all a library needs, the step rate and the seed included. Its layout and the state's are yours. Check
builds the same table, gives the same answer and applies the same rules whichever library the item links.

The write region is the piece's own layout: the arrays in this order, for M = `max_vehicles`, which is even here. The
issue's `f32`, `u8` and `u32` are the logic module's `f64` and `i32`.

| array | type | at `out` + | holds |
| --- | --- | --- | --- |
| `pos` | vec2 × M | 0 | the middle of the vehicle's body on the projection's plane, metres |
| `heading` | f64 × M | 16M | the way it faces, radians, atan2(y, x) in that plane; its front is half its length from `pos` that way |
| `speed` | f64 × M | 24M | m/s |
| `class` | i32 × M | 32M | its place in `classes`: 0 `car`, 1 `streetcar` |
| `state` | i32 × M | 36M | 0 driving, 1 waiting at a light, 2 queued, 3 dwelling (*mine*) |
| `lane` | i32 × M | 40M | the lane its front is on, as an index into check's `lanes`; inside a junction, a number past that list's end (*mine*) |
| `alive` | bool (4 bytes) × M | 44M | whether the slot holds a vehicle that is on the map |
| `entered` | i32 | 48M | vehicles that have entered since the start, this step's included (*mine*) |
| `left` | i32 | 48M + 8 | vehicles that have left at a boundary, likewise (*mine*) |

A vehicle keeps one slot from when it enters until it leaves, and a slot is not taken again in the step that frees it,
so `entered` − `left` is the number of slots alive at every step. Nothing reads a free slot's other arrays.

### The plane

The piece holds `map`, a `projection@1` item in the geo module's own form (`equirectangular`, center [10, 45], scale
1000), beside the logic item. One unit is one metre, x runs east and **y runs south**. It isn't stepped, and no reply
lists it among the items.

### The item's `roads` field

The issue's fields, with two more: `projection` and `junctions`.

- `projection` (*mine*): the `projection@1` item that places the lines, by its ID in the piece.
- `junctions` (*mine*): `[{id, at: [lon, lat], signals?: true}]`, a row for every end point that two or more lines
  share. The shapes asset carries lines only, so a junction's name and its `signals` tag come this way. An end point of
  one line alone is a boundary.
- `roads`: the lines, named by their key. Their properties are text columns. `lanes` counts both directions of a
  two-way street; `oneway` is `yes`, along the line's points, or `no`; `maxspeed` is in km/h; `turn:lanes` goes from the
  leftmost lane to the rightmost, `|` between lanes and `;` between one lane's turns, and is `''` or no column where a
  street has none. Which turns such a street's lanes allow, and which side traffic drives on, is yours.
- `restrictions`: `[{from, via, to}]`, line, junction, line.
- `plans`: `[{junction, phases: [{movements: [[from, to], …], green, amber, all_red}]}]` (*mine*), times in seconds. The
  first phase's green starts at t = 0; the phases follow in order and repeat. A light is green for t in [start, start +
  `green`), then amber, then red for everyone for `all_red`.
- `counts`: `[{edge, from, count}]` (*mine*): in the 15 minutes from `from` seconds on, cars (class `car`) enter by the
  line `edge` at seeded Poisson times, at the rate of `count` in those 15 minutes.
- `shares`: `[{junction, from, to, share}]` (*mine*): of the cars that reach the junction by `from`, the part that
  leaves it by `to`. An approach's shares add up to 1. No row turns back onto its own street.
- `transit`: `{tracks, stops: [{id, track, at: [lon, lat], dwell}], headway}` (*mine* the rows): `track` is a line of the
  tracks asset, whose points run along streets from junction to junction. A vehicle of the class `streetcar` enters it
  every `headway` seconds and follows its points in order, in the streets' own lanes. A stop is at the track's point
  nearest `at`; a streetcar stands there for `dwell` seconds, in state 3. Its front may be at that point or its middle:
  the tests look for its middle within 15.5 m.
- `classes`, `seed`, `stuck_s` and `max_vehicles` are the issue's. These tests give `length` and `v0_scale` and leave
  `T`, `a`, `b`, `s0`, `stuck_s` and, in `ac6`, `max_vehicles` at the issue's defaults.

### What `check` answers (*mine*)

`items.<id>.roads` is `{lanes, signals}`.

- `lanes`: `[{line, to, start: [x, y], end: [x, y]}]`, one row a driving lane, all straight here. A row's index is the
  number `lane` and `vehicle` use. `to` is the junction the lane leads to, or null when it leads off the map. `start`
  and `end` are its middle line's ends on the plane, in its direction of travel. A lane that leads to a junction ends at
  its stop line; one that leaves a junction starts where the junction ends.
- `signals`: `[{junction, certainty, phases}]`, one row a signalled junction, `phases` in the form of `plans`. A
  junction with no plan has `certainty: "inferred"` (#1216's word) and the two phases it runs; one with a plan doesn't
  say `inferred`.

### What `judge` answers

An item with `roads` gets the issue's seven rules, each `{verdict, steps, fails}` as the module's other rules:
`verdict` is `PASS` or `FAIL`, `steps` how many steps the rule judged, which is all of the call's, and `fails` the first
failures by step, `[]` on a pass.

A fail of `roads.red`, `roads.lanes`, `roads.conserve` or `roads.dwell` holds at least `{vehicle, step}` (*mine*): the
vehicle's slot, and the first step whose arrays show the fault. For `red` the front is past the stop line at that step
and wasn't at the one before. For `lanes` the vehicle faces or has moved against its lane. For `conserve` its slot is
no longer `alive`, and `left` hasn't counted it. For `dwell` it has gone on from the stop too soon, or passed it.

`roads.counts` also holds `edges: [{edge, given, counted}]` (*mine*), a row for each edge in `counts`: the cars its rows
give over the run's time, added up, and the cars that entered by it. Streetcars are in neither number, though they enter
by a counted edge too. GEH is √(2(m − c)² ÷ (m + c)) on hourly volumes; the runs these tests judge by it last exactly an
hour.

### The planted libraries

Each is the reference library with one thing wrong, named in `plants` (names *mine*).

| name | what is wrong | the rule it fails |
| --- | --- | --- |
| `roads_ignores_red` | no vehicle stops for a light | `roads.red` |
| `roads_drives_backwards` | a vehicle drives along a one-way street's lane against its direction | `roads.lanes` |
| `roads_drops_vehicle` | a vehicle disappears in a junction, and `left` doesn't count it | `roads.conserve` |
| `roads_no_dwell` | no streetcar dwells at a stop | `roads.dwell` |

Each shows its fault within the first 15 minutes of the crossing below, on its one-way `south` or `north` for the
second, and doesn't trap. The suite links one as `<name>@1` from an installed pack, imported as `lib:<name>`. An
installed library needs a fixture of its own: an empty crossing for one step, `entered` 0 and `left` 0, which each
planted library passes.

## Criteria to tests

| criterion | test | what decides it |
| --- | --- | --- |
| 1 `#1269.6aba5341` | `ac1-grid`, 1 | the six rules pass at all 36,000 steps; every tenth second the arrays agree: nobody overlaps on a lane, none is lost, and a streetcar is seen dwelling at each of the six stops |
| 1 `#1269.6aba5341` | `ac1-grid`, 2 | `roads.counts` passes, its 16 edges carry the hour's given counts, and each is within GEH 5 by the test's own arithmetic |
| 2 `#1269.a5ef0918` | `ac2-plants`, 4 | each planted library fails its rule, and the arrays at the step it names show that vehicle doing it; the reference passes all six rules on the same run |
| 3 `#1269.2ad126d2` | `ac3-light`, 1 | from 50 km/h, 120 m off, under a light that is red throughout: never past the line, at rest 0 to 0.5 m before it, state 1 |
| 3 `#1269.2ad126d2` | `ac3-light`, 2 | 50 m off at 50 km/h when the light turns amber, where stopping at 1.5 m/s² takes 64 m: over the line in amber, its rear out of the junction by the end of all-red, `roads.red` passing |
| 4 `#1269.fdab4251` | `ac4-hosts` | two processes of the app and two runs in headless Chrome give one hash at each of 1,500 steps; another seed gives others |
| 5 `#1269.3ae607c2` | `ac5-demand`, 1 | 900 and 1,080 vehicles an hour at one entry: `roads.counts` passes on both, and the second count is within GEH 5 of 1.2 times the first |
| 5 `#1269.3ae607c2` | `ac5-demand`, 2 | the plan-less junction is listed `inferred` with one phase an approach axis, and every vehicle that crosses a stop line in four minutes does so in its own axis' green or amber |
| 6 `#1269.e466773a` | `ac6-budget` | the busiest step's fuel, in the app and in Chrome, times `about`'s recorded ns a fuel unit: at most 2 ms and 4 ms, with 2,000 vehicles or more on the map |

## The scenes (`scenes.ts`)

- **grid** (criterion 1): 6 × 4 blocks of 160 m, 35 junctions `j<column>_<row>`, 12 of them signalled (columns 1 to 4,
  rows 1 to 3) with two phases of 30 s green, 4 s amber, 2 s all-red. Streets have one lane a direction, but for column
  2, one-way north, and column 3, one-way south, with two. 16 counted entries, 2,320 cars an hour in four unequal
  quarters. The left turn from `h0_1` onto `v1_1` at `j1_1` is removed. A streetcar line runs east along row 2, six
  stops in mid-block, 20 s each, one streetcar every 10 minutes. The busiest signalled approach takes about a quarter of
  what its green passes, so a program that follows the issue has room to meet every rule.
- **crossing** (criteria 2, 4, 5): two-way `west` and `east`, one-way `south` in and `north` out with three lanes, 300 m
  each, meeting at the signalled `cross`; streetcars along `west` and `east` with a stop on each.
- **approach** (criterion 3, and the planted libraries' own fixture): the same crossing with nobody on it.
- **fleet** (criterion 6): 40 one-way lanes that lead to ten plan-less lights, 52 cars placed on each, 24 m apart.

## What these tests leave out

No criterion names them, so nothing here holds them: check's refusals (a junction an in-lane can't leave, a boundary no
route reaches), right of way where there is no light, lane changes beyond what the rules see, a `timetable`, and how
wide a body is.
