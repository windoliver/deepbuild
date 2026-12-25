# #6007: `team@1`, the team form, the playmaker and `team.calls`

Written blind from the issue, the design sections it links and base commit `82944da9d0`, before any implementation existed.

## What was read

Issue #6007 and the design sections it names, printed by `node scripts/design-section.mjs --issue 6007`. On the base commit: the suites `6004/` (a pack, its library, layout and judge rules), `1805/` (planted libraries, three hosts), `5992/` and `922/` (a play form, a bot, bands, planted replicas), with the helpers they import from `190/`, `184/`, `273/`, `416/` and `556/`; `packages/checks/playtest/` (`iface.ts`, `bots.ts`, `band.ts`, `run.ts`), and in `crates/deep-logic/src/` `play.rs`, `pilot.rs`, `story.rs`, `first_party.rs` and `module.rs`. No other branch, worktree, pull request, plan or session was opened.

## What the base already does

- `deep-logic` lists first-party packs, links a program to a library, bakes, restores from checkpoints, plans a web run and judges `story.reach` over a bot's runs. It has no pack named `team` and no `team.calls`.
- The playtest reads the grid, space, side, vehicle and craft forms and holds bands by the Wilson interval. It has no team form and knows no `playmaker`.
- The gallery holds no `team_01_match`.

So by reading, criteria 1 to 5 fail on the base at the missing pack, 6 and 7 at the missing match, and 7's refusal at a message that doesn't name the playmaker.

That has not been seen: the one try at a base run (`ac5-referee.test.ts`, Dec 25) got no build grant in its 15 minutes, so there is no `BASE-FAILURE.txt`. For the same reason the driver program in `programs.ts` has been read and type-checked but never assembled.

## Criteria and tests

| Criterion | File | What proves it | Its planted twin |
|---|---|---|---|
| 1 `#6007.1822e2d2` | `ac1-shape.test.ts` | all 22 targets for 1,000 seeded ball positions, each side in each phase, against the closed form within 1e-9 m | `team_keeps_attack_homes`: only defending targets are off, the first naming the slot and the position |
| 1 | `ac1-hosts.test.ts` | every step and full-state hash of 5,400 steps with all six exports called, straight and restored from each of 10 checkpoints: macOS arm64 with headless Chrome in one test, Linux x86_64 in another | |
| 2 `#6007.3f712e5f` | `ac2-mark.test.ts` | the total on 100 seeded 10 against 10 layouts against the least over every assignment within 1e-6 m, and the marks written walk that total | `team_marks_greedy` exceeds it, naming the layout and both totals |
| 3 `#6007.6ddf1137` | `ac3-paths.test.ts` | the open or closed of every pass on 1,000 seeded layouts against a reference that samples the path every 1 cm | `team_tests_distance` calls a closed path open, naming the layout and the receiver |
| 4 `#6007.7de9150c` | `ac4-contest.test.ts` | 16 contests of two units at one arrival time, and the same 16 one step later | `team_draws_by_step` changes a winner, naming the contest |
| 5 `#6007.41399130` | `ac5-referee.test.ts` | the step, code and side of each call at a touchline, on two through passes and over a goal line | `team_tests_centre` names the step, `team_offside_at_reception` the pass |
| 6 `#6007.b2e13cb6` | `ac6-calls.test.ts` | 20 matches the replica plays, each step's reported call against this suite's own f64 reference, then `team.calls` on the same runs | the match with `post` = 1: `team.calls` fails with exactly the runs, steps and calls the reference finds |
| 7 `#6007.0bc3d681` | `ac7-playmaker.test.ts` | the playtest's band `win` [0.3, 0.7] and a loss among the first 20; all 20 won against `stands` = 1; the refusal on six other forms | the replica `playmaker-never-plays` wins none and fails the band, naming it |

`rules.ts` writes and reads `team.rules@1` and holds the 4-3-3 table, `reference.ts` the formulas and the referee in f64, `layouts.ts` the seeded layouts, `scripts.ts` the scripted steps, `programs.ts` the one driver program, `helpers.ts` the pack and the runs, `match.ts` the match, its interface and its variants.

