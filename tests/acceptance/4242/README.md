# Acceptance tests for #4242: two weights over a pulley in dynamic mode, measured three ways

Written first, blind, from issue #4242 (its title and body), the four design sections it links and the base commit
`9df3de1ee4` (origin/main), by a job that never saw the work; none was in what it could read. The implementing agent
doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

The issue is a spike: a reading, not a change to the wrapper, the caps or the kit. Its work is kept in
`docs/spikes/4242/` (record, report, draft, worlds) and `spikes/4242/` (the probe's own code), as #4284's and #2435's
are, and these tests read what is kept there. Every acceleration, error, stretch, drift, µs a step, seek verdict and
worked answer is worked out here from the record's own rows (masses, gravity, ground points, samples, inertias, ratio,
torque, hashes, steps and seconds), never taken on the spike's word (invariant 1). A missing record, report, row, world,
lock or draft is a failure or `BLOCKED`, never a pass (invariant 2). The issue sets no accuracy a way must reach: a
reading far from its answer passes as long as the table shows it with its error. No test runs the probe, cargo or a
binary, and none takes or judges a time.

## What was read

- Issue #4242: title and body (Scope, four acceptance criteria, Proof, Runs on). No comment and no pull request.
- The design through `node scripts/design-section.mjs --issue 4242`: The physics module (`docs/technical-design.md`),
  Joint `joint@1`, World and backend `physics.world@1` and Kinematic solve (`docs/canvas-primitives.md`).
