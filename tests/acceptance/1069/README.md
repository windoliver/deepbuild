# Acceptance tests for #1069: the jumper, a first-party bot that plans over a jump graph on the side form

Written first, blind, from issue #1069 ("The jumper: a first-party bot that plans over a jump graph on the side form":
its opening paragraph, Scope, "Runs on" line, four acceptance criteria and Proof line; it has no comments), its Oracle
page, the seven design sections it links and the base commit `f96670c4b`, by a job that never saw an implementation;
none existed, and no other checkout, branch, pull request or GitHub page was read. The implementing agent doesn't edit
these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding). Lean: one test file
per criterion. The Oracle page holds no upstream test for any criterion, so every criterion is held to this suite's own
fixtures and the planted programs below.

## What was read

- The issue and its Oracle page, as the job was handed them.
- `docs/technical-design.md`: Checks for work beyond code. `docs/canvas-primitives.md`: Play interface `game.play@1`;
  Check input: playtest; Logic: library interfaces; Logic: data layouts; Physics: behavior kit; Control: actions: held
  actions and fine sticks (`node scripts/design-section.mjs --issue 1069 --all`). AGENTS.md, GLOSSARY.md.
- At the base, for call shapes only: `tests/acceptance/939` (README, fixtures, helpers, programs, rules, stage, wat,
  ac1 and ac4), `184` and `556` (helpers), `190` and `416/interfaces` (helpers); `packages/checks/playtest` (index,
  bots, run, judge, iface, types, manifest); `crates/deep-logic/src` (`grid_bot.rs`, `play.rs`, `planted.rs`,
  `lib.rs`'s calls); `crates/deep-replica/src/drive/plant.rs`.

What the base does, which these tests don't credit: the playtest extension knows no `jumper`; `refusal` (bots.ts) refuses the grid
bots, the walker and the kiter on a side interface and takes any other key; `lower` hands `{jumper}` to the replica,
whose `GridBot::of` plays a bot it doesn't know as no bot, so a jumper run is a run with no entries; `deep-logic` answers
`{"ok": false, "code": "bad_input"}` to a call it doesn't know and exits before reading its input on a `--planted` name it
doesn't know; `deep-drive` takes no `DEEP_DRIVE_PLANT` this suite names. What it already does, which the tests rely on:
#939's side form, physics2d.lib@2 and its library `side2d@1` (that suite's), linked by this suite's piece; `deep-drive`'s
`play` of this suite's piece from a track or a policy; the host's `runCheck`, the playtest extension's `lockPlay` and its playtest
(goals over the interface's names, the stuck rule, the replay, `playtest.goal_missed` and `playtest.stuck`).

## Run them

```sh
npm ci && npm run build --workspaces                                   # once, in a fresh worktree
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- \
  npx vitest run --root tests/acceptance/1069 --testTimeout=600000 --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/1069/tsconfig.json
```

The builds, each once a file and honoring `CARGO_TARGET_DIR`: `deep-logic` (#190's helper), `deep-drive` with
`env-plants` (#184's helper) and #416's assembler (built by #939's `wat.ts` into `target/acceptance-939-wat`). No other
binary. `lane.json` sets the folder alone.

Gates. The first test of `ac2` and of `ac4` need only `deep-logic` and the playtest extension's own code and run anywhere cargo
runs (the Spark's graph search, which needs no replica). Every other test plays in a replica and fails `INCONCLUSIVE:`
first thing off macOS, never a pass. Cargo that can't run is `BLOCKED:`. Nothing waits real time: a second of play is
60 of its steps.

## The surface

The issue and the design name the bot's key and fields (`{jumper: {to: [region name], every: steps = 1, skill:
{jitter: steps = 0}}}`), the side form and its fields (#939), the graph's nodes (standable spans, the tops of solid and
one-way boxes) and its four kinds of link (walk, drop, ladder and jump), the codes `playtest.goal_missed` and
`playtest.stuck`, a run's track, replay and full-state hashes, and the bake's logic fuel. They leave open every call,
field, plant name and message. **Every name below that the issue or the design doesn't give is this job's invention,
marked *mine***, the smallest the criteria need; the implementer builds exactly these, or a dispute goes to a blind
redraft. What stays as its own README defines it: the side form, physics2d.lib@2, `side.level@1` and `side2d@1`
(#939's), the replica's `play` and `deep.canvas.play` (#184's), the play interface, `lockPlay`, listed rows and a
policy's values (#555's, #939's), `deep-logic`'s protocol and `--planted` (#190's, #416's).

### The jumper as the playtest takes it

- Where it runs (the reading of the issue's "it runs in the plug-in, never in the piece", the playtest extension):
  as the legal bot, the explorer and the descender do at the base. The playtest extension takes or refuses it before
  any run (`bots.ts`), and the replica's play runs it beside the piece (`deep-logic`'s play), so its search is never
  the piece's logic and its fuel is never the piece's. Its entries join the run's track with the writer `bot`, stamped
  at the next step, so every run replays from its track alone.
- It acts only through listed rows (the issue's "through listed rows"; the design's "A first-party bot acts only by
  choosing a listed row"): this suite's side interface declares `legal: {rows, count}`, and its piece lists the rows
  (0, 0, 0), (1, 0, 0) and (2, 0, 0), its `move`, `jump` and `climb` actions in declaration order.
- On a space interface (criterion 1) a playtest that names `{jumper}` is refused before any run: no run counted, no
  replica call that plays a step, and a failure whose message names `space form` or `space interface`, or the bot as
  `jumper`.
- `g`: the jumper takes 9.81 m/s² along −y, the issue's g. The side form carries no gravity, and the jumper reads only
  the interface and the level; #939's library and this suite's piece make their world with that g.

### The graph without a replica (*mine*: `jump_graph`)

`deep-logic`, the first-party bots' host at the base, answers one more call:

```text
{"call": "jump_graph", "play": <the game.play@1 interface as lockPlay locks it, with its side form>,
 "level": <base64 of the side.level@1 bytes>, "step_rate": <Hz>}
→ {"ok": true, "spans": [{"x0", "x1", "y"}], "links": [{"kind": "walk" | "drop" | "ladder" | "jump", "from", "to"}]}
```

- `spans`: one for each `solid` or `one_way` row of the level, in the level's row order, its `x0` and `x1` the row's
  and its `y` the row's `y1`, so a test finds a box's span by those three numbers. Other spans may follow.
- `links`: `from` and `to` index `spans`; a `jump` link is the jump from the end of `from` toward `to` that the Scope
  describes (the discrete arc at the form's `run`, `jump`, g and `step_rate`, from the speed the body can reach on
  `from`, under the locked `feel`, clearing every solid box and landing on `to`).
- The same graph is the one the jumper plans over in a run: a plant that changes one changes the other.

### Planted programs (*mine*: the names)

Each is the issue's wrong program; the graph plants under both spellings, since a graph is asked of `deep-logic` and a
run of `deep-drive`.

| Name | Where | Criterion | The wrong program |
|---|---|---|---|
| `jumper_counts_rise` | `deep-logic --planted` | 2 | the graph's jump carries only over the steps the body rises (43 steps, 4.3 m at 6 m/s) |
| `jumper-counts-rise` | `DEEP_DRIVE_PLANT` (`env-plants`) | 2 | the jumper of a run plans over that graph |
| jump-dead piece | this suite's piece, `jumps: false` | 2 | the piece lists and takes the jump action and does nothing with it |
| `jumper-in-piece` | `DEEP_DRIVE_PLANT` | 3 | the jumper's search runs in the piece's logic, its fuel charged to the piece's own items |
| `jumper-jitter-by-step` | `DEEP_DRIVE_PLANT` | 3 | the jitter of each jump press is drawn by hash(the run's seed, the step) |
| `jumper_assumes_run_speed` | `deep-logic --planted` | 4 | the graph's jump leaves every span at the form's full `run` |
| `jumper-assumes-run-speed` | `DEEP_DRIVE_PLANT` | 4 | the jumper of a run plans over that graph |

`twins.json` lists them by criterion, as #939's does.

### The judges (this suite's, `judges.ts`)

The "fails, naming …" of criterion 3 are this suite's judges' failures, as #939's gate judge is: `fuelDiffering`
names `step <k>`, the first step whose total logic fuel (the sum over the piece's items in the play's `fuel`) differs
from a policy bot's play of the same entries; `crossingDiffering` names `run <i>`, the first of the 20 runs that
crosses the gap on one piece and not on its twin. `stuckOf` is the design's stuck rule over a run's own positions, so
criterion 2's "naming the step" is held to the step it says the unit last moved and the step it was found stuck.

## The issue's numbers, worked

#939's step order (its README) with one substep, h = 1/60 s, g = 9.81, `jump` 2.5 m: v₀ = √(2 × 9.81 × 2.5) = 7.0036
m/s. The step that fires the jump moves the body by v₀ h and loses nothing; each later step first takes g h off the
speed. After n steps of the jump the body has risen h (n v₀ − g h n(n − 1)/2), which first goes below 0 at n = 87
(86.7): the 87th step sets it back on the span's top. So a jump **stays airborne 87 steps**, and at 6 m/s it **carries
87 × 0.1 = 8.70 m**. It rises while v₀ − k g h > 0, the launch step and k = 1 to 42: **43 steps, 4.3 m**, the planted
graph's "rise". A 0.5 m body over a span (x − w/2 < x1) leaves it when its centre passes x1 + 0.25 and is over the far
span once its centre passes x0' − 0.25, so a 7.0 m gap is **6.5 m of travel** and a 10.0 m gap **9.5 m**: 8.70 m links
the first and not the second, 4.3 m neither.

Criterion 4. `to_run` 0.15 s: 40 m/s², 0.667 m/s a step. The unit stands with its left edge at the 0.2 m span's start
(its centre at x0 + 0.25) and leaves the span when its left edge passes x1: after n steps it has moved n(n + 1)/90 m,
0.167 m after 5 and 0.233 m after 6, so the 6th step of the run is its last grounded step, at **4.0 m/s**. With `air:
0` the speed in the air never changes, so the jump carries **4.0 × 87/60 = 5.8 m**, short of 6.5 m: no link. Full run
speed (the planted graph's) carries 8.70 m and links it; its unit, leaving at 4.0 m/s, falls short. `rules.ts` of #939
works these through `playSide`, and the tests read them there and in this suite's own plays of the real piece.

## This suite's fixtures

- **The piece** (`programs.ts`, `courseProgram`; `helpers.ts`, `coursePiece`): #939's side piece, one logic item
  `hero` of class figure reading the actions control `pad` and naming its level, linking #939's `side2d@1`. Each step it
  folds the stick's and the jump's entries, calls `side.move` and `step`, writes `pos`, `facing`, `alive`, `side`, `hp`,
  one i32 a region set to 1 once its centre is in that region's box, and its listed rows and their `count`. A hazard
  overlap sets `alive` 0, and a dead unit no longer moves. Variants: `pos` a vec3 and an f64 `yaw` (the space piece);
  `listFrom: 1` (*mine*: the twin whose rows are listed from step 1, so the jumper's first entry, and so the whole run,
  is 1 step later); `jumps: false` (the planted piece).
- **The gap course** (`fixtures.ts`, `GAP_COURSE`): the floor (solid, y 0), a hazard over the whole floor (y 0 to 0.3),
  the take-off span x 0 to 6 at y 3 on which the unit starts at x 1, the 7.0 m gap, the far span x 13 to 18 at y 3, a
  one-way ledge x 20 to 28 at y 4.5, a ladder x 26 to 27 from 4.5 to 8, and a one-way ledge x 25.5 to 30 at y 8. The
  regions, in order: `gap` (x 14 to 17.5 over the far span), `ledge` (x 23 to 27.5 over the one-way ledge) and `ladder`
  (x 25.5 to 30 over the ladder's top). The form: run 6, jump 2.5, climb 2, the default feel. Any fall lands in the
  hazard, and no span below y 3 reaches back up (a jump rises 2.56 m), so the course has one way through. **The route**
  (a track of `you` entries, at 60 Hz): right at step 1, a jump at 57 (the last grounded step), a jump at 176, at rest
  at 254 and up at 260; the unit is in `gap` at step 136, `ledge` at 234 and `ladder` at 357.
- **The wide course**: the same take-off span and a far span x 16 to 21, a 10.0 m gap (the graph only).
- **The take-off course**: a one-way span x 0 to 0.2 at y 3, the unit standing with its left edge at x 0, the 7.0 m gap,
  a far span x 7.2 to 15 holding `gap`, the hazard, and `air: 0` in both the form and the piece. Its route: right at
  step 1, a jump at step 6.
- **The playtest** (`stage.ts`, `courseInput`): the jumper `{jumper: {to: [the course's regions], skill: {jitter}}}`,
  20 runs, seed 1069, a span of 720 steps (12 s), the stuck rule `{measure: hero.pos, by: 1, within: 3}`, and a goal
  for each region, `<region> >= 1`, `each: true`.

## Criteria to tests

IDs are `scripts/proof-change.mjs`'s. Each test's name starts with its criterion's ID.

| ID | File (tests) | What it holds, and the wrong program it fails on |
|---|---|---|
| 1 `#1069.ef9de6af` | `ac1-space.test.ts` (1) | The jumper named on a space interface over this suite's vec3 piece is refused before any run, naming the space form or the jumper. Fails on: the base, which plays it as no bot and counts 2 runs; a refusal after a run; one that names neither |
| 2 `#1069.df70aa3c` | `ac2-gap.test.ts` (4) | The rule's 87 steps, 8.70 m and 4.3 m; `jump_graph` links the 7.0 m gap forward and not the 10.0 m gap; `jumper_counts_rise` links no 7.0 m gap. This suite's own play of the route follows the rule at every step, its jump 87 steps and 8.70 m, its regions at 136, 234 and 357; jumpers at jitter 0 pass 20 of 20 runs, each run writing a jump, a move right and a climb as the bot. `jumper-counts-rise` fails `playtest.goal_missed` naming `gap`, neither run reaching it. The jump-dead piece: in each of 20 runs the jumper presses jump, the unit never rises, and the run fails `playtest.stuck` naming the step its unit last moved and the step it was found stuck. Fails on: no graph, a graph that links by the rise or links everything, a jumper that misses a region, a piece the jumper never presses on |
| 3 `#1069.87c2a731` | `ac3-replay.test.ts` (3) | At jitter 15, 20 runs: each holds the jumper's entries, its replay has no bot and the same checkpoints and final hash, and a policy bot sending its entries plays the same entries at the same logic fuel at every step. `jumper-in-piece`: its run takes more fuel than the policy's at the first step they differ, and `fuelDiffering` names that step. The twin whose first entry is 1 step later: every run's first entry 1 step later, some runs crossing and some not, the same runs crossing; `jumper-jitter-by-step` changes which cross and `crossingDiffering` names the first run that differs. Fails on: no jumper, a replay that differs, fuel charged to the piece, jitter drawn by the step |
| 4 `#1069.095e4306` | `ac4-take-off.test.ts` (2) | The rule's 4.0 m/s and 5.8 m over 87 steps on the 0.2 m span with air 0; `jump_graph` holds no link across its 7.0 m gap and `jumper_assumes_run_speed` links it. This suite's own play of the take-off route follows the rule at every step; under `jumper-assumes-run-speed` both runs press jump, rise, end below the span and never reach `gap`, and the playtest fails `playtest.goal_missed` naming `gap`. Fails on: a graph that takes off at full run speed, one that ignores `air` |

Test count: 1 + 4 + 3 + 2 = 10.

## Readings where the issue and the design leave a choice

- **"The jumper on a space interface"**: a playtest whose `play` declares the space form and names the jumper; the
  refusal is "at check" as #939's are, before any run.
- **"Naming the gap"**: the region beyond the gap, its goal and its value are all named `gap`, so
  `playtest.goal_missed` names it as the goal it is.
- **"A planted piece whose jump action does nothing leaves every run stuck, naming the step"**: each of the 20 runs
  fails `playtest.stuck`, and its message names the step the design's stuck rule gives over that run's own positions
  (the step the unit last moved) and the step it was found stuck.
- **"The bake's logic fuel at each step"**: the `fuel` the replica's play answers, a list a step for each of the
  piece's own items, summed a step. "A policy bot sending the same entries": a `{policy: {keys}}` bot whose keys are
  the run's bot entries at their times (a stick entry as its `{stick, x, y}`, a press as its action's name), played on
  the clean replica; that its entries are the run's is checked, not assumed.
- **"Fails, naming the first step whose fuel differs" and "naming the first run that differs"**: this suite's judges,
  above; the playtest itself has no rule that compares two plays.
- **"When the piece's first entry shifts 1 step later"**: the run's first entry, the jumper's, which the piece takes.
  The twin piece lists its rows from step 1, so the jumper first acts a step later and every run is the same run one
  step later; jitter drawn by the link's index is unchanged by it and jitter drawn by the step is not. The test checks
  the shift in each run rather than assuming it.
- **Jitter 15** (*mine*) for that comparison: a press delayed past the coyote window (7 steps at 60 Hz) falls into the
  gap, so about half of the 20 runs cross; the test asks that some do and some don't, or the comparison proves nothing.
  At p ≈ 0.5 a correct jumper leaves all 20 alike with odds about 2 × 0.5²⁰, and a step-drawn one leaves every run
  unchanged with odds about 0.5²⁰.
- **"20 of 20 runs"** for the jumpers at jitter 0 and the jump-dead piece; 2 runs for the planted graphs and 1 for the
  planted host, which the criteria count no runs for.
- **"Its jumper falls"**: the unit rises, then ends below the take-off span's underside, and never reaches `gap`.
- **"About"**: within 0.05 (4.0 m/s, 5.8 m); 8.70 m and 4.3 m to the issue's two and one places.

## Left to other issues

The walker's own jitter ("as the walker's is") isn't read: the walker isn't built at the base. The jumper's
replanning (more than 1 m from its route) and `every` are held only through runs that must reach every region; no
criterion names a run that strays. Controls, side.feel and the side form's other checks are #939's.

## What the implementer adds outside this folder

The jumper in the playtest extension's `bots.ts` (taken on a side interface, refused on any other form) and wherever its play
runs (`deep-logic`'s play, as the grid bots); the `jump_graph` call; the `--planted` names `jumper_counts_rise` and
`jumper_assumes_run_speed`; the `DEEP_DRIVE_PLANT` names `jumper-counts-rise`, `jumper-assumes-run-speed`,
`jumper-in-piece` and `jumper-jitter-by-step` in `crates/deep-replica/src/drive/plant.rs`.

## Not covered, because no criterion reaches it

Walk and drop links on their own; a jump that clears or hits a solid box above the arc; a link to a lower or higher
span named by a criterion; `every` above 1; regions out of order; the jumper on a game project's build.

## At the base (`BASE-FAILURE.txt`)

All 10 tests fail, each at an assertion it names and for the issue's reason:

- `ac1`: the jumper on a space interface isn't refused: the replica plays the 2 runs and their replays (4 plays that
  step), and the host takes the playtest extension's result as running nothing, since both runs, with no bot entry, recorded one
  track.
- `ac2` and `ac4`, the graph tests: `deep-logic` answers `jump_graph` `{"ok": false, "code": "bad_input"}`.
- `ac2`'s 20 runs, `ac2`'s jump-dead piece and `ac3`'s first and third tests: the jumper plays as no bot, so no run
  holds an entry of its (the jump-dead runs are stuck, and the test fails on the jumper never pressing jump).
- The plant tests (`ac2`'s third, `ac3`'s second, `ac4`'s second): `deep-drive` answers `no planted replica <name>`;
  there is no jumper to plant. The graph plants' `--planted` names are reached only after the clean graph has failed.

What passed on the way, on the base's binaries, before those assertions: this suite's own play of the gap course's
route is where #939's rule puts it at every step (within 1e-9), its gap jump stays airborne 87 steps and carries 8.70
m, and it reaches `gap`, `ledge` and `ladder` at steps 136, 234 and 357; the jump-dead piece's press leaves the unit no
higher than it stood; the take-off course's route is the rule's at every step. So the course, the piece and #939's
controller are as the criteria need, and a jumper that fails them fails on its own.

## Checked by hand, outside the suite

- The judges, fed wrong inputs from a scratch script (deleted with its folder): `fuelDiffering` passes equal fuel,
  and with a planted extra item charging 9 fuel at step 2 it names "the jumper's run takes 14 logic fuel at step 2,
  where a policy bot sending the same entries takes 5"; given no fuel it says none can be compared.
  `crossingDiffering` passes equal crossings and names "run 1 does not cross the gap on the piece and crosses it when
  the piece's first entry shifts 1 step later". `stuckOf` finds a unit that stops at step 100 stuck from step 100 at
  step 280 (1 m, 180 steps), and a unit that keeps moving never stuck.
- #939's rule (`playSide`) worked the numbers above: presses from step 57 back to 56 and on to 64 (the coyote window)
  each stay airborne 87 steps and carry 8.70 m, one at 65 doesn't jump; on the take-off course a press at step 6 or 7
  leaves at 4.0 m/s and carries 5.80 m over 87 steps.

Not run: anything of the jumper (none exists), so no test has passed; the planted programs, which the implementer
builds; the odds behind jitter 15, which hold for a jumper that presses at its take-off span's end.
