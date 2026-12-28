# Acceptance tests for #164, criteria 7 and 8: the replay preset beside a world that takes inputs, and a replay that changes no world step

**This folder is a blind redraft of two of #164's sixteen criteria**: 7 (`#164.5367fc5d`, the replay preset) and 8
(`#164.a8ac429e`, a replay changes no world step). It holds nothing for the other fourteen, and no Oracle folder goes
with it: the issue's Oracle page links no upstream test to either criterion. It imports nothing from another
`tests/acceptance/164*` folder, and none was in the checkout it was written in.

Written first, from issue #164 as saved for this job (its opening paragraph, Scope, Fields, the two criteria, its Proof
line and its one comment), the design sections it links and base commit `9cfbd1cd7` ("Merge pull request #3594 …"),
by a job that never saw an implementation; none existed, and no other worktree, branch, pull request, plan or session
was read. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of
this job (design: Dogfooding). Lean: one test file for the pair, since criterion 8's two plays are also criterion 7's
press during a replay; one test for each sentence that needs a play of its own, and one for each planted program.

## Files

| File | Holds |
|---|---|
| `replay.test.ts` | criterion 7 `#164.5367fc5d`, 3 tests; criterion 8 `#164.a8ac429e`, 2 tests |
| `judges.ts` | the issue's numbers, the judges, and the sets each judge must fail; nothing of the test runner in it |
| `helpers.ts` | the lab documents, the calls, the build, the runner and the reply readers |
| `twins.json` | each criterion's ID to its planted program |
| `lane.json` | the folder runs alone, reason `binary` |
| `BASE-FAILURE.txt` | the file run once at the base, and what the base was probed for first |

## What was read

- The issue as saved (title, body, its one comment) and its criterion IDs, each the first 8 hex digits of the SHA-256
  of its text as `scripts/budget-window.mjs`'s `criterionId` works it. The job had no access to the issue tracker. The
  saved copies of the issues #164 names were not read: what #492, #522, #525 and #1834 built is known here through
  their suites and their code at the base.
- `docs/canvas-primitives.md`: Time remap; Input track entries; Input track; Occurrence list; Physics output; Bake;
  Control; One word per idea. `docs/technical-design.md`: Input, occurrence, output. AGENTS.md, GLOSSARY.md. Of the
  sections the issue links, those the two criteria don't lean on were searched for the replay and not read whole:
  Scenes, physics and the canvas core; Mark set and columns; Series and decimation; Logic beside physics.
