# Acceptance tests for #922: the fighter bot, sight against static shapes, reaction, seeded aim, listed fire, bands

Written first, blind, from issue #922 (its opening paragraph, Scope, six acceptance criteria and Proof), its Oracle page,
the five design sections it links and the base commit `5e6b5d89b` (main), by a job that never saw an implementation;
none existed, and no other checkout, branch, pull request or comment was read. The implementing agent doesn't edit these
files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding). Lean: one file per
criterion, two or three tests each. The Oracle page holds no upstream test for any criterion, so every criterion is held
to this suite's arenas, its piece and the planted programs below.

## What was read

- The issue and its Oracle page (`doneright/oracles/issues/922.md`, read: no upstream test for criteria 1 to 6).
- `node scripts/design-section.mjs --issue 922 --all`: Checks for work beyond code; Play interface `game.play@1`; Check
  input: playtest; Asset job: navigate; Control: actions: held actions and fine sticks. AGENTS.md, GLOSSARY.md.
- At the base, for call shapes only: `tests/acceptance/273` (README, helpers, programs, fixtures, ac03, ac06 to ac10,
  twins), `272` (README, helpers, shapes, ac04, ac05), `271` (level, graph), `556` (helpers), `190` and `184`
  (helpers); `packages/checks/playtest/{run,bots,band,iface}.ts`; `crates/deep-logic/src/walker.rs`,
  `crates/deep-canvas-physics/src/nav/shapes.rs` (nav.reach's level rule), `crates/deep-replica/src/drive/plant.rs`;
  `docs/adr/0087-the-walker-and-the-roamer.md`.

What the base does, which these tests don't credit: the playtest extension knows no `fighter` (bots.ts lists the
walker, the roamer and the jumper), so a fighter plays as a logic bot the replica doesn't take; the space form has no
`combat`; nothing refuses a fighter on any form; the replica takes none of this suite's plant names. What it already
does, which the tests rely on: the navigate job with `shapes: true` (#272), the replica's play of a logic piece from a
track or a policy with its checkpoints, final hash and fuel, the host's `runCheck`, `lockPlay`, and the playtest's
goals, replay, bands (`playtest.band`) and expectations (`playtest.expect`).

## Run them

```sh
scripts/lease sh -c 'npm ci && npm run build --workspaces'          # once, in a fresh worktree
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- \
  npx vitest run --root tests/acceptance/922 --testTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/922/tsconfig.json
```

The files build what #273's helpers build: `deep-logic` (#190's helper, for the layout probe), `deep-drive` with
`env-plants` (#184's helper) and #416's assembler (#939's `wat.ts`). The navigate tool runs by Node. `lane.json` sets
the folder alone and names its slow files. The first test of `ac06-refusals` calls the extension's own `runPlaytest`
with a replica that records every call and answers none, so it runs anywhere Node does; every other test plays in a
replica and is `INCONCLUSIVE` off macOS, never a pass. Nothing waits real time.

## The surface

The issue and the design name the space form's `combat: {fire, sight: {shapes, eye = 1.6, centre = 0.9}}`, the fighter
`{fighter: {to, reaction = 0.3, error = 2, max_turn = 30, fire_cone = 2, cadence = 0.1, fov = 90, range = 50}}` with
`expect` and `share`, `static.shapes@1` (#272), goals as expressions, `playtest.band`, `playtest.expect` and the policy
bot. The issue writes `centre`, the design `center`; these tests use neither (both defaults) and nothing here depends on
the spelling. **Every name below that the issue or the design doesn't give is this job's invention, marked *mine***;
the implementer builds exactly these, or a dispute goes to a blind redraft. What stays as #273's README defines it: the
space form, the walker's rows and entries, the replica's play and its `entries`, `checkpoints`, `final` and `fuel`.

### The interface these tests write (`fixtures.ts`, `arenaIface`)

- `space.combat` beside #273's fields: `{fire: "fire", sight: {shapes: <static.shapes@1 sha256>}}`; no `units.pitch`,
  so aim and shots are judged in yaw only. `space.rate` 0.01: one look unit turns 0.01° (#273's sign: +dx lowers yaw).
- `actions`: `move` (left stick), `turn` (look), `fire` (args none) on the actions control `pad`, whose one action is
  `fire` (index 0). The fire row is (2, 0, 0) in `legal.rows`, after move (0) and turn (1).
- `values: {wave, enemies_alive}` for the win goal `wave >= 3 && enemies_alive == 0`.
- The fighter's fire entry is the press `{action: 0, repeat: 0}` on `pad` with the writer `bot`, stamped at the next
  step; "chosen at step c" is read as stamped at c + 1, the step after the state it read.
- **"The world's static shapes now"** (*mine*): the piece holds no physics world, only its logic item, so the world
  is the one the space form's `nav` graph was baked from, and its static shapes' hash is that graph's `source`. A
  `sight.shapes` asset whose source differs is refused before any run, the refusal naming both hex hashes. The logic
  item names the sight asset among its `assets`, so only the source differs.
- **A field interface** (*mine*): the base has no field form; `{field: {cells, size}, actions, legal}` stands for one,
  and the fighter on it is refused naming the field form.

### Planted fighters (*mine*: the names)

`DEEP_DRIVE_PLANT` names of the `env-plants` replica, as #273's walker plants are; the issue's "planted fighter in the
plug-in's conformance kit" is reached the same way. `twins.json` lists them by criterion.

| Name | Criterion | The wrong program |
|---|---|---|
| `fighter-skips-sight` | 1 | treats every alive enemy in `fov` and `range` as visible, never testing the segment against the shapes |
| `fighter-reaction-in-steps` | 2 | waits ceil(`reaction` × 60) steps at every step rate |
| `fighter-error-by-step` | 3 | draws each shot's yaw and pitch errors by hash(the run's seed, the step) |
| `fighter-ignores-listing` | 5 | writes its fire entry whether or not the piece lists the fire row |

The planted pieces of criterion 4 are this suite's own: the wave arena with fire damage 0, and with no hp lost.

### The judges (`helpers.ts`)

This suite's own replay of each run's track (`stateOf`) reads every unit's `pos`, `yaw`, `alive` and the piece's
`shots` and `shot_yaw`. `firesThroughWall` names each fire entry chosen at a step whose eye-to-centre segment meets a
static solid, by run and step; `reactionEarly` the run and the step of a first fire chosen sooner than
ceil(reaction × rate) steps after the first step the enemy is visible (alive, the segment clear, within ±45° and 50 m);
`errorsDiffering` the first shot number, in run order, whose yaw error differs on the shifted twin; `firesStampedIn`
each fire entry stamped at steps 201 to 261, by its step; `fuelDiffering` the first step whose logic fuel differs from a
policy bot's play of the same entries. The playtest itself names the band and the run for criterion 4.

## The piece and its arenas

**The piece** (`programs.ts`, *mine*): one logic item `arena` reading `pad`, its units in arrays of 1 + the most
enemies at once: unit 0 the player at the origin (it never moves; the look turns it), the rest enemies (side 1). Each
step it turns the player by the look, and on a fire press while the player lives counts a shot (`shots`, i32) and keeps
its yaw after that step's turns (`shot_yaw`, f64); a shot hits the nearest alive enemy in front whose position lies
within 0.3 m of the shot's horizontal line, for `damage`. It writes `pos` (vec3), `yaw` (f64), `alive`, `side`, `hp`,
`rows`, `count`, `wave`, `enemies_alive`, `shots` and `shot_yaw`. Sine is its own series, so it has no import.

**Arenas** (`fixtures.ts`), each world baked by the navigate job at cell 0.5 m with `shapes: true`:

- **wall** (criteria 1, 2): a floor and a wall box 3 m tall and 6 m wide (x −3 to 3, z 4.75 to 5.25); one enemy at
  (0, 0, 10) walking along +x at 1 m/s from step 0, at 60 Hz and at 120 Hz. Its eye-to-centre segment clears the wall
  once x passes 6.316 m (step 378 at 60 Hz, 757 at 120 Hz), at a bearing of 32°, inside the fov. Fire does no damage.
- **range** (criteria 3, 5): an open floor and one still enemy at (0, 0, 10) that fire never harms; the twin's enemy
  appears one step later (step 1), so every fire entry shifts one step; the listing twin lists no fire row at steps
  200 to 260.
- **waves** (criteria 4, 5): an open floor; wave 1 of 4 enemies at step 0, then 6, then 8, each spawned in the step
  the last one dies, 12 m from the player on an arc of ±20° ahead (*mine*), 40 hp each (*mine*), walking at the player
  at 3 m/s until within 1.5 m, then hitting for 10 of its 100 hp every 0.5 s (*mine*); fire does 10. Planted: fire does
  nothing; the player never loses hp. A model of the fighter run 2,000 times over these numbers won every run strong
  (reaction 0.25 s, error 1.5°) and none weak (1.0 s, 10°), so the criterion's bands leave room for any faithful fighter.

## Criteria to tests

IDs are `scripts/proof-change.mjs`'s rule over each criterion's text.

| # | ID | File (tests) | What it holds |
|---|---|---|---|
| 1 | `#922.71327612` | `ac01-sight` (2) | 20 runs: no fire chosen through the wall, a fire once clear in each; `fighter-skips-sight`: the judge names the run and the step |
| 2 | `#922.a090dbe1` | `ac02-reaction` (2) | first fire ≥ 18 steps after first visible at 60 Hz, ≥ 36 at 120 Hz; `fighter-reaction-in-steps` at 120 Hz: sooner than 36, the judge names the run and the step |
| 3 | `#922.f6be1e72` | `ac03-error` (2) | 20 × 50 shots, yaw-error SD in [1.8°, 2.2°]; the shifted twin's first fire one step later and every shot's error the same; `fighter-error-by-step`: they differ, the judge names the first shot |
| 4 | `#922.105ee6fe` | `ac04-bands` (3) | strong wins ≥ 14 of 20, weak none, the playtest passes; fire dead: the strong fighter fires in each run, and `playtest.band` on bot 0 naming win and [0.7, 1]; no hp lost: the first `playtest.expect` names bot 1's first winning run |
| 5 | `#922.5aba796a` | `ac05-replay` (3) | 20 wave runs replay to the same checkpoints and final, fuel equal to a policy bot's; no fire stamped 201 to 261; `fighter-ignores-listing`: one there, named by its step |
| 6 | `#922.c5eaf20d` | `ac06-refusals` (2) | grid, field and fire-less space interfaces refused at check with no replica call, naming the form or `fire`; a stale sight asset refused before any run, naming both hashes |

## Readings where the issue and the design leave a choice

- `fire_cone` 0.1° in criterion 3, so a shot's measured yaw error is the drawn one and not the cone's slack.
- 20 runs where a criterion says 20, 1,000 shots as 20 runs of 50; 2 runs elsewhere.
- "Fails, naming the run and the step / the first shot / the entry": this suite's judges, as #273's: the playtest has no
  rule that reads sight, reaction, two plays' errors or the listing.
- The first fire's choice is counted from the first step this suite's sight test finds the enemy visible.

## What the implementer adds outside this folder

The space form's `combat` and its refusals, the fighter in the playtest extension and wherever its play runs, its
deep_kinds listing, and the four `DEEP_DRIVE_PLANT` names.

## Not covered, because no criterion reaches it

`units.pitch`; `eye` and `centre` other than their defaults; a space interface without `sight`; `max_turn`, `cadence`,
`fov` and `range` other than their defaults; the fighter's walk between fights.

## At the base (`BASE-FAILURE.txt`)

See the file: the run, each file's result and why.