**What the seeded cases hold**, by this suite's own reference run in plain Node: the greedy assignment is longer than the least on 98 of the 100 layouts. The 1,000 pass layouts hold 3,732 open and 6,268 closed paths, 5,404 of the closed ones with no opponent within a control radius, after 408 layouts were drawn again for a path too near the boundary. The closed form's band holds 3,165 of the 22,000 targets on side 1 and the pitch's edge 812. Each script, played through a sketch of the possession rules, gives the calls and winners its test expects.

A missing Linux container or browser fails its test as `BLOCKED:`. Criteria 6 and 7 need macOS, where the replica runs.

## Run

```sh
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_TARGET_DIR=target CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs build --wait 120 -- \
  sh scripts/lease node node_modules/vitest/vitest.mjs run --root tests/acceptance/6007 --no-file-parallelism --testTimeout=600000
```

It builds `deep-logic` and `deep-drive`, so it runs under a build grant, alone (`lane.json`). `twins.json` names the planted replica; the planted libraries are in the pack.

## The surface

The issue names the pack, the interface, the library, the layouts, the check, the form and the bot. This section fixes what it leaves open. Every number is little-endian, every length is in metres, every time in seconds, every angle in degrees. A side is `1` or `2`. A **unit** is an index from 0: with `n = per_side`, units `0 … n − 1` are side 1's slots 0 to n − 1 and units `n … 2n − 1` are side 2's. "The lower unit" is the lower index.

### The pitch

The library's plane has `x` along the pitch and `y` across it, with the origin at the centre: `|x| ≤ L ÷ 2`, `|y| ≤ W ÷ 2` for `pitch: [L, W]`. `z` is the height of the ball's centre. Side 1 attacks `+x` and side 2 attacks `−x` for the whole match; the sides never change ends. A piece's world is y-up: a published `[x, y, z]` is the library's `(x, z)` at height `y`.

### The pack

`first_party` lists `team`, version `1.0.0`, origin `first_party`, in the shape every first-party pack's entry has:

| Key | Value |
|---|---|
| `interfaces["team.lib@1"]` | `{exports, layout: "team.state@1", planted, plants, …}`, so a program links `lib:team.lib@1.<export>` |
| `libs["team.ref@1.0.0"]` | the reference library, `implements: ["team.lib@1"]` |
| `libs["<plant>@1.0.0"]`, and `plants.<plant>` in the interface | the six planted libraries below, each linked as `lib:<plant>.<export>` |
| `layouts["team.rules@1"]` | `{validator, max_bytes: 1024, twins: [asset ID], doc}` |

`team.rules@1` is also a first-party data layout, so `deep-show run`'s `validate` answers for it. `deep_kinds` lists `team.lib@1` under `lib.interface@1`, `team.rules@1` under `data.layout@1`, and `team.calls` under `check.kind.doc@1`.

### The exports

Every parameter and every result is `i32`. The issue's five libraries are the five exports of its names, beside `team.init`; the dot is part of the export's name, as `side.move`'s is. Every address is a multiple of 8.

| Export | What it does |
|---|---|
| `team.init(s, g, rate) → i32` | Starts the state at `s` from the rules at `g`, keeping the 8 seed bytes at `s + 8`. 0, or −1 for rules that aren't `TMR1` version 1 or a `rate < 1`, and then nothing changes |
| `team.shape(s, side, phase, b, out) → i32` | Writes the side's targets to `out`, slot by slot, two f64 each (`x`, `y`). `phase` is 0 attack, 1 defend. Returns `per_side` |
| `team.mark(s, u, side, b, out) → i32` | Marks the other side's units with `side`'s and picks the presser: `team.marks` at `out`. Returns the presser, −1 with no live unit on `side` |
| `team.choose(s, u, unit, out) → i32` | Tests and scores `unit`'s passes and its shot: `team.choice` at `out`. Returns the choice |
| `team.ball(s, u, b, e, k) → i32` | Takes step `k`'s two events, then settles possession. Returns the holder, −1 when the ball is loose |
| `team.referee(s, u, b, e, k) → i32` | Judges step `k`. Returns the call's code, 0 for none |

