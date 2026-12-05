# Blind redraft for #4240's third criterion: the kit's worlds and the recorded goldens check and step as at the merge base

Criterion `#4240.30291390` (its ID by `scripts/proof-change.mjs`'s `criterionId` rule): "Every world in the behavior
kit, #2242's hoop among them, and every recorded golden's document check as at the merge base, and their step hashes
are unchanged".

Written blind from issue #4240's body, its design sections (`node scripts/design-section.mjs --issue 4240`) and base
commit `64dbbd52453743d3640540b469a7e24790b2a5c3` (main, where #4240 is already implemented), by a job that never read
`tests/acceptance/4240/`, any `4240-redraft*` folder, another worktree, branch, stash, PR or diff. It replaces the
original suite's test of this criterion. The implementer doesn't edit these files (AGENTS.md, Proof).

## What was read

- Issue #4240's body; the design's physics module and Body `body@1` sections.
- At the base, for surfaces only: `crates/deep-physics-rapier/src/runner.rs` (`Run::new`, `Run::answer`, its `check`,
  `bake` and `golden` calls, the planted runner `hash_rounds_1e6`), `runner/kit.rs` (`behavior_fixtures`),
  `runner/replay.rs`, `runner/timeline.rs` (`track`); `crates/deep-canvas-physics/src/kit.rs`, `kit/fixtures.rs`,
  `kit/frames.rs`, `kit/sensors.rs`, `golden.rs` (`deep_hash`), `check.rs`, `doc/dims.rs` (the inertia law);
  `docs/evidence/2010/golden-macos.json`, `docs/evidence/2012/golden-macos.json` and `docs/evidence/2012/README.md`.
- For form only: `tests/acceptance/4401` (README, BASE-FAILURE.txt, lane.json),
  `tests/acceptance/4398-redraft-amended/lane.json`, `crates/deep-physics-rapier/tests/acceptance_4401.rs`.

## The surface

`deep_physics_rapier::runner::Run` and its JSON `answer`, as the deep-physics runner's JSON lines take it:

- `{"call": "behavior_fixtures"}` lists the behavior kit, each fixture's `name`, `world`, `steps` and `track`;
- `{"call": "check", "world": …}` answers the check's `issues`;
- `{"call": "bake", "world": …, "steps": n, "read": []}` answers the world's `step_hashes`, one per step and one as built.

Digests are `deep_canvas_physics::golden::deep_hash` over the JSON of what is read.

## Readings where the criterion leaves a choice

- **"Checks as at the merge base"** is what the check reports, never the checked `World`'s text: the reply's `ok`, its
  `code`, and each issue's `[code, severity, path]` in order. A field later added to `World`, `Body`, `Material` or
  `Solver` with a default that a world doesn't write moves none of these, so it reads as at the base. Issue wording
  (`what`) and `actual` are left out so that a reworded message is not a change of verdict.
- **"Step hashes are unchanged"** is the world's `step_hashes` from a `bake` over the fixture's own `steps` and `track`
  (a golden's `steps`, else one fewer than its recorded hashes), with nothing read out. A bake the base refused reads
  as that refusal's code and issues, so it too must stay as it was. The kit's kinematic `moves` and motor `ramps` are the
  kit runner's, not the world's, and are not applied.
- **One reading per world**: `"<check digest> <steps digest>"`, keyed `kit/<name>` (a repeated name gets `#2`, `#3`, …),
  `golden/<path under docs/evidence>` and `hoop_in_a_ball`.
- **The behavior kit** is what the runner's `behavior_fixtures` lists when the test runs. **A recorded golden** is
  every JSON file under `docs/evidence/` whose top level holds a `world` (a document, or a scene's world ID with its
  `scene`) and a `golden` with `step_hashes`: at the base, `2010/golden-macos.json` and `2012/golden-macos.json`.
- **A world the base readings don't hold** (a kit world or golden added after the base, such as #2242's when it lands)
  is judged by checking with no `error` issue and baking all its steps. A world the readings hold that is no longer
  listed is not failed: a renamed fixture is not this criterion's concern. The test fails if the kit lists no world or
  no golden is found.
- **#2242's hoop**: #2242 is not in the kit at the base, so the test does not wait for it. It carries the world the
  issue describes, a hoop's moments inside a ball: a 2 kg sphere of radius 0.5 m with `inertia: [0.25, 0.25, 0.5]`
  (½mR², ½mR², mR², a flat plate's equality, the triple #4240's bound must let through), rolling off at 1 m/s on a
  floor of friction 0.8, 240 steps. It must check with no error and bake every step, and its reading must match the
  base. Once #2242's hoop is in the kit it is judged as a kit world besides.

## Criteria → tests

| Criterion | Test | Planted twin, shown failing |
|---|---|---|
| `#4240.30291390` | `ac3_every_kit_world_recorded_golden_and_the_hoop_check_and_step_as_at_the_merge_base` | `ac3_twin_a_runner_whose_step_hashes_round_to_1e6_differs_on_a_recorded_golden`: the runner planted as `hash_rounds_1e6` steps the goldens to other hashes, and the judge names a golden. `ac3_twin_a_check_that_refuses_a_flat_plate_differs_on_the_hoop`: the real check with #4240's bound made strict (a largest moment equal to the others' sum refused), and the judge names `hoop_in_a_ball` |

The two twin tests run the judge (`differences_from_base`) against readings the real runner takes in the same run, on
the goldens and the hoop, so they need no filled readings.

## Base readings

`base-readings.json` starts as a seed with `"readings": null`. While it is null the first test prints one line
`READINGS {…}` with every reading and fails `BLOCKED`. The implementer runs the test at the base commit
`64dbbd52453743d3640540b469a7e24790b2a5c3`, puts that line's object in place of `null`, and commits the file on its own
("Fill tests/acceptance/4240-redraft-fields/base-readings.json from the base run"). The test is then expected to pass at
the base and on later commits.

## What the implementer adds outside the folder

`crates/deep-physics-rapier/tests/acceptance_4240_redraft_fields.rs`:

```rust
#[rustfmt::skip]
#[path = "../../../tests/acceptance/4240-redraft-fields/unchanged.rs"]
mod acceptance_4240_redraft_fields;
```

Cargo picks up a file in `tests/` as its own `[[test]]` target with no manifest change, unless the crate sets
`autotests = false`, when it needs:

```toml
[[test]]
name = "acceptance_4240_redraft_fields"
path = "tests/acceptance_4240_redraft_fields.rs"
```

## Run it

```sh
cargo test --locked --release -p deep-physics-rapier --test acceptance_4240_redraft_fields -- --nocapture
```

The same command without `--release` gives the same readings, more slowly (it bakes every kit world). The folder runs
alone (`lane.json`): its own test binary; nothing in it is timed.
