# Acceptance tests for #939: the side play form, one-way platforms, ladders, the side controller's feel and side.feel

Written first, blind, from issue #939 ("2D side-view platformers: a side play form, one-way platforms, ladders and the
side controller's feel, with side.feel": its opening paragraph, Scope, "Runs on" line, six acceptance criteria and
Proof line), its Oracle page, the seven design sections it links and the base commit `e98333d0d`, by a job that never
saw an implementation; none existed, and no other checkout, branch, pull request, plan or session was read. The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design:
Dogfooding). Lean: one test file per criterion. The Oracle page's one upstream case (criterion 2) is in
`../939-oracle/`.

## What was read

- The issue (`issue-939.md` as the job was handed it; no comments), its Oracle page, and the words #939 cites of #416,
  #940, #1069 and #1070 (the step order behind "a jump stays airborne 87 steps", the 5.60 m a 60-step run covers).
- `docs/canvas-primitives.md`: Play interface `game.play@1`; Check input: playtest; Logic: library interfaces; Logic:
  data layouts; Physics: behavior kit; Control: actions: held actions and fine sticks; Body `body@1`: character (the
  step order the Scope cites); Check input: `rules.legal`. `docs/technical-design.md`: Checks for work beyond code.
  AGENTS.md.
- At the base, for call shapes only: `tests/acceptance/416/interfaces` (README, helpers, programs, the assembler),
  `190` (helpers), `555`, `184`, `556`, `1048`, `3264`, `541`, `3036` and `124` (READMEs, helpers, the taste tests);
  `packs/interfaces-1.0.0` and `scripts/interfaces-pack.mjs`; `packages/checks/playtest` (index, iface, bots, run,
  types, manifest); `packages/extension-host/src/host.ts` (`deep.canvas.play`'s gate and `runCheck`'s validator);
  `crates/deep-logic/src` (`grid_bot.rs`, `play.rs`, `probe.rs`, `track.rs`, `interfaces.rs`, `fixtures.rs`,
  `first_party.rs`, `piece.rs`); `crates/deep-replica/src/drive` (`play.rs`, `plant.rs`, `game_shell.rs`'s recording).

What the base does, which these tests don't credit: no first-party pack declares physics2d.lib@2 or `side.level@1`,
and `first_party` lists no `layouts`; `lockPlay` copies a `side` form as given, and the replica's gate reads none of
it; a policy's value is a number or an action's name; a bot the plug-in doesn't know plays as no bot; the plug-in
registers no `side.feel`; `play` answers no `recording`. What it already does, which the tests rely on: `deep-logic`
checks, links and bakes this suite's library and programs (by a library's own name) on an input track; `deep-drive`'s
`play` plays this suite's side piece from a track of stick and action entries; the host's `runCheck` and the plug-in's
`lockPlay`, `rules.legal` and `grid.reach`.

## Run them

```sh
npm ci && npm run build --workspaces                                   # once, in a fresh worktree
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- \
  npx vitest run --root tests/acceptance/939 --testTimeout=600000 --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/939/tsconfig.json
rm -rf tests/acceptance/939/node_modules
```