A program calls `team.ball` once a step and then `team.referee` once with the same arguments. The other three change nothing in the state and may be called at any time.

**What they read.**

| Record | Bytes | Fields |
|---|---|---|
| `u`: one row a unit, `2 × per_side` rows | 40 | `f64 x` at 0, `f64 y` at 8, `f64 facing` at 16 (degrees from `+x` toward `+y`), `i32 side` at 24 (1 or 2), `i32 alive` at 28 (1 or 0), 8 reserved bytes |
| `b`: the ball | 48 | `f64 x, y, z` at 0, its centre; `f64 vx, vy, vz` at 24, in m/s |
| `e`: two events, taken in order | 2 × 16 | `i32 kind` at 0, `i32 unit` at 4, `i32 other` at 8, `i32` reserved at 12 |

An event's kinds: 0 none; 1 **pass** (`other` the unit it is meant for, or −1); 2 **shot**; 3 **touch**, a ball that comes off `unit` without control; 4 **tackle**, by `unit` on `other`; 5 **restart**, `unit` puts the dead ball back in play.

**What they write.**

| Record | Bytes | Fields |
|---|---|---|
| `team.marks` | 104 | `f64 total` at 0; `i32 presser` at 8; `i32 count` at 12, the pairs; 22 × `i32 mark` at 16: the unit each unit marks, −1 for none |
| `team.choice` | 280 | `i32 best` at 0; `i32 shot_open` at 4; `f64 shot_score` at 8; 22 × `i32 open` at 16: 1 open, 0 closed, −1 for a unit that isn't a receiver; 22 × `f64 score` at 104, 0 unless open |

### The formulas

**Shape.** `σ` is 1 for side 1 and −1 for side 2. Slot `i` of a side in a phase, with the ball at `B`:

```text
t      = home[phase] + pull ∘ (σ B)          (∘ is by component; the pitch's centre is the origin)
t      = min(max(t, band.min), band.max)
t      = min(max(t, −[L, W] ÷ 2), [L, W] ÷ 2)
target = σ t
```

The table is written as side 1 plays it, so side 2's target for a ball at `B` is the negative of side 1's for a ball at `−B`: a half turn about the centre, never a mirror in one axis.

**Arrival time** of a unit at `P` facing `φ` to a point `Q`:

```text
T(P, φ, Q) = |Q − P| ÷ top + |wrap(bearing − φ)| ÷ turn,   bearing = atan2(Qy − Py, Qx − Px) in degrees
```

`wrap` brings an angle into (−180, 180]. `T` is 0 when `Q = P`.

**Marking.** The live units of `side` and the live units of the other side are paired so that the sum of the straight-line distances between pairs is least over every assignment; the smaller count is all paired, and the rest mark −1. Any assignment of the least sum is right. `total` is that sum. The presser is `side`'s live unit of least arrival time to the ball, ties to the lower unit. The presser has its pair too, and the piece decides which it obeys.

**A path is open** when, for every live opponent `o` and every point `X` of the closed segment from the passer's position to the receiver's, both as they stand now:

```text
T(o, X) + reaction > |X − passer| ÷ pass
```

*Every point* is the whole segment, not a sample of it. The suite's reference samples it every 1 cm with both ends, so it can miss by what the margin `T + reaction − t` can do in half a centimetre: `h ÷ top + h ÷ pass + (h ÷ ρ in degrees) ÷ turn` with `h = 5 mm` and `ρ` the nearest opponent's distance to the segment. A layout with a path whose least margin is within twice that of 0, or with an opponent closer than 0.25 m to a path, is drawn again before the suite uses it. So an exact solution and any search that finds the least margin to a millisecond agree with the reference on every layout used.

**Scores** are minus the seconds until the ball is at the goal, by the table's own speeds, with `G` the centre of the goal line the side attacks:

```text
pass to r: −(|r − passer| ÷ pass + |G − r| ÷ top)        shot: −|G − passer| ÷ pass
```

Receivers are the passer's live teammates. A shot is tested as a pass to `G`. `best` is the open receiver of the highest score, ties to the lower unit; −2 when the shot is open and scores at least as high; −1 when nothing is open.

**Possession.** `team.ball(s, u, b, e, k)` does these in order:

