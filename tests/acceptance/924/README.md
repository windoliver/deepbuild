# Acceptance tests for #924: moving platforms, ride links the walker waits for, and nav.reach through them

Written first, blind, from issue #924 (its opening paragraph, Scope, seven acceptance criteria and Proof), its Oracle
page, the design sections it links and the base commit `5e6b5d89b8` (main, holding #182, #191, #271, #273 and #522), by
a job that never saw an implementation; none existed, and no other worktree, branch, pull request or comment was read.
The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job
(design: Dogfooding). Lean: one file per criterion, two to four tests each.

## What was read

- The issue, live (`gh issue view 924 --repo windoliver/deepbuild`), and its Oracle page
  (`doneright/oracles/issues/924.md`, DeepBuildAI/deepbuild, branch `doneright`): no upstream test checks any of the
  seven criteria, so each is held to this suite's fixtures and the planted programs below.
- `node scripts/design-section.mjs --issue 924 --all`: Character body; The physics module; Navigation; Body `body@1`:
  character; Asset job: navigate; Check input: `nav.reach`; Check input: playtest. AGENTS.md, GLOSSARY.md.
- At the base, for call shapes only: the suites `182` (README, helpers, ac3, ac4, ac5), `271` (README, helpers, graph,
  level, ac05, ac06), `273` (README, helpers, fixtures, programs, ac02, ac09), `183` (helpers), `2293` and `1918`
  (a kinematic body following a scene's channel), `4291` and `522` (twins.json); `crates/deep-physics-rapier`
  (`runner.rs`'s `subject` and `Run::new`, `runner/walk.rs`'s planted names, `scene.rs`, `follow.rs`),
  `crates/deep-canvas-physics/src/doc.rs` (body kinds, `follow`, the cylinder), `crates/deep-canvas-sandbox/src/layouts.rs`
  (`NAV2_DOC`, `NAV3_DOC`), `packages/jobs/asset-tools/nav/{navigate,run-navigate}.mjs` (plants, the entry).

## Run it

```sh
scripts/lease npm ci                                                   # once, in a fresh worktree
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- \
  npx vitest run --root tests/acceptance/924 --testTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/924/tsconfig.json
```

The files build what they drive through the helpers they import, each honoring `CARGO_TARGET_DIR`: `deep-physics`
(#182's helper for ac1 to ac4 and ac7, #2009's through #271's for ac6), `deep-logic` (#190's and #532's helpers, ac5
and ac6), #416's assembler (#939's `wat.ts`, ac5) and `deep-drive` with `env-plants` (#273's and #184's helpers, ac5).
The navigate tool runs by Node. `lane.json` sets the folder alone and names its slow files. Each process is the
helpers' own, stopped by its own timeout; nothing leaves 127.0.0.1; no model is called.

## The surface

The issue names `character.platform: {carry, on_leave: keep | add_velocity | add_upward}`, the body it stands on and
the velocity it carries in the character's state, `links.ride: [{platform, ends}]`, the link kind `ride`, nav.reach's
`kinds` gaining `ride` and `link_overlay`. **Every name below that the issue or the design doesn't give is this job's
invention, marked *mine***; the implementer builds exactly these, or a dispute goes to a blind redraft. What stays as
its own suite defines it: `deep-physics`'s `bake`, `seek` and their replies (#182, #522), a scene's world and a
kinematic body's `follow` channel (#1918), the navigate tool and nav.graph@2/@3 (#183, #271), nav.reach's `reach`
call (#183, #271), the replica's play and the playtest's walker (#273).

### The character body (`deep-physics`)

- A world reaches a platform through #1918's surface: `{call: "bake" | "seek", scene, world: "lab", …}`, the scene's
  channel `items/<platform>/at/pos` (vec3) moving it, and for the disk `items/disk/at/rot` (vec3, degrees) with the body
  following `items/disk/at`.
- `body@1` of kind `character` takes `character.platform: {carry: bool = true, on_leave: keep | add_velocity |
  add_upward = add_velocity}`; criteria 1, 2, 4 and 7 leave it out, so its defaults are what they test.
- Each state of a character body in `bodies.<id>[k]` (#182's `character` object) gains *mine*:
  **`stands_on`**: the ID of the body it stands on, or `null`; **`carried`**: the velocity it carries, `[x, y, z]` m/s
  or `null`. Both are read after the fields #182 has, and the seek judge compares them field by field.
- The body's `rot` in its states is its heading (a quaternion `[x, y, z, w]`, as the base writes every body's).

### Planted programs (*mine*: the names)

`deep-physics --planted <name>`, as #182's are:

| Name | Criterion | The wrong program |
|---|---|---|
| `platform_no_carry` | 1 | a controller that never carries a character by the body it stands on |
| `platform_carry_after_move` | 2 | the carry applied after the body's own move instead of before it |
| `platform_leave_adds_once` | 3 | `add_velocity` adds the platform's velocity on the leaving step only |
| `checkpoint_drops_stands_on` | 4 | checkpoints that leave out `stands_on`, restored as `null` |
| `platform_carry_by_tangential_velocity` | 7 | a carry by the platform's velocity at the body's point over the step, not by its composed pose |

`DEEP_DRIVE_PLANT=walker-boards-closed-ride` (*mine*; the `env-plants` replica, as #273's walker plants are), criterion
5: a walker that steps on along a ride link whether or not its overlay is open. `twins.json` lists the names by
criterion; criterion 6 names no planted program.

### Ride links (the navigate tool, nav.graph, nav.reach)

- The tool is #271's: `links: {ride: [{platform: body ID, ends: [point, point]}]}` beside #183's params. A ride whose
  platform is a static or a dynamic body is refused as #271's tool refuses (`{"refused": "<text>"}`), the text naming
  the body's ID.
- The graph is nav.graph@3, or nav.graph@4 (*mine*: either is read), laid out as #271's suite reads @3. A ride link's
  **kind byte is 5** (*mine*, after gap's 4), and its **`shape` u32 (link offset 20) is the ride's index in
  `links.ride`** (*mine*, as a wall link's is its box's index in `wall.on`): the platform it names.
- nav.reach is the `deep-physics` call `reach` as #271's suite drives it, with `kinds` taking `ride` and
  `link_overlay` (`"pit.open"`, an i32 a link) opening a ride link where nonzero.

### The pit level and its piece (`pit.ts`, `piece.ts`)

Metres, y up. Floors x 0 to 6 and 12 to 18 (top 0, z 0 to 6), the pit between them 6 m wide with its floor 4 m down;
the kinematic body `lift` (2 × 3 m, top 0, z 1.625 to 4.625) following `items/lift/at/pos`; a dynamic box `crate` and the
static `floor_a` for the refusals. Baked as a grid at cell 0.25 m for a capsule of radius 0.3 m and height 1.8 m, climb
0.35 m, with one ride `{platform: lift, ends: [[5.375, 0, 3.125], [12.625, 0, 3.125]]}`: the last node before the near
edge and the first after the far one (a probe of the base tool's nodes shows both). Start (2.125, 0, 3.125); the goal
(16.125, 0, 3.125), the region `far` x 15 to 17, z 2 to 4.

The piece (*mine*, WebAssembly text in `piece.ts`, #273's space form and its sign conventions) is one logic item `hero`
at 60 Hz: #273's unit (4 m/s from the move stick in its own frame, the look turning it, steps up to 0.35 m, blocked by
taller boxes, falls under 9.81 m/s², dies below −10 m), started at the start facing +x. The lift docks 2 s at the far
edge (x 12.375 to 14.375), crosses back in 4 s, docks 2 s at the near edge (x 5.75 to 7.75) and crosses in 4 s, a cycle
of 720 steps; a unit grounded on it is carried by its motion over the step before its own move. The piece writes
`hero.open`, an i32 a link of the graph: 1 for every other link, the ride link from the near end 1 only while the lift
docks there (steps 360 to 479 of each cycle) and the one back only while it docks at the far edge. The near dock stops
short of the start node so a waiting unit is never carried; the far dock covers the far node, so a unit that boards
just past the near edge is carried to within 2 × cell of it. The space interface is #273's with `links: {jump, open:
"hero.open"}` and the actions move, turn and jump. Criterion 6's overlay is #271's staged piece `pit` writing the near
ride link's `open` 1 from step 360 and 0 from step 480.

### The worlds of the physics criteria (`helpers.ts`)

#182's world at 120 Hz with its capsule (radius 0.3 m, half height 0.6 m, offset 0.01 m) standing at the platform's
centre with a move of 0, a static slab 30 m below, and platforms 0.2 m thick, their top at 0: **carry** a 4 × 4 m
platform moving +x 6 m in 3 s; **rise** the same rising 2 m in 2 s; **leave** a 1 m jump stamped 60 on each of those,
with `on_leave` set; **course** (1,200 steps) the lift and a ferry 4 × 4 m, 1 m apart, both moving +x at 2 m/s from
0.5 s to 4.5 s, the body jumping at step 300 with a move of 4 m/s and stopping at 410 so it lands on the ferry; **turn**
a disk of radius 2.5 m turning 360° about up in 4 s, the body 1.5 m from its axis.

## Criteria to tests

IDs are `scripts/proof-change.mjs`'s rule over each criterion's text.

| # | ID | File (tests) | What it holds |
|---|---|---|---|
| 1 | `#924.26d4e749` | `ac1-carry` (2) | ends 6.00 m along within 1 cm, grounded after every step; `platform_no_carry` fails naming the first step it reads airborne, where it still stands near x 0 behind the platform's back edge |
| 2 | `#924.8e33ed4e` | `ac2-rise` (2) | lowest point never 1 mm below the platform's top plus offset, grounded at every step; `platform_carry_after_move` fails naming the first such step, 8.3 mm (1/120 m) below within 1 mm at its deepest |
| 3 | `#924.dd92c8e2` | `ac3-leave` (3) | `add_velocity` lands within 1 cm of the take-off point in the platform's frame, `keep` 1.83 m behind within 2 cm; on the rising platform `add_upward` peaks 1.5252 m (the discrete rule, checked) and `keep` 1.0185 m within 1 mm; `platform_leave_adds_once` lands 1.82 m behind within 2 cm plus one step's travel (1/60 m) and fails naming its landing step |
| 4 | `#924.d9925a8f` | `ac4-course` (2) | it rides the lift to step 300 and lands on the moving ferry; a checkpoint falls mid-ride; every seek from each checkpoint equals the straight run's states and step hashes; `checkpoint_drops_stands_on` fails at the first checkpoint standing on a body, naming that step and `stands_on` |
| 5 | `#924.7ecbbcee` | `ac5-pit` (4) | two ride links naming ride 0, between the nodes under its ends, in nav.graph@3 or @4; rides naming `floor_a` and `crate` refused naming them; 20 walker runs pass, each standing within 2 × cell of the start node while closed, first past the near edge while the lift docks there, never in the pit, reaching `far`; `walker-boards-closed-ride` steps on while closed, falls into the pit and fails `playtest.stuck` naming the step its unit last moved |
| 6 | `#924.c0dc7d06` | `ac6-reach` (2) | with `kinds` holding `ride`: reachable at step 400 (open), not at 500 (closed), a failure at 500 naming the start and the goal and none at 400; without `ride`: a failure at both steps naming the start, the goal and the nearest node walking reaches |
| 7 | `#924.ffe1ad8b` | `ac7-turn` (2) | within 1 cm of 1.5 m from the axis after every step of 480, back within 1 cm of its start, heading 180° ± 0.1° turned at step 240 and back within 0.1° at 480; `platform_carry_by_tangential_velocity` fails at step 78 and ends 1.5630 m out within 1 mm |

## Readings where the issue leaves a choice

- **Steps.** #522's: `states[k]` is the state after k steps, an entry stamped k applies in the step from k to k + 1;
  "every step" is states 1 to n. A jump stamped 60 takes off from state 60; it lands at the first grounded state
  after its first airborne one.
- **"In the platform's frame"** is the body's x less the platform's, both read from the bake.
- **The landing and the 110 steps.** At the base, #182's 1 m jump at 120 Hz reads grounded again at state T + 109 (its
  lowest point within offset + 0.05 m of the floor, 1.36 cm above take-off), one step before the 110-step discrete
  flight the issue counts. The landing is read there, so the 110-step values move by one step's travel at 2 m/s
  (1/60 m): `keep` reads about 1.817 m, inside 1.83 ± 2 cm as written, and the planted leave about 1.80 m, so its 1.82 m
  is held within 2 cm plus 1/60 m. The expected values stay the issue's.
- **"The step" a planted twin is named by** is the first step this suite's judge finds wrong (criterion 1 the first
  airborne state, criterion 2 the first more than 1 mm low, criterion 3 the landing, criterion 7 the first more than
  1 cm off the radius), as #182's suite judges its planted programs.
- **"8.3 mm inside the platform"** is measured against the platform's top plus the offset, the same line criterion 2's
  first half holds.
- **"Mid-ride"** is a checkpoint between steps 60 and 540, the platforms moving, whose state stands on the lift or the
  ferry. The planted checkpoint fails first at the first checkpoint whose straight state stands on a body.
- **Heading.** "Its heading back within 0.1°" is the angle between the body's rotation at steps 0 and 480; the Scope's
  "its heading turned by the platform's turn" is held at step 240 (180° ± 0.1°).
- **The walker "waits at the closed link".** Its unit stands within 2 × cell of the start node at a step where the near
  ride link is closed, and first passes the near edge (x 6) at a step where it is open; "rides" is its crossing without
  falling, and "reaches the goal" the playtest's region goal `far` in 20 of 20 runs. The stuck rule is 1 m in 400 steps,
  so a wait of up to 310 steps isn't stuck.
- **nav.reach "at a step where the overlay opens / it's closed"** is read with `at: [400, 500]`, the staged overlay open
  from 360 and closed from 480.

## Not covered, because no criterion reaches it

The kit's carry, rise and leave fixtures and `excluded_by_caps` on a backend without a character controller (Scope),
`deep_kinds` listing `platform`, `ride` and the link kind, the nav.graph version's validator and malformed twin in the
data.layout@1 registry, a graph without ride links keeping its bytes, the 16-ride limit, a stored path's ride segment,
and a dynamic body never carrying a character.

## At the base (`BASE-FAILURE.txt`)

See the file: the run, each file's result and why.