- At the base, for names, shapes and conventions only, never for an expected value: `AGENTS.md`, the ADR on comments,
  `GLOSSARY.md`; `crates/deep-canvas-physics/src/caps.rs` (`dynamic_couplings`, the declared sentence on these joints)
  and `check.rs` (the refusal); `crates/deep-canvas-physics/src/doc/reads.rs` (`Coupling`: a gear's `of`, driving hinge
  first) and `src/kit/fixtures.rs` (the kit's world: 120 Hz, 4 substeps, g 9.81); `crates/deep-physics-rapier`'s
  README and `src/kinematic.rs` (a gear holds its second hinge's coordinate at `ratio` × its first's; a pulley holds
  `|a − ground_a| + ratio × |b − ground_b|`); `tests/acceptance/4284/` with `docs/spikes/4284/`,
  `tests/acceptance/2435/` with `spikes/2435/`, `tests/acceptance/4373/`; `scripts/proof-change.mjs` (`criterionId`),
  `scripts/twins-lint.mjs`, `scripts/alone-lint.mjs`.

## Files

| File | Criterion | What it holds |
|---|---|---|
| `ac1-pulley-table.test.mjs` | AC1 `#4242.d9c21a5f` | the nine-row pulley table worked from the samples, the worlds and the probe's source and lock, and its planted twins |
| `ac2-seek-and-step-time.test.mjs` | AC2 `#4242.78aab400` | each way's seek to step 30 against play by step hash and its step time on the reference Mac17,10, and its planted twins |
| `ac3-gear-table.test.mjs` | AC3 `#4242.7125a23b` | each way's gear-pair row, measured against worked or a plain line, and its planted twins |
| `ac4-recommendation.test.mjs` | AC4 `#4242.842971e1` | the recommendation, its drafted task and the design line's call, and its planted twins |
| `spike.mjs` | all | reads the record, report and attached files; the fits; one check a criterion, each returning its problems |
| `example.mjs` | all | a well-formed spike in the shape below, with made-up numbers |
| `planted.mjs` | all | `caught`: the example reads clean and a planted copy of it fails as named |
| `BASE-FAILURE.txt` | all | the suite's run at the base: each criterion BLOCKED with no record, each planted twin caught |

Each test file holds two tests: the criterion's, on `docs/spikes/4242/`, and `planted for ACn`, which runs the same
check on wrong spikes (each an edit of `example.mjs`'s) and requires each to fail naming what its criterion names,
after the well-formed example reads clean.

## How to run

```sh
node scripts/throttle.mjs test --wait 30 -- node --test tests/acceptance/4242/
```

Node 24 and `git` on `PATH`; nothing built: no cargo, no binary, no network. Git is read for the design and the caps
at the record's `main` (`git show <main>:<path>`, with every `GIT_*` variable stripped). The suite takes well under a
second. There is no `lane.json`: nothing here starts a binary, times anything or shares a resource.

## The record the implementer writes

`docs/spikes/4242/record.json`, the report `docs/spikes/4242/README.md`, and, when a way is recommended, the draft
`docs/spikes/4242/draft.md`. Worlds go under `docs/spikes/4242/` or `spikes/4242/`; the probe's code goes in
`spikes/4242/`. Names below that the issue doesn't give are this suite's choice and a requirement on the implementer.
Other fields are allowed and not read.

```json
{ "main": "<full hash of the main commit the readings ran on>",
  "machine": { "model": "Mac17,10", "chip": "Apple M5 Max", "cores": 18 },
  "probe": { "source": ["spikes/4242/src/main.rs", "..."], "lock": "spikes/4242/Cargo.lock" },
  "g": 9.81,
  "pulley": [
    { "way": "rope", "m1": 2, "m2": 1, "world": "docs/spikes/4242/worlds/rope-2.json",
      "ground": { "heavy": [0.25, 2, 0], "light": [-0.25, 2, 0] },
      "samples": [ { "t": 0, "heavy": { "p": [0.25, 1, 0], "v": [0, 0, 0] }, "light": { "p": [-0.25, 1, 0], "v": [0, 0, 0] } }, "..." ] } ],
  "seeks": [ { "way": "rope", "step": 30, "play": "<step hash played to step 30>", "seek": "<step hash after a seek to step 30>" } ],
  "step_times": [ { "way": "rope", "world": "docs/spikes/4242/worlds/rope-2.json", "steps": 6000, "seconds": 0.3,
                    "load": { "start": 12.4, "end": 11.9 } } ],
  "gear": [ { "way": "rope", "cannot": "<one plain line: why this way can't join two hinges>" },
            { "way": "force", "ratio": 2, "torque": 1, "inertia_a": 0.02, "inertia_b": 0.05,
              "samples": [ { "t": 0, "b": 0 }, "..." ] } ],
  "recommendation": { "way": "coupling", "fields": ["ratio", "of"], "caps": "<the caps() sentence, ending in a full stop>",
                      "fixtures": ["<kit fixture>", "..."], "draft": "docs/spikes/4242/draft.md" },
  "design_line": { "line": "Gear, rack, pulley and path run only in kinematic mode", "call": "put to the owner",
                   "proposed": "<the line the owner is asked to put in its place>" } }
```

- Ways are `rope` (a rope of `soft@1` over a static peg of friction 0), `force` (a force of the wrapper's own between
  two bodies and their ground points, from the state before the step) and `coupling` (a coupling inside one
  articulation). Every table row names its way in a cell holding exactly that word.
- `main`: the 40-hex commit the readings ran on; the design line and the caps are read there.
- `probe.source`: the probe's files, each under `spikes/4242/` or `docs/spikes/4242/` and not empty. `probe.lock`:
  the Cargo.lock it built with (under those folders, or the workspace's `Cargo.lock`), pinning `rapier3d` at
  `0.36.1` and at no other version.
- `g`: gravity's size in m/s², down along −y. Each pulley run's answer is (m1 − m2) g ÷ (m1 + m2) worked from its own
  `m1`, `m2` and `g`, and must round to the issue's 3.270, 6.540 or 8.876 (within 0.0005).
- `pulley`: one run for each way and `m1` of 2, 5 and 20 with `m2` 1 (kg): nine runs. `world`: the world it ran,
  attached as JSON whose `step_rate` is 120 and `substeps` 4 (at its top level, or the first object below that holds them). `ground`: the point where
  the string leaves the pulley above each weight (m). `samples`: one at every step from t = 0 to 0.5 s, 61, sample k
  at k ÷ 120 s, each giving the heavy and the light weight's `p` (the point the string holds it by, which the probe
  puts at the weight's centre of mass, m, y up) and `v` (its velocity, m/s). The first sample is the fixture: both
  ground points 2 m up, both weights 1 m up, 0.5 m apart across, at rest.
- `seeks`: one a way, `step` 30 (0.25 s at 120 Hz), the step hash playing to it and the step hash after a seek to it.
- `step_times`: one a way, for one of that way's pulley worlds stepped alone: `steps` stepped in `seconds`, with the
  1-minute load average at its start and end, read on the record's `machine`, whose `model` must be `Mac17,10`
  (another reads BLOCKED).
- `gear`: one row a way, either `cannot` (a single line) or a run: `ratio` as `joint@1` reads it (the second hinge's
  coordinate is `ratio` × the first's; 2:1 is a size of 2 or 0.5), `torque` the motor's 1 N·m on the first hinge,
  `inertia_a` and `inertia_b` each body's moment about its own hinge's axis (kg·m²), and `samples`, one at every step
  from t = 0, sample k at k ÷ 120 s, each giving `b`, the second hinge's coordinate in rad.
- `recommendation`: `way` is one of the three, or `null` with `why`. With a way: `fields` (the document fields),
  `caps` (a sentence `caps.rs` doesn't already hold at `main`), `fixtures` (the kit fixtures) and `draft`, a path
  under `docs/spikes/4242/`.
- `design_line`: `line` is quoted from `docs/canvas-primitives.md` or `docs/technical-design.md` at `main` (white space
  collapsed) and says kinematic. With a way recommended, `call` is `put to the owner` with `proposed`, a different
  line; with none, `call` is `confirmed`.

## What the tests work out

- The heavy weight's acceleration: the least-squares fit of y = c0 + c1 t + c2 t² to its 61 heights, a = −2 c2 (m/s²,
  down positive). Its error is 100 × (a − answer) ÷ answer, in %, signed.
- The string's length at a sample: |heavy p − ground heavy| + |light p − ground light|. Its greatest stretch is the
  largest |length − first length| over the samples, in mm.
- The pair's energy at a sample: Σ m (½ |v|² + g y) over the two weights. Its drift is 100 × (last energy − first
  energy) ÷ (m1 g × (first heavy y − last heavy y)), in % of the heavy weight's fall, signed. A heavy weight that
  doesn't fall gives no drift a table can show.
- µs a step: seconds × 10⁶ ÷ steps. A seek is `equal` when its two hashes are, else `differs`.
- The gear pair's second hinge: the least-squares fit of b = c0 + c1 t + c2 t², α = 2 c2 (rad/s²). Its worked answer is
  ratio × torque ÷ (inertia_a + ratio² × inertia_b). Its error is 100 × (α − worked) ÷ worked, in %.

## The report and the draft

`docs/spikes/4242/README.md`, Markdown, with three tables. Numbers may carry units or `%`; order of columns is free.

- Pulley: a row for each run with a cell `<way>` and a cell `<m1>:1`, and numbers giving its acceleration (within
  0.002 or 0.2%), the issue's answer (within 0.0005), its error % (within 0.02 or 1%), its greatest stretch in mm
  (within 0.05 or 1%) and its drift % (within 0.01 or 1%).
- Seeks and step times: a row for each way with a cell `<way>`, a cell `equal` or `differs` as its hashes are, its µs
  a step (within 1%) and its load at the start (within 0.1).
- Gear pair: a row for each way with a cell `<way>` and either its `cannot` line in a cell, or numbers giving α and
  its worked answer (each within 0.001 or 0.5%) and its error % (within 0.02 or 1%).
- With no way recommended, the report holds `why`; with one, it holds `proposed`.

`docs/spikes/4242/draft.md`, the following task's body as this repo's issues are written: its first line a `# ` title,
a `### Scope` section, a `### Acceptance criteria` section with at least one `- [ ] ` line, each of `fields` and
`fixtures` in backticks, and the `caps` sentence word for word.

## What isn't asserted

That the runs were taken as the record says, on the backend's soft body, force or articulation it names: a test reads
kept files and can't rerun the probe or re-time a step. That a hash is the wrapper's step hash. That the proposed
fields, caps sentence and fixtures would work, or that the kit lacks a fixture of the same name: the following task
proves those. Which way the spike recommends, and how near any reading comes to its answer.