1. While the ball is dead, only a restart counts: by a live unit of the side it was given to, it makes that unit the holder and the last to touch, and the ball live. Everything else is ignored, and the ball stays loose.
2. A pass or a shot by the holder lets go of the ball; by any other unit it is ignored. A touch by any live unit lets go of it too. Each makes its unit the last to touch.
3. A tackle on the holder makes the tackler the holder and the last to touch. A tackle on any other unit is a foul and moves nothing.
4. A ball still loose goes to a unit that **reaches** it: alive, not the unit that let go of it at this step, with the ball's centre at most `control.radius` from it in the plane, while the ball's speed (all three components) is below `control.speed`. The holder is the last to touch.

When several units reach it at one step, the least arrival time to the ball takes it. Units within 1e-9 s of the least are drawn for: sorted by index, the one at `hash(seed, number) mod count`. `number` counts **contests**, a loose ball that two or more units reach at one step, from 0 and whether or not the arrival times settle it. The hash is the library's own, of those two numbers alone: never the step, the positions or the units.

**The referee.** `r` is the ball's radius. The ball is **past** a line when its centre is more than `r` beyond it, so the whole ball is over. The crossing point is on the straight line between the ball's recorded centres at `k − 1` and `k`, where the centre is `r` beyond the line; when the ball was already past at `k − 1`, it is the centre at `k`. While the ball is dead there is no call but the period's. One step makes at most one call, the first that holds:

| Code | Call | When | Given to, at |
|---|---|---|---|
| 7 | period | `k = round(rate × (periods[0] + … + periods[p]))` for the running period `p` | side 1 before an even period, side 2 before an odd one (from 0), at the centre; after the last period nobody, and no restart counts |
| 6 | foul | a tackle at this step on a unit without the ball | the tackled unit's side, at that unit's position |
| 5 | offside | a flagged unit becomes the holder or touches the ball, before any unit that isn't flagged does | the other side, at the flagged unit's position when the pass was played |
| 1 | goal | past a goal line, with the crossing point's `\|y\| + r < goal.width ÷ 2` and `z + r < goal.height` | the side that defends that goal, at the centre. The attacking side's score rises by 1, whoever touched it last |
| 3 | corner | past a goal line otherwise, last touched by the side that defends it | the attacking side, at that corner: the goal line and the touchline on the crossing point's side |
| 4 | goal kick | past a goal line otherwise, last touched by the side that attacks it | the defending side, at `goal.width` inside the goal line, `y = 0` |
| 2 | throw-in | past a touchline | the side that didn't touch it last, at the crossing point's `x` on that touchline |

A ball past a goal line and a touchline at one step is judged at the line it crossed first, the goal line on a tie. Each call makes the ball dead and loose until a restart. The ball starts dead, given to side 1 at the centre.

**Offside** is judged at the step a pass is played, when the table says so, from that step's positions and never later. With `x' = σ x` for the passer's side, a live teammate of the passer is flagged when its `x'` is greater than all three of the second greatest `x'` among live opponents, the ball's `x'`, and 0. A receiver level with any of them isn't flagged. With fewer than two live opponents only the other two count. The first pass or shot after a throw-in, a corner or a goal kick flags nobody. The flags go when a unit that isn't flagged holds or touches the ball, at the next pass, shot or restart, and at any call. The call comes at the step the flagged unit has the ball, and names the pass by the step it was played.

### `team.rules@1`

144 bytes, then `per_side` slots of 80 bytes: `144 + 80 × per_side`, at most 1,024.

| Offset | Type | Field |
|---|---|---|
| 0 | 4 bytes | `TMR1` |
| 4 | u32 | version, 1 |
| 8 | u32 | `per_side`, 1 to 11 |
| 12 | u32 | `offside`, 0 or 1 |
| 16 | u32 | how many `periods`, 1 to 4 |
| 20 | u32 | reserved, 0 |
| 24, 32 | f64 | `pitch[0]`, `pitch[1]` |
| 40, 48 | f64 | `goal.width`, `goal.height` |
| 56 | f64 | `ball.radius` |
| 64, 72, 80, 88 | f64 | `speeds.top`, `speeds.turn`, `speeds.pass`, `speeds.reaction` |
| 96, 104 | f64 | `speeds.control.radius`, `speeds.control.speed` |
| 112 | 4 × f64 | `periods`, unused ones 0 |
| 144 + 80 i | 10 × f64 | `slots[i]`: `home.attack` x, y at 0; `home.defend` x, y at 16; `pull` x, y at 32; `band` min x, min y, max x, max y at 48 |