- At the base, for surfaces and conventions only: the suites `492/` (README, helpers, `replay.test.ts`), `1834/`
  (README, helpers, `ac1-fire-launch.test.ts`, `lane.json`, `twins.json`), `3036/` (README, helpers, fixtures, the
  head of judges and its planted sets, `ac3-physics.test.ts`), `522/` (README, helpers, `ac2` and `ac3`), `525/`
  (`ac4-press-and-hit.test.ts` and its press), `507/` and `169/` (a scenario on the virtual clock, a control's event),
  `3263-redraft-ac4/` (a redraft folder's README and lane file). The crates those drive: `deep-canvas-motion`
  (`remap.rs`; in `doc.rs` the remaps, their targets and the occurrence filter; in `program.rs` how a replay's
  occurrences and ends are read, and the look-ahead refusal), `deep-show` (`played.rs`, `picks.rs`' rebake,
  `track_call.rs`, `physics.rs`, `points.rs`' `world`, `input.rs`' control event, `frames.rs`' `eval`, the calls,
  the clock and `planted` in `main.rs`), `deep-play` (`derive.rs`, `worlds.rs`, `form.rs`), `deep-physics-rapier`'s
  `channels.rs`, `deep-canvas-physics` (`doc/inputs.rs`' kinds, `occurrence.rs`' `timed`), `deep-canvas`'s check of
  `time_remaps`; `scripts/` (`lanes.mjs`' lane files, `proof-runs.mjs`' `twins.json`, `wait-ratchet.mjs`,
  `throttle.mjs`' head).

Code was read only to learn the surface. Every expected value comes from the issue and the design.

## What the base already does, and these tests don't credit

The replay preset is #492's: motion compiles `map: {replay: {on, before, after, rate}}` with the defaults 2 s, 0.5 s
and 1/4, takes `document` as its target, starts a replay at each matching occurrence that comes while none runs, ends
one at a document-class entry, and reads a channel on an item under the remap at child time. A world a scene lists is
baked into the form its readers read: its occurrence list as `<world ID>.occurrences`, and each output to an item as
a channel keyed at every frame. A world input with `on: {control}` is derived from the core track's entries (#522).
The check presents a scene with the preset on `document` beside a world that takes inputs, with no issue. `world`
bakes the scene's world on the session's track as the hub holds it and answers its step hashes, its bodies' states
and its occurrences.

What the base lacks is the gap the issue's comment names: a press in a session reloads the form baked at revision
time, which took an empty track. So in a session the pressed ball never moves in a frame, no hit reaches the list the
replay reads, and no replay runs. Probed before the run on the base's own binaries (BASE-FAILURE.txt): with fire
pressed at 2.00 s the `world` call's bake holds the launch at step 240 and the ball's one hit on the floor at step 414
(3.45 s, x = 10.19 m), while every frame shows the ball at rest and the clock at parent time.

**What has run.** The file once on the base, through the throttle (BASE-FAILURE.txt): all five tests fail there, each
at an assertion of its own and none at load, in 12 s with `deep-show` fresh, at a one-minute load of 35. No
implementation exists, so no test has been seen to pass and neither planted program has run. Two things stand in for
that. The judges fail the sets planted for them, computed in
`judges.ts` from a closed-form lab of its own (each test runs them first; plain Node runs them too). And a throwaway
probe, kept outside the checkout and deleted, sent the tests' own calls to the base's `deep-show` with each press
replaced by the base's `track` call loading the entries so far, which bakes the world again on them: every judge then
passed on both plays. That probe is a guess at the change, not the change: it proves only that the expected values
are ones the base's own motion and physics reach once a session's world is baked on its track.

## Run it

```sh
npm ci                          # once, in a fresh worktree
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run \
  --root tests/acceptance/164-redraft-replay --testTimeout=600000 --no-file-parallelism replay.test.ts
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/164-redraft-replay/tsconfig.json
rm -rf tests/acceptance/164-redraft-replay/node_modules
```

The file needs one build, which it starts itself, once: `cargo build --locked -p deep-show --bin deep-show` (the full
set, no feature), debug, with `CARGO_INCREMENTAL=0` and `CARGO_PROFILE_DEV_DEBUG=0` unless set and
`/opt/homebrew/opt/rustup/bin` put first on `PATH` where it exists, honoring `CARGO_TARGET_DIR`; the binary is copied
into a temporary folder that is deleted after the file. Cargo that isn't on the machine is `BLOCKED:`, a failed test.
No workspace package is imported, so no `npm run build`. Node built-ins and vitest only.

The file starts four `deep-show run` processes, each waited for: the lab pressed once, the two labs pressed twice,
and each again under a planted program. Each bakes a 16 s world of one ball a few times and evaluates up to 30
frames. Evidence folders are temporary and deleted. Nothing here depends on wall time or load: every time is a flick
on the scenario's virtual clock, and no test waits. The folder runs alone by its own `lane.json`; nothing of it is in
`scripts/lanes-lists.mjs`.

## The surface under test

The issue names the preset, its defaults, the press, the times, the pose, the check and step hashes. It names no call.
The tests enter through calls the base already has and send documents whose fields the design and the base already
give. **The only names this job invents are the two planted programs**, marked yours below; every reading of a
sentence that the issue leaves open is listed under Readings.

### The documents' fields, as the design and the base give them

| Field | As the documents write it |
|---|---|
| The preset (Time remap) | `time_remaps: {again: {target: "document", map: {replay: {on: Filter}}}}`. No `before`, `after` or `rate`: the criterion's are the defaults |
| `on`, "the ball's hits on the floor" (Occurrence list; the filter a driver's list takes) | `{list: "lab.occurrences", kinds: ["hit"], a: "ball", b: "floor"}`; `a` is the lower of the two IDs |
| The world's input (Input track entries) | `inputs: {launch: {kind: "launch", targets: ["ball"], on: {control: "fire"}, linear: [10 cos 45°, 10 sin 45°, 0]}}`: the kind's own field, no `data` expression, so the criterion's launch needs no slider |
| The press (Control) | `controls: {fire: {kind: "press", class: "document", label: "Fire", role: "button"}}` |
| The world's output (Physics output) | `outputs: {ball: {from: "ball", read: "pose", to: "items/ball/at"}}` |

### Calls, as the base has them

One `deep-show run` scenario a process (#393), on the virtual clock (`clock: {refresh_hz: 60, lead: 0, check: 0}`),
so every call carries `at`, its arrival in flicks, and the calls come in clock order. Each document has a panel of
its own (`lab-1`, `lab-2`).

| Call | What the tests send | What they read |
|---|---|---|
| `deep_show` | `{at: 0, session, doc, document, include: ["issues"]}`, the agent's form | `outcome`, `issues` (`severity`, `code`), `notices` |
| `input` | `{at, panel, event: {type: "control", control: "fire", value: true}}`: your press, arriving at `at` | `appended`: the one entry it put on the session's input track, its `control` and its `t` |
| `eval` | `{at, doc, t, paths: ["items/clock/at/pos", "items/ball/at/pos", "items/ball/at/rot"]}` | `outcome: "evaluated"`, `values[path]`, three numbers each |
| `world` | `{at, doc, world: "lab"}` | `ok`, `step_hashes` (16 hex each; index k is the state after k steps), `bodies.ball[k].pos`, `occurrences` (each row's `step`, `kind`, `a`, `b`) |

A press is held on the path a person's press takes, as the issue's comment asks: the `input` call appends the entry
to the session's input track at the flick it arrives, and nothing hands a track to a bake. `world` is read for what
the session's world did (the launch, the landing, its step hashes), on the track as the hub holds it; the frames are
read for what the lab shows. The two must agree: a frame's ball is the world's ball.

### The planted programs (yours)

Each is one criterion's wrong program, reached only by its name through `deep-show run`'s scenario `planted`, and
changes nothing else. The base answers an unknown name `bad_input`. `twins.json` maps each criterion's ID to its name.

| Name | The wrong program | Criterion | The test that fails on it, and what its message names |
|---|---|---|---|
| **`replay_reads_world_at_parent_time`** | While a replay runs, a world's outputs are read from its bake at parent time. The replay still moves every other child: a keyed channel reads child time, the check still accepts the lab, the world launches and lands as it should. So the ball's item shows where the world's ball is now, never where it was | 7 `#164.5367fc5d` | "a planted lab that reads its world at parent time while a replay runs": the issue's-numbers judge fails with `7.44 s: the ball's evaluated pose … isn't its pose at 2.44 s`, and with no line about the time the lab shows |
| **`replay_press_skips_world`** | A press that ends a replay ends it and nothing more: the press is still an entry on the track and still ends the replay at its flick, and a world derives no input from an entry whose flick falls inside a running replay, wherever that world is baked (the session's frames and the `world` call alike). A lab with no replay is untouched | 8 `#164.a8ac429e` | "a planted lab whose press ends a replay and never reaches the world": the step judge fails once, `step 721: step_hashes[721], the state after 721 steps, is … in the play with replays and … in the same play without them` |

## The lab

Generated in `helpers.ts` from the numbers in `judges.ts`; no file on disk. Metres, seconds, +Y up.

- **The launch lab with a replay.** A scene, 16 s at 120 frames a second, requiring `scene3d` and `physics`. Its
  world `lab` is a `physics.world@1` at 120 steps a second with 4 substeps, gravity 9.81 m/s², no drag, on the
  build's own backend: a static `floor` 200 m long whose top is y = 0, and a dynamic `ball` of radius 0.1 m at rest
  on it at x = 0, never asleep, both of restitution 0 and friction 0.6. The world's one input, `launch`, sets the
  ball's velocity to (10 cos 45°, 10 sin 45°, 0) m/s on each entry of the press `fire`. Its output writes the ball's
  pose to the drawn item `ball`. The item `clock` is a box whose x is keyed from 0 at 0 s to 16 at 16 s, linear: its
  evaluated x is the time it is shown at, in seconds. The remap `again` is the preset on `document` with every
  default. A camera sees the flight.
- **The same lab without a replay**: the same document less `time_remaps`.
- **The frame rate is the world's step rate**, so the state after every step is a frame's key and a frame whose time
  is a step's reads that state with no blend between frames.
- **The floor is long** because the ball rolls on after it lands (about 4.8 m/s at the base): it is at x ≈ 70 m when
  the lab ends, still on the floor, and no second hit is written.

## Criteria to tests

Every `describe` and test title starts with its criterion's ID.

| ID | Test | What it holds | What fails it |
|---|---|---|---|
| 7 `#164.5367fc5d` | the sentence itself, the press's clause apart | One process: the lab shown, a frame at 1 s, fire pressed at 2.00 s, 25 more frames each evaluated when the clock reaches it, the frames at 7.44 s and 2.44 s sought again from the end, then `world`. The show is presented with no error issue. The press is one entry of `fire` at 2.00 s. The world's ball rests until step 240, has flown (3.54, 2.31) m half a second later within 5 cm, and hits the floor once, within a hundredth of 3.44 s. By the issue's numbers: before 3.44 s and after 13.44 s the clock reads parent time, between them 1.44 s + (t − 3.44 s) ÷ 4, the ball at 2.44 s is 0.44 s into its flight, and its pose at 7.44 s is its pose at 2.44 s. By the landing's own flick: the frame at the landing shows 2 s before it, the frame one step earlier parent time, the frame 4 s in shows the pose of the frame 1 s before the landing bit for bit, the frame four steps before the end shows one step short of 0.5 s after the landing, the frame 10 s in shows parent time and the rolling ball; each frame whose time is a step's shows the world's ball after that step within 1 mm. The sought frames equal the played ones | the base (the ball never moves in a frame and no replay runs); a replay at another rate, lead or length; a replay that starts at the press, or never ends; a world shown at parent time (planted); a lab that stalls at the replay's end; a launch at another angle, speed or step; a check that refuses the preset beside the world; a seek that shows another frame |
| 7 `#164.5367fc5d` | a press during the replay ends it at that press's flick | The lab of the two-press process below: fire pressed at 2.00 s and again at 6.00 s, about two and a half seconds into the replay. Both presses are entries, both launch, both land. The frames up to one step before 6.00 s show child time (one of them the ball a few steps into its replayed flight, at the world's place for that step), and the frames at 6.00 s, 6.5 s and 7.25 s show parent time and the world's ball, which the second press launched | the base; a replay that runs through the press; one that ends a step late; a press that ends the replay and launches nothing |
| 7 `#164.5367fc5d` | planted `replay_reads_world_at_parent_time` | The one-press process under the plant: presented, launched and landed, the clock right at every frame, and the pose sentence failing, naming 7.44 s | the base (`bad_input`); a plant that also stops the clock |
| 8 `#164.a8ac429e` | the sentence itself | One process, two documents: the lab with a replay and the same lab without, each pressed at 2.00 s and 6.00 s and evaluated at the same 12 times, then `world` of each. Both are presented, pressed, launched twice and landed twice. The first shows its replay and the second parent time throughout. The world takes 1,920 steps, and more than half its step hashes are distinct. The two plays' step hashes are equal in number and one by one. Outside a replay the two plays show the same ball, bit for bit | the base (no replay runs in the play that should have one); a press that never reaches the world beside a replay (planted); a world that stalls or steps at child time while a replay runs; a lab whose frames follow another world than `world` answers |
| 8 `#164.a8ac429e` | planted `replay_press_skips_world` | The same process under the plant: both presented, the lab without a replay launched twice, and the step judge failing once, naming step 721 | the base (`bad_input`) |

The judges fail their planted sets before each test judges a reply (`replayJudgesFailTheirPlants`,
`stepJudgesFailTheirPlants`): frames at child time pass; a world shown at parent time, a replay at full speed, no
replay, a replay from 1 s before the landing, a replay that runs through a press, a ball that never flies, a landing
at 3.6 s, a second hit, a world the second press never reaches and a world that stops stepping each fail, naming the
time or the step. No test passes on a binary that answers nothing (every reply is read for its fields), on a world
that never launches (the landing judge), or on a document with no world (`world` must answer `ok`).

## Readings where the issue leaves a choice

1. **"Lands at 3.44 s."** The issue's 3.44 s is the closed form to a hundredth: 2 + 2 × 10 sin 45° ÷ 9.81 = 3.4416 s.
   A landing is an occurrence, and a 120 Hz world writes one only on a step, 1/120 s apart, so none can fall on
   3.44 s itself. The tests take a time the issue writes to a hundredth to hold within a hundredth of a second, both
   ends counted, in whole flicks: steps 412, 413 and 414. The landing is the ball's `hit` on the floor, the
   occurrence the replay is `on`. At the base it is written at step 414, 3.45 s: the state after step 413 is the
   first under the ball's resting height, and the row is written the step after.
2. **"The lab shows child time."** Read two ways, both of which must hold: the clock item's keyed x, which is the
   time a child that isn't the world is shown at; and the ball, the world's output, which is where the world's ball
   was at that time ("Physics children read their bake at child time").
3. **"1.44 s + (t − 3.44 s) ÷ 4 from 3.44 s until 13.44 s and parent time after."** Held twice. By the issue's
   numbers: at frames more than a hundredth from 3.44 s and from 13.44 s the clock reads the issue's expression
   within 0.0076 s (three quarters of the hundredth the landing may lie off 3.44 s, and the clock's own 0.0001 s),
   and parent time within 0.0001 s outside. By the design's rule on the landing's own flick tc: the lab shows
   tc − 2 s + ⌊(t − tc) ÷ 4⌋ from tc until tc + 10 s, within 0.0001 s, with frames at tc itself, one step before
   it, four steps before tc + 10 s and at tc + 10 s. Those frames are asked for each of the three steps a landing may
   fall on, so one process reads them whichever it is.
4. **"Equals its pose at 2.44 s."** By the issue's numbers the two frames lie within 0.076 m and 0.001° (10 m/s, the
   ball's greatest speed, for 0.0076 s), and the ball at 2.44 s is where a 45° launch at 10 m/s is after 0.44 s,
   within 5 cm. By the landing's flick the equality is exact: the frame at tc + 4 s and the frame at tc − 1 s read the
   same child flick and must give the same bits, position and rotation.
5. **"The ball's evaluated pose"** is `eval`'s `items/ball/at/pos` and `items/ball/at/rot`, the item the world's
   output writes.
6. **"A press during the replay"** is the same press again, `fire` at 6.00 s. It is an entry like the first, so it
   also launches the ball, from where it rolls, and that launch lands at 7.44 s within a hundredth and starts a
   second replay. The frames stop at 7.25 s, before it.
7. **"Ends it at that press's flick"**: the frame one step before 6.00 s shows child time, and the frame at 6.00 s
   shows parent time and the world's ball after step 720.
8. **"The check accepts the preset beside a world that takes inputs"**: `deep_show` answers `presented` with no
   error issue for the lab. The base already does.
9. **"A run"** is one play of a lab in a session: its presses and its frames on the virtual clock. Each frame is
   evaluated when the clock reaches its time, with only the entries so far, as a person watching sees it. "The same
   run without them" is the same document without `time_remaps`, pressed at the same flicks in the same process.
10. **"The same step count and step hashes"**: `world`'s `step_hashes` of each play, equal in number and one by one;
    the count is 1,920, the lab's 16 s at 120 Hz, since the world keeps stepping to parent time. The test also holds
    that outside a replay both plays show the same ball, so the frames' world is the world `world` answers.
11. **The issue's opening line, "so seeking still equals playing"**: the frames at 7.44 s and 2.44 s are evaluated
    again from the end of the play and must equal the played ones.
12. **"Pressed at 2.00 s."** The press arrives at 2.00 s on the virtual clock and its entry's flick is 2.00 s, as the
    base stamps a control's event on this surface (#504). The tests hold the entry to that flick, and the launch to
    step 240, the first step at or after it.
13. **Places and times.** A frame's ball against the world's state: 1 mm, read only where the time the frame shows
    is a step's. A clock reading against the rule: 0.0001 s (an f32 channel over 16 s). The flight's place: 5 cm.

## Not tested, because no criterion here reaches it

`before`, `after` and `rate` written out, and a rate above 1 refused; `replay {control}`; a replay on a placement or
a recipe instance; `<remap ID>.active` and `.progress`; a slider's entry ending a replay, and a view-class entry not
ending one; a second matching hit while a replay runs; a reverse or a scrub refused beside the world (#492's
criterion); sound in a replay (criterion 13); the pictures of the replay (criterion 16).

## What the implementer adds outside this folder

The two planted names, reached through `deep-show run`'s scenario `planted`. Nothing else: no lanes list entry (the
folder's `lane.json` says how it runs), no budget task, no cargo feature and no new binary.