The builds, each once a file and honoring `CARGO_TARGET_DIR`: `deep-logic` (#190's helper: `cargo build --locked --bin
deep-logic`), `deep-drive` with `env-plants` (#184's helper) and #416's assembler (`tests/acceptance/416/interfaces/wat`,
read only, built by `wat.ts` from the system's temporary folder into `target/acceptance-939-wat`). No other binary.
`lane.json` sets the folder alone.

Gates. `ac2`, `ac3`, the first test of `ac4`, the first two of `ac5` and the first two of `ac1` need only
`deep-logic` or the plug-in's own code and run anywhere. The tests that play in a replica (the rest of `ac1`, `ac4`
and `ac5`, and `ac6`) fail `INCONCLUSIVE:` first thing off macOS, never a pass. Cargo that can't run is `BLOCKED:`.
Nothing waits real time: a second of play is its steps.

## The surface

The issue and the design name the `side` form's fields (`units` with `pos`, `facing`, `alive`, `side`, `hp` and the
self row, `regions`, `body {w, h}`, `run`, `jump`, `climb = 2`, `level`, `feel {coyote = 0.12, buffer = 0.10, to_run =
0.15, to_stop = 0.10, turn = 2, air = 0.5}`, a move action with args `stick`, a jump action, an optional climb action),
the layout `side.level@1` with its classes `solid | one_way | ladder | hazard`, physics2d.lib's `one_way`, `ladder`
and `side.move`, the check kind `side.feel` and the code `play.missing`. They leave open every signature, byte, call
and message. **Every name below that the issue or the design doesn't give is this job's invention, marked *mine***,
the smallest the criteria need; the implementer builds exactly these, or a dispute goes to a blind redraft. What stays
as its own README defines it: `deep-logic`'s protocol, packs, interfaces, interface fixtures, receipts and refusals
(#190's and #416's READMEs), the replica's `play` call and the extension host's `deep.canvas.play` (#184's), the play
interface, `lockPlay`, a policy's action names and `play.missing` (#555's), `rules.legal` and `grid.reach` through
`runCheck` (#1048's, #556's), and an actions control's entries (#541's).

Steps are counted as #416's fixtures count them: step k is the k + 1-th step, so the issue's "after 4 steps" is step 3,
"step 126 (1.050 s)" is step 125 and "after 240 steps" is step 239. An entry stamped at step k is one whose `t` is k ×
the step's length; the piece's step k reads it.

### physics2d.lib@2 (the interface that carries the one-way shapes)

The brief's reading, held here: #416 has shipped, so the Scope's own rule applies ("take physics2d.lib@2 after") and
the additions are **physics2d.lib@2**'s, a second major beside the first as circuit@2 is beside circuit@1.
"physics2d.lib@1's one-way fixture" and "physics2d.lib@1's ladder fixture" in criteria 2 and 3, and "the first-party
pack that carries physics2d.lib@1" in the Scope, are read as the interface and the pack that carry the one-way shapes.
physics2d.lib@1 stays as #416 left it, byte for byte: its five exports, its two fixtures, its planted library and its
digest (`ac2-one-way.test.ts` holds that, and passes on the base).

physics2d.lib@2 is declared by a first-party pack that `first_party` lists (the tests find it by name). A program
imports its exports as `lib:physics2d.lib@2.<export>`, and a library names it in `implements`. Its exports are exactly
these eight: physics2d.lib@1's five with their signatures, and three more whose names are the issue's and whose
signatures are *mine*.

| Export | Signature | Does |
|---|---|---|
| `world`, `body`, `step`, `x`, `y` | physics2d.lib@1's | as #416's README states them |
| `one_way` | (w i32, x0 f64, y0 f64, x1 f64, y1 f64) → i32 | adds a one-way box shape from (x0, y0) to (x1, y1), in metres; returns its index 0, 1, …, or −1 past 16 |
| `ladder` | (w i32, x0 f64, y0 f64, x1 f64, y1 f64) → i32 | adds a ladder region; returns its index, or −1 past 16 |
| `side.move` | (w i32, b i32, form i32, rate f64, stick_x f64, stick_y f64, jump i32) | the side controller for body b, called once a step before `step`: `form` is the address of nine f64 in the caller's memory, `run`, `jump`, `climb`, `coyote`, `buffer`, `to_run`, `to_stop`, `turn`, `air` (the side form's numbers, in that order); `rate` the step rate in Hz; the sticks from −1 to 1; `jump` 1 on a step that reads a jump press, else 0 |

The world still lives in 8,192 bytes at `w`, laid out as the library likes. A body's box has its centre at (x, y) and
half extents (hw, hh); its lowest point is y − hh. A body is *over* a shape when x − hw < x1 and x + hw > x0.

**The step order** (the issue's Scope; every #939 fixture has 1 substep, so h is the step's length):

- A body *stands* when it isn't on a ladder and its lowest point is at or below the floor (y = 0) or the step before
  set it on a one-way shape it is still over. A step at whose start a body stands is a *grounded step* of that body.
- A *launch* is a vertical speed above 0 that `body` gave, or a jump `side.move` fired. On the next `step` the body
  moves by it and loses nothing to gravity; that step ends the launch.
- Every other step of a body not on a ladder: its vertical speed first falls by g × h; if it stands and now moves
  down, its support takes that speed (#416's contact, friction √(body's × the ground's) under it); then it moves by
  its velocity × h.
- A one-way shape blocks only a body that moves down, is over it after the move, and whose lowest point was at or above
  the shape's top at the start of the step and is below it after the move: the body is set on the top (the highest
  such top), its vertical speed 0. It never blocks along x or from below. A body that ends a step no longer over the
  shape it stood on stands no more; a lowest point left below the floor is set on it, as in #416.
- `side.move` first puts the body on a ladder when `stick_y` isn't 0 and its box overlaps the region (x − hw < x1, x +
  hw > x0, y − hh < y1, y + hh > y0). On a ladder gravity is off and `side.move` sets its vertical speed to `stick_y` ×
  `climb` and its x speed to 0 each step. `step` moves it and takes it off the ladder, its vertical speed 0, when it
  moved up and its lowest point is at or above the region's top, or moved down and it is at or below its bottom.
  Gravity acts from the next step.
- The jump. W = round(`coyote` × rate) and B = round(`buffer` × rate) steps. Each call counts the steps since the
  body's last grounded step (0 on a grounded step). A press is kept for the B steps after its own. On a step with a
  kept press (its own step's or an earlier one's), the jump fires when the body stands, is on a ladder, or has fired no
  jump since its last grounded step and that step is at most W steps back. A jump sets the vertical speed to √(2 × g ×
  `jump`) as a launch, takes the body off a ladder and spends the press and the window: nothing fires again before the
  body's next grounded step or a new press on a ladder.
- The x speed, off a ladder, with a = `run` ÷ `to_run`, d = `run` ÷ `to_stop` and k = 1 on a grounded step, `air`
  otherwise: with `stick_x` 0 it moves toward 0 by k × d ÷ rate; with `stick_x` against its motion, toward 0 by k ×
  `turn` × d ÷ rate; otherwise toward `stick_x` × `run` by k × a ÷ rate; never past its target in a step. `step` then
  moves the body by it, so a body's x speed over a step is its change of x × rate.
- A body `side.move` drives is made with friction 0, so its support takes nothing off the speed the controller set.

**Its fixtures**, by `name`. `slide` and `fall` are physics2d.lib@1's cases: the same `steps`, `step_rate`, writes and
`expect`, their programs importing `lib:physics2d.lib@2`. The other three are *mine*, as are their arrays and worlds;
the answers are the issue's. Each of their worlds has g = 9.81 m/s² and 1 substep; a box is 0.5 × 0.5 m. Each array
is listed at every step from 0 to `steps` − 1 with the value the step order above gives, which `rules.ts` works here.

| Fixture | Item | Each step | Expects |
|---|---|---|---|
| `one_way` | `step_rate` 120, writes `bottom` (f64), `steps` 180 | a ledge `one_way(w, x0, 1.8, x1, 2.0)` over the box; the box standing on the floor (y 0.25) made with vy 7.0; `step(w, 1 ÷ 120)`; `bottom` is its lowest point | tolerance `{abs: 0.001}`; 2.5267 at step 85, its peak; 2.0 from step 125 on. Steps 123 to 126 may be left out (the issue's 2 steps) |
| `ladder` | `step_rate` 120, writes `speed` (f64 × 2) and `drift` (f64), `steps` 270 | a region `ladder(w, x0, −0.005, x1, 3.995)` over two boxes standing on the floor; `side.move` for body 0 with `stick_y` 1 through step 239 and 0 after, for body 1 with `stick_y` 1 through step 59 and 0 after, `climb` 2; `step(w, 1 ÷ 120)`; `speed[i]` is body i's change of y × 120, `drift` body 1's y less its y as step 59 left it (0 through step 59) | tolerance `{abs: 0.001, rel: 0.01}`; `speed[0]` 2.0 through step 239, then −0.08175 × (k − 239); `speed[1]` 2.0 through step 59, then 0; `drift` 0 |
| `side_move` | `step_rate` 60, writes `speed` (f64 × 2), `steps` 40 | body 0 on the floor and body 1 at y 100.25, both friction 0; the form `run` 6, `jump` 1.5, `climb` 2 and the default feel; `side.move` at rate 60 for body 0 with `stick_x` 1 through step 11, 0 through step 20, 1 through step 32 and −1 after, for body 1 with `stick_x` 1; `step(w, 1 ÷ 60)`; `speed[i]` is body i's change of x × 60 | tolerance `{abs: 1e-9}`; body 0: 8 ÷ 3 at step 3, 6 at step 8, 0 at step 17, 0 at step 35; body 1: 3 at step 8 |

The ladder region starts 5 mm under the floor so that the box's lowest point passes its top on the 240th step however
a library sums the steps.

**Its planted libraries** (the issue's; found by the fixture each fails): one whose one-way shape also stops a body
that moves up into its underside (`physics2d_from_below` in `twins.json`), which fails `one_way` at step 26, the step
its box strikes the ledge, reading 1.30 where 1.3359 is expected; and one that leaves gravity off for a body that left
a ladder by its end (`physics2d_floats`), which fails `ladder` at step 240, reading 0 where −0.08175 is expected.

### `side.level@1` (*mine*: the bytes)

The first-party pack that declares physics2d.lib@2 declares `layouts: {"side.level@1": {validator, max_bytes, twins,
doc}}` (the design's Pack: `layouts`). *Mine*: `first_party` lists each pack's `layouts` as its manifest declares
them, beside its `interfaces`, and the validator and every twin are among the assets it lists.
Little-endian: `SLV1` (4 bytes), `count` u32, then `count` rows of 40 bytes: `x0`, `y0`, `x1`, `y1` f64, `class` u32
(0 solid, 1 one_way, 2 ladder, 3 hazard), 4 zero bytes. Valid when the bytes are exactly 8 + 40 × count long, every
number is finite, x0 < x1, y0 < y1, the class is at most 3 and the padding is 0. The validator (Logic: data layouts:
no imports, exports `memory`, `in_at` and `validate(len i64) → i64`) answers −1 when valid, else the first bad byte:
0 for fewer than 8 bytes or another magic, 4 when the length isn't 8 + 40 × count, and in the row at r = 8 + 40 i:
r + 8 j for number j that isn't finite, r + 16 for x1 ≤ x0, r + 24 for y1 ≤ y0, r + 32 for a class above 3, r + 36
for padding.

### The side form of game.play@1

```text
{side: {units: {pos, facing, alive, side, hp, self?: 0}, regions: {<name>: {x0, y0, x1, y1}}, body: {w, h},
        run, jump, climb?: 2, level: <asset ID>, feel?: {coyote, buffer, to_run, to_stop, turn, air}},
 values?, actions: {move: {control, action: "left" | "right", args: "stick"}, jump: {control, action, args: "none"},
                    climb?: {control, action: "left" | "right", args: "stick"}}}
```

- *Mine*: the form finds its actions in the interface's `actions` under the names `move`, `jump` and `climb`; a
  region's box is `{x0, y0, x1, y1}` in metres, as a level's row spells one.
- `units.pos` is a vec2 a unit (x, y); `units.facing` an i32 a unit; `alive`, `side` and `hp` as the grid form's.
- **`lockPlay`** returns the side form with `climb` and every `feel` field the brief left out at its default (*mine*:
  the defaults are in the locked value).
- **The gate**, before any step, in the replica's `play` as #555's: a `units.pos` that isn't a vec2 array is
  `play.missing`, and the check's failure starts `play.missing:` and names `units.pos`. A `level` that isn't one of
  the asset IDs in the `assets` of the logic item that publishes `units.pos` is refused, and the failure's message
  holds both asset IDs.
- **Refused at check**, before any run (no run counted, no replica call playing a step), each with a failure whose
  message names the form as `side form` or `side interface`, or the bot by its key: `rules.legal` and `grid.reach` on
  a side interface (the form); a `{legal}`, `{explorer}`, `{descender}`, `{walker}` or `{kiter}` bot on one (the form
  or the bot); and a playtest whose subject is a game project's build, given as **`build: <sha256>`** in place of
  `piece` (*mine*), with a side interface (the form).
- *Mine*: **a policy's value on an actions control may be a stick entry's value**, `{stick: "left" | "right", x, y}`,
  as the track spells one (#541), beside #555's action name.
- *Mine*: the replica's plant **`side-pos-takes-vec3`** (`DEEP_DRIVE_PLANT`, the `env-plants` build): the gate takes
  a vec3 `units.pos`, reading its first 2 components.

### `side.feel` (*mine*: its input, probes, result and messages)

`runCheck('side.feel', spec)` with check.kind@1's fields as a playtest's spec has them, **`feel: {playtest}`** (the
requirement ID it names) and **`play`**: the input of that playtest, as `rules.legal`'s spec carries it. It is the
playtest plug-in's: its manifest's `checks` holds `side.feel` and its `codes` holds `side.feel`. It reads the side
form of `play.play` as locked, and the piece's step rate r from its plays. The host lets it play its probes. The
suite gives it a playtest input of one policy bot and one run, and reads of a passing result only that it passed with
no failure and carries its measures; what the host's validator asks of a passed run's count and evidence is the
implementer's to meet.

Every probe is one play of the piece from its start, at the input's seed, over the input's span, through
`deep.canvas.play`, with entries of the writer `bot` on the controls the form's `move` and `jump` actions name. Full
tilt is 64 on a coarse stick. A unit's speed at a step is its change of `units.pos` (the self row) over that step × r.

1. **The run**: one stick entry, full tilt along +x, stamped at step 1. K is the first step whose x speed is at least
   `run` − 1e-6: `to_run` reads K steps. G is the step before the first step whose y is lower than the step before
   (the last grounded step before the unit walks off what it stood on), and L the first step after G + 1 whose y isn't
   lower than the step before (the landing step).
2. **The stop**: the run's entry, and a stick entry at rest stamped at step K + 1. `to_stop` reads the steps from K + 1
   through the first step whose x speed is within 1e-6 of 0.
3. **The coyote window**, for c = 1 to W + 2: the run's entry and one jump press stamped at step G + c. The press
   jumped when y at step G + c is higher than the step before. `coyote` reads the largest c that jumped.
4. **The buffer**, for b = 1 to B + 2: the run's entry and one jump press stamped at step L − b. The press was kept
   when y at step L is higher than the step before. `buffer` reads the largest b kept.
5. **One press, one jump**: in a probe of 3 or 4, a later step on which the unit moves up by no less than the step
   before is a second jump.

A measure passes when its steps are within one step of the locked `feel`'s seconds × r. The result carries **`feel:
{rate: r, measures: {to_run, to_stop, coyote, buffer}}`**, each `{steps, want}` with `want` round(seconds × r) (for
the two times, the seconds × r unrounded). Each failing measure gives one failure: `test` the measure's name; the
message starts `side.feel:` and names the measure by that name, the rate as `<r> Hz` and a step as `step <k>`: K for
`to_run`; the step the speed first read 0 for `to_stop`; G + c of the latest press that jumped for `coyote` (G + 1
when none did); L − b of the earliest press kept for `buffer` (L − 1 when none was); and for a second jump, under its
probe's window, the step of the second jump. Before any run it takes the interface as a playtest does, so a
`units.pos` of the wrong type fails it with `play.missing`.

So a piece's fixture start must leave room for these: the self unit standing with run-up to its right, a drop off the
end of what it stands on that lasts more than W + B + 2 steps, and a span that reaches the landing.

### The pictures (*mine*: the recording)

A `play` that carries **`recording: true`** answers **`recording`**: the sha256 of an animated PNG of the frames it
kept, in step order, kept beside them at `<out>/frames/<sha256>.png`, as a shell play's recording is (#851). The
frames are the replica's own, as `play` keeps them by hash (#184). `ac6` writes its four files to `docs/evidence/939/`
and reads `tests/acceptance/939/TASTE.json`: `{issue: 939, criterion: "#939.6c301ddf", verdict: "looks_right" |
"looks_wrong", who, when (ISO 8601), files: {<name>: <sha256>}, note?}` beside the `maker` `scripts/taste.mjs` reads.

## This suite's programs

- **`side2d@1`** (`programs.ts`: `side2d()`), a library in WebAssembly text that follows the step order above with
  physics2d.lib@2's eight exports; it names physics2d.lib@2 in `implements`, so it links only when every fixture of
  that interface passes on it. `rules.ts` is the same rule in TypeScript, operation for operation, and works every
  expected value: the fixtures' worlds (`oneWayRun`, `ladderRun`, `sideMoveRun`) and the side piece (`playSide`).
- **Four planted controllers**, the same library with one fault each, linked by their own names (they implement
  nothing): `instant` sets the x speed to the stick × run; `no_coyote` takes a jump at any step in the air before the
  first jump; `keeps_buffer` doesn't spend a kept press or the window when its jump fires, so the press fires once
  more on the next step; `fixed_windows` counts 7 and 6 steps at every rate.
- **Drivers**: `rest` (each library's own fixture, #190's rule: a box at rest stays at rest), `launch` (a box
  launched under a one-way ledge, for a planted library linked by its own name and for the Oracle case), `climb` (the
  ladder fixture's first body) and the side piece.
- **The side piece** (`fixtures.ts`, `sideProgram`): one logic item, `hero`, of class figure, reading the actions
  control `pad` (the `left` stick and the action `jump`) and naming one data asset, its level in `side.level@1`. It
  makes a one-way shape or a ladder of each row of those classes, keeps the hazards, and each step folds the stick's
  entries, calls `side.move` and `step` and writes `pos`, `facing`, `alive`, `side`, `hp` and `won` (1 once its centre
  is in the exit). The level: the floor; a start ledge 2 m up from x 0 to 4, on which the unit starts at x 1; a
  ladder 3 m tall at x 10; a ledge at its top, to x 13; a higher ledge from x 14 to 18 that holds the exit; a hazard
  left of the start. Held right from step 1, the unit reaches run speed, walks off the start ledge and lands on the
  floor 39 steps later at 60 Hz. **The route** (a policy's keys, at 60 Hz): stick right at step 1, at rest at 95, up
  at 102, right at 200, a jump press at 216; the unit is in the exit at step 261.

## Criteria to tests

IDs are `scripts/proof-change.mjs`'s. Each test's name starts with its criterion's ID.

| ID | File (tests) | What it holds, and the wrong program it fails on |
|---|---|---|
| 1 `#939.9ba7b849` | `ac1-form.test.ts` (6) | `lockPlay` fills the defaults a brief leaves out. `side.level@1` is declared with its validator and twins by the pack that declares physics2d.lib@2; the validator takes this suite's level and refuses each of eight malformed ones at its byte, and each twin. On the side piece: the route's playtest passes its 2 runs, each in the exit at step 261; with `pos` a vec3 the playtest and side.feel fail `play.missing` naming `units.pos` with no step played, and on `side-pos-takes-vec3` replicas the runs start and the gate's judge fails naming `units.pos`; a game project's build, the walker, the kiter, the grid bots, `rules.legal` and `grid.reach` are each refused before any run naming the side form or the bot; a level of another hash is refused naming both hashes. Fails on: a gate that takes a vec3; a check that plays before it refuses; a refusal that names nothing |
| 2 `#939.ce272605` | `ac2-one-way.test.ts` (3) | physics2d.lib@1 unchanged (passes on the base). The `one_way` fixture's expected values are the rule's; `side2d@1` links with every fixture PASS and its box, in the fixture's bake, passes up through the ledge, peaks about 2.53 m and lands at 2.000 m within 1 mm at step 125 within 2. The planted library that fails `one_way` is refused naming the fixture, `bottom`, step 26 and 1.30 m; linked by its own name its box stops at 1.30 m and ends on the floor. Fails on: a fixture worked another way, a link with fixtures unrun, a refusal that names another step |
| 3 `#939.06b7eeb1` | `ac3-ladder.test.ts` (2) | The `ladder` fixture's expected values are the rule's; `side2d@1` links and in the fixture's bake rises at 2.00 m/s within 1%, leaves after 240 steps within 2, reads −0.08175 m/s on the next step, and its second body holds within 1 mm for 1 s. The planted library that fails `ladder` is refused naming the fixture, `speed` and step 240, reading 0; linked by its own name it reads 0 m/s for 30 steps after leaving. Fails on: gravity kept off, a climb speed carried past the top, a hold that sinks |
| 4 `#939.dce7ca86` | `ac4-side-move.test.ts` (2) | The `side_move` fixture expects the criterion's readings within 1e-9, and `side2d@1` links and reads them. side.feel passes the piece at 60 Hz reading 9 steps to run speed and 6 to stop; on the `instant` controller, which this suite's own play reads at 6 m/s after 1 step, it fails `to_run` naming step 1. Fails on: a side.feel that measures nothing or passes an instant controller |
| 5 `#939.fec0c9ce` | `ac5-windows.test.ts` (4) | On the side piece through `deep-logic bake`, at 60 Hz: a press 7 steps after the last grounded step jumps, 8 doesn't, a second press 2 steps after a coyote jump gives no second jump, a press 6 steps before the landing step jumps on it, 7 doesn't, each press one jump; at 30 and 120 Hz the same with 4 and 3, 14 and 12; the body where the rule puts it at every step. side.feel passes the piece at 30, 60 and 120 Hz reading those windows. It fails `no_coyote` (coyote, 60 Hz, step G + 9), `keeps_buffer` (buffer, 60 Hz, the second jump's step L + 1) and `fixed_windows` (coyote and buffer, at 30 Hz and at 120 Hz). Fails on: windows counted in seconds or at one rate, a press that fires twice |
| 6 `#939.6c301ddf` | `ac6-shown.test.ts` (2) | The check run: a frame of the `one_way` fixture at step 60 and of the `ladder` fixture at step 120, each on `side2d@1`, a frame of the side level under the route's policy at step 230 and that play's recording, each another frame than its start, PNGs by hash, the recording animated; written to `docs/evidence/939/`. INCONCLUSIVE without a recorded call on exactly those files; `looks_wrong` fails. The rule itself has a test |

Test count: 6 + 3 + 2 + 2 + 4 + 2 = 19, and the Oracle folder's 1.

**Passes on the base, by its nature**: `ac2`'s first test (physics2d.lib@1 unchanged) and `ac6`'s second (the taste
rule). The first fails on a change that adds the exports to physics2d.lib@1; the second on a rule that passes with no
call.

## Planted programs

| Name | Where | Criterion | The wrong program |
|---|---|---|---|
| `side-pos-takes-vec3` | `DEEP_DRIVE_PLANT` (`twins.json`) | 1 | the gate takes a vec3 `units.pos`, reading its first 2 components |
| `physics2d_from_below` | physics2d.lib@2's `planted` (`twins.json`) | 2 | a one-way shape that also blocks a body moving up into its underside |
| `physics2d_floats` | physics2d.lib@2's `planted` (`twins.json`) | 3 | gravity left off after a body leaves a ladder by its end |
| `instant` | this suite's library | 4 | the x speed set to the stick × run |
| `no_coyote`, `keeps_buffer`, `fixed_windows` | this suite's library | 5 | the three controllers the criterion names |

## Readings where the issue and the design leave a choice

- **Which major** (the brief's reading): the additions are physics2d.lib@2's, since #416 has shipped; see The surface.
- **The Oracle page's "landing at 1.03 s"** is the closed-form time; the criterion's step 126 (1.050 s) within 2 steps
  is held, which the issue's step order gives exactly.
- **"About 2.53 m"**: within 5 mm, the two places given. **"Within 2 steps"** for the landing: the fixture may leave
  steps 123 to 126 unlisted, and the bake's judge takes step 125 ± 2. For the ladder the fixture lists every step, its
  geometry leaving no tie at the top; the bake's judge takes 240 ± 2.
- **"2.667 m/s … within 1e-9"**: 8 ÷ 3, which prints as 2.667, within 1e-9, as 6.000 is.
- **"The last grounded step"** and **"the landing step"**: a step at whose start the body stands. So a press "7 steps
  after" is stamped at G + 7, and a press "6 steps before landing" at L − 6 jumps on step L, the landing step itself.
- **"Leaves at the top"**: when the body's lowest point is at or above the region's top, so a 4 m ladder from the
  floor takes 240 steps at 2 m/s; its vertical speed is then 0, which the next step's −0.08175 m/s needs.
- **"With climb at 0 on the ladder"**: a body gets on a ladder by a step whose climb isn't 0, so the fixture's second
  body climbs 60 steps first.
- **"Every check that reads it"**: the playtest and side.feel, the two kinds that take a side interface.
- **"A side interface on a game project"**: the playtest's subject given as `build`, the design's "a game project's
  build by hash"; no build is launched.
- **"Keeps the buffer after it fires (two jumps from one press)"**: a kept press only shows as a second jump if
  something lets it fire again, so the planted controller spends neither the press nor the window on that jump.
- **side.feel's "within one step"**: of the feel's seconds × the rate, so 5 steps to run speed at 30 Hz stand for
  0.15 s (4.5 steps).
- **Criterion 5's first sentences** are held on the side piece through `deep-logic`, since they speak of entries
  stamped on a track; the suite asks for no first-party fixture of the windows.

## Left to the issues #939 leans on

The walker (#273) and the kiter (#826) are held only as bots a side interface refuses by name. `controls.agree`
(#940), the assumption rows (#938), the platformer profile (#937), the jumper (#1069) and the reading (#1070) are not
read; of "a brief that names none takes these" the suite holds the defaults in the locked form.

## What the implementer adds outside these folders

Nothing in this suite's folders. Outside them: a first-party pack declaring physics2d.lib@2 with its fixtures and
planted libraries and `side.level@1` with its validator and twins, held in `deep-logic`'s binary and listed by
`first_party` with `layouts`; the side form in the playtest plug-in's lock and in the replica's gate; stick values in
a policy; the plant `side-pos-takes-vec3` in `crates/deep-replica/src/drive/plant.rs`; `side.feel` in the plug-in, its
manifest's `checks` and `codes`, and whatever lets the host play its probes; `recording` on `play`;
`docs/evidence/939/` and `tests/acceptance/939/TASTE.json` once the call is made.

## Not covered, because no criterion reaches it

Solid boxes in the library (the level's `solid` rows are the floor here); hazards beyond the piece's own rule;
regions as goals; a side.feel fixture with no drop (it should read INCONCLUSIVE, never PASS); moving along x on a
ladder; a malformed level named by a side interface; `deep_kinds`' listing of the layout and the interface; the web
player.

## Checked before the base run

Probes outside the suite (plain node scripts, deleted with the job's scratch folder) held this suite's own pieces to
the base's binaries before `BASE-FAILURE.txt` was run:

- **The base's `deep-logic`**: `side2d@1` and each planted controller assemble (about 2 KB each) and link by their own
  names with `rest` as their fixture; the bakes of `launch`, of `climb` and of the side piece at 30, 60 and 120 Hz under
  the route and under a held stick equal `rules.ts` at every step with no difference at all, for the library and for
  each planted controller; an entry stamped at step k is read by step k; a vec2 array reads `[[x, y]]`.
- **The base's `deep-drive`**: `play` of the side piece from the route's entries answers the same positions and `won`
  at step 261; a policy with a stick value is refused (`bot.policy: keys are [t, value] pairs`); a `side` interface is
  taken unread; a `{walker}` bot plays as no bot.

Not checked: anything of the implementation (none exists); physics2d.lib@2's fixtures, which don't exist yet, so
`side2d@1` has never run under them; side.feel; the planted gate; the pictures.