The validator refuses with `code: "layout_refused"` and the offset and field of the first fault in the order below:

| Fault | `offset` | `field` |
|---|---|---|
| not `TMR1`; a version other than 1 | 0; 4 | `magic`; `version` |
| `per_side`, `offside` or the period count out of its range | 8; 12; 16 | `per_side`; `offside`; `periods` |
| a length other than `144 + 80 × per_side` | the shorter of the two lengths | `slots` |
| an f64 of offsets 24 to 104 that isn't finite and above 0 (`speeds.reaction` may be 0) | its own | its name above |
| `goal.width ≥ pitch[1]` | 40 | `goal.width` |
| a used period not finite and above 0, or an unused one not 0 | 112 + 8 j | `periods[j]` |
| a home outside the pitch; a pull outside 0 to 1; a band whose min is above its max | the number's own | `slots[i].home.attack[j]`, `slots[i].home.defend[j]`, `slots[i].pull[j]`, `slots[i].band` |

### `team.state@1`

The library may use up to 65,536 bytes from `s`. The state holds no address and nothing that depends on the host: `team.init` copies the rules into it, and an index or an offset from `s` stands where a pointer would. Bytes the library doesn't use stay 0. The first 128 are fixed:

| Offset | Type | Field |
|---|---|---|
| 0 | 4 bytes | `TMS1` |
| 4 | i32 | rate |
| 8 | i64 | the run's seed, written by the program before `team.init` |
| 16 | i32 | the step last given to `team.ball`, −1 before |
| 20 | i32 | `holder`, −1 when loose |
| 24 | i32 | `last_touch`, −1 before any |
| 28 | i32 | `contests`, counted so far |
| 32 | i32 | `dead`, 1 or 0 |
| 36 | i32 | `call`: what the last `team.referee` returned |
| 40 | i32 | `called`: the step of the last call, −1 before any |
| 44 | i32 | `code`: the last call's code, 0 before any |
| 48 | i32 | `by`: the last call's unit: the flagged receiver, the tackler, else the last to touch; −1 at a period |
| 52 | i32 | `pass_step`: the step the last pass was played, −1 before any |
| 56 | i32 | `passer`, −1 before any |
| 60 | u32 | `flagged`, bit `i` for unit `i` |
| 64 | i32 | `to`: the side the dead ball is given to, 0 for nobody |
| 68 | i32 | `period`, from 0; the count of periods after the last |
| 72 | 2 × i32 | `score`, side 1's then side 2's |
| 80 | 2 × i32 | `phase`, side 1's then side 2's: 0 attack for the side that touched the ball last, 1 defend otherwise and for both before any touch |
| 88 | 2 × f64 | `at`: where the dead ball is given, x and y |
| 104 | 3 × f64 | the ball's centre at the step last given to `team.referee` |

### The planted libraries

Each is `team.ref` with one fault, and exports the same six functions.

| Plant | Fault |
|---|---|
| `team_keeps_attack_homes` | `team.shape` reads `home.attack` in both phases |
| `team_marks_greedy` | `team.mark` gives each live unit, in index order, the nearest opponent nobody marks yet |
| `team_tests_distance` | a path is open when every live opponent is farther from it than `control.radius` |
| `team_draws_by_step` | draws a contest by `hash(seed, k)` |
| `team_tests_centre` | the ball is past a line when its centre is |
| `team_offside_at_reception` | flags by the positions of the step a teammate of the passer takes the pass, not of the step it was played |

### What a piece declares, and `team.calls`

A logic item names its table and its arrays in `params.team`, as `params.story` names its graphs. Each name is one of the item's own `writes`:

```json
{"rules": 0, "pos": "pos", "side": "side", "alive": "alive", "ball": "ball", "holder": "holder", "event": "event", "call": "call"}
```

| Name | Type | Holds, at the end of each step |
|---|---|---|
| `rules` | | the index of the table in the item's own `assets` |
| `pos` | vec3 × 2n | each unit's `[x, height, y]` |
| `side`, `alive` | i32 × 2n | |
| `ball` | vec3 | the ball's centre, `[x, height, y]` |
| `holder` | i32 | what `team.ball` returned at this step, before a call at the same step makes the ball loose |
| `event` | i32 × 8 | the step's two events, as `team.ball` took them |
| `call` | i32 | the code called at this step, 0 at every other |

`team.calls` is a rule of `deep-logic`'s existing `judge` call, as `story.reach` is: `"rules": {"team.calls": {"runs": 20, "seed": 7, "play": {}, "bot": {}}}`, with `runs`, `seed`, `play` and `bot` read as `story.reach` reads them, and `track` played when there is no `bot`. It recomputes each step's call in f64 from those arrays, the table and the item's step rate by the rules above, and never links or calls a library. The last to touch comes from `event` and `holder`; possession itself isn't judged.

`items.<id>.rules["team.calls"]` is `{"verdict": "PASS" | "FAIL", "runs", "fails": […]}`. `fails` has at most one entry a run, the first step whose reported call isn't the recomputed one: `{"run", "step", "call": <the piece's code>, "expected": <the recomputed code>}`, with `"pass": <the step it was played>` when either is 5. An item with no `params.team`, or with a name it doesn't write, is `BLOCKED`, never `PASS`.

### The team form

`game.play@1` takes `team` in place of `grid`, `space`, `side`, `vehicle` or `craft`, on the canvas only:

| Field | Value |
|---|---|
| `units.pos`, `units.side`, `units.alive` | a vec3 a unit in metres, y up; an i32 a unit, 1 or 2; an i32 a unit |
| `controlled` | i32 × 2: the unit side 1's player moves, then side 2's |
| `ball.pos`, `ball.vel`, `ball.holder` | a vec3; a vec3 in m/s; an i32, −1 when loose |
| `pitch` | `{min, max}`, both corners in metres, y up |
| `goals` | `{"1": box, "2": box}`: the goal **that side defends**, from its goal line outward, between its posts, up to its bar |
| `score`, `call` | i32 × 2, side 1's then side 2's; an i32 |
| `move` | an action whose args is `stick`: full tilt is 64, x toward world `+x` and y toward world `+z`, never in the unit's own frame |
| `pass` | an action whose args is `row`: `a` the unit to pass to, `b` 0; one row a teammate, listed while the controlled unit holds the ball |
| `shoot` | an action whose args is `point`, a new kind: listed as one row with `a` and `b` 0 while the controlled unit holds the ball, and given as a press and a release of its point control at a `ground: [x, 0, z]` in metres |
| `tackle`, `switch` | actions with args `none`. The piece's `switch` gives `controlled` to the side's live unit nearest the ball |

Refused before any run, each with `play.missing` naming the name: `units.pos`, `ball.pos` or `ball.vel` not a vec3 array; `controlled` or `score` not two i32; `units.side`, `units.alive`, `ball.holder` or `call` not i32; a missing `pitch`, `goals["1"]` or `goals["2"]`; an action the interface doesn't declare. An interface that declares `team` beside another board form fails `play.missing`, naming both. A team form on a game project is refused, naming the form.

### The playmaker

`{playmaker: {side, reaction: 0.25, pass_error: 3, shot_range: 25, max_turn: 30}}` runs in the replica's play beside the piece, as the walker does. `side` is 1 or 2 and names which of `controlled` it is, and the piece lists that side's rows. It is refused with `bad_input`, naming the field, for a `side` other than 1 or 2 or a negative number.

- With the ball: it shoots when the goal it attacks is within `shot_range` and its own test finds the line clear; else it passes to the open teammate nearest that goal, when one is nearer than itself; else it moves toward the goal.
- Without it: it takes `switch` when another live teammate has the least arrival time to the ball, else it moves to the ball, and takes `tackle` when the piece lists it.
- The form publishes no speeds and no headings, so its arrival time is the distance at one speed for all.
- `reaction` is the seconds, counted in steps, between a change of holder and its first act on it. `max_turn` is the most its move stick's direction turns in a step.
- Its `n`-th pass or shot, from 0, draws an error of at most `pass_error` either way by hash(the run's seed, `n`), never the step. It turns the shot's point about the ball. A pass is a row and carries no angle, so its error turns the path the playmaker tests.
- It acts only through listed rows, reads only the form's names, and links nothing.

On any other form it is refused before any run: `the playmaker bot plays the team form of the play interface, and this one declares the grid form`, and so for `the space form`, `the side form`, `the vehicle form`, `the craft form` and `no board form`. Every other first-party bot on a team form is refused the same way, naming itself and `the team form`.

Planted replica (`DEEP_DRIVE_PLANT`): `playmaker-never-plays`, which never takes a pass row or a shoot row.

### The match

The match ships as an example beside the others: `crates/deep-show/gallery/team_01_match.json`, with every asset of its logic item that isn't a library of the `team` pack in a file of that folder whose name starts with `team_01_match`. It is one `logic@1` item, `match`, with no world: the ball and the 22 bodies are its own arithmetic. Other items only draw it. It links `team.ref`, at 60 steps a second, eleven a side, with `periods` of 90 and 90 s, so a match lasts 180 s.

`match` declares `params.team` as above, and writes those arrays under those names, beside `ball_vel` (vec3), `controlled` (i32 × 2), `score` (i32 × 2), `over` (i32, 1 from the last period's call on), `rows` (i32 × 3 a row) and `count` (i32). Its item's `assets` are the table, at index 0, and at index 1 the **fixture**, 8 bytes: `i32 stands`, `i32 post`, both 0 as shipped. A test plants a variant by giving other bytes there:

| Bytes | The variant |
|---|---|
| `stands` = 1 | side 2 stands still: no unit of side 2 moves, passes, shoots, tackles or switches. It still takes the restarts it is given, by the unit the piece puts there, which then stands with the ball |
| `post` = 1 | a ball past a goal line within 2 m outside a post, under the bar, is called a goal (code 1), scored and restarted as one, off the outside of the post |

Its seed is the run's. As shipped, side 2 is the fixture's own: it keeps shape, marks, presses, passes and shoots through `team.ref`. Its controls are side 1's, and its interface is this one, with `pitch` and `goals` read from its table:

```json
{"team": {"units": {"pos": "match.pos", "side": "match.side", "alive": "match.alive"}, "controlled": "match.controlled",
          "ball": {"pos": "match.ball", "vel": "match.ball_vel", "holder": "match.holder"},
          "pitch": {"min": [-52.5, 0, -34], "max": [52.5, 10, 34]},
          "goals": {"1": {"min": [-54.5, 0, -3.66], "max": [-52.5, 2.44, 3.66]}, "2": {"min": [52.5, 0, -3.66], "max": [54.5, 2.44, 3.66]}},
          "score": "match.score", "call": "match.call", "move": "move", "pass": "pass", "shoot": "shoot", "tackle": "tackle", "switch": "switch"},
 "actions": {"move": {"control": "pad", "action": "left", "args": "stick"}, "pass": {"control": "to", "args": "row"},
             "shoot": {"control": "aim", "args": "point"}, "tackle": {"control": "pad", "action": "tackle", "args": "none"},
             "switch": {"control": "pad", "action": "switch", "args": "none"}},
 "legal": {"rows": "match.rows", "count": "match.count"},
 "values": {"over": "match.over"}}
```

`pad` is an actions control, `to` a slider from 0 to 21 whose value is the unit, and `aim` a point control on the ground.

### Changes to this section

Added after it was first saved, while the tests were written:

- **Fuel:** the suite's own pieces give an item 10,000,000 fuel a step, and `ac1-hosts` calls all six exports in one step, `team.choose` for 10 receivers and 11 opponents among them.
- `holder`, as `params.team` and the form's `ball.holder` name it, is what `team.ball` returned: the step of an offside call shows the flagged receiver holding the ball.
- `ρ` in the path's margin is the nearest opponent's distance, and the sentence on the presser is reworded.
