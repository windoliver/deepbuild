# Acceptance tests for #4240, criterion 3: the kit's worlds and the recorded goldens check and step as at the merge base

Written blind, from issue #4240's body (its opening paragraph, Scope, four acceptance criteria and Proof line) and base
commit `1dd40ad06a66033116e361d65cf9477624fc6047` (main), by a job that never saw an implementation, a diff of one, the
issue's other acceptance folders, or any other worktree, branch, stash or pull request. Only the issue's third
criterion is this folder's; the other three are not tested here. The implementing agent doesn't edit these files
(AGENTS.md, Proof); a dispute goes to a blind redraft (design: Dogfooding).

## What was read

- The issue body, and its third criterion's ID as given by `scripts/proof-change.mjs`'s criterionId rule:
  `#4240.30291390`.
- The design: `node scripts/design-section.mjs --issue 4240` answers BLOCKED for a closed issue, so the two sections
  the issue links were read by anchor: `docs/technical-design.md#the-physics-module` (Behavior kit; Bake and golden)
  and `docs/canvas-primitives.md#body-body1`.
- `AGENTS.md`, `GLOSSARY.md`.
- At the base, for surfaces only: `crates/deep-canvas-physics/src/kit.rs`, `kit/fixtures.rs` (`kit::all()`,
  `world`, `material`), `kit/rolls.rs` (`roll_hoop_inertia`, #2242's hoop), `check.rs`, `golden.rs` (`step_hash`),
  `doc/dims.rs` (the `inertia` reader); `crates/deep-physics-rapier/src/runner.rs` (`Run::new`, `Run::answer`: the
  `check` and `bake` calls), `runner/posed.rs`, `runner/replay.rs`, `runner/timeline.rs` (the call's `track`).
- The recorded goldens: every file in `docs/evidence` holding a `physics.world@1` document beside the `golden` a
  `golden` call records (`bake_key`, `runtime_digest`, `step_hashes`): `docs/evidence/2010/golden-macos.json` and
  `docs/evidence/2012/golden-macos.json`. Other evidence files that list step hashes hold no golden and no document.
- For form only: `tests/acceptance/4401/` (README.md, BASE-FAILURE.txt, lane.json),
  `tests/acceptance/4398-redraft-amended/lane.json`, `crates/deep-physics-rapier/tests/acceptance_4401.rs`.

## The surface

The deep-physics runner as a library, `deep_physics_rapier::runner::Run`, the one every `deep-physics` call line goes
through: `{"call": "check", "world": …}` for a document's check issues and `{"call": "bake", "world": …, "steps": n,
"track": …}` for its step hashes. The worlds are the behavior kit's, `deep_canvas_physics::kit::all()` (each fixture's
`world`, `steps` and `track`), and the two recorded goldens' `world`s, each baked for as many steps as its golden
holds hashes past step 0.

The file is a cargo `[[test]]` target of deep-physics-rapier: `crates/deep-physics-rapier/tests/acceptance_4240_redraft_kit.rs`
includes `kit_and_goldens.rs` by `#[path]`, as `acceptance_4401.rs` includes 4401's. That crate links both the kit and
the runner, so it is the smallest surface holding both a world's check and its step hashes.

## Readings

- "Checks as at the merge base": a document's check gives the same issues, each by its code and path (warnings
  included), and a refused document stays refused, a clean one clean. The wording of an issue's `what` is not held.
- "Their step hashes are unchanged": the step hashes of every step a document's bake takes, from step 0 to its last,
  held through one digest (the first 16 hex of the SHA-256 of the hashes joined by commas); `null` where the bake is
  refused.
- "As at the merge base": the base commit here already holds #4240, so the readings recorded at this base stand for the
  merge base's (`base-readings.json`, one entry per kit fixture and per golden, keyed by fixture name or golden path).
  For the goldens the recorded `step_hashes` themselves are held as well, hash for hash, since those were recorded
  before #4240.
- The planted twin is a reader that also holds a declared inertia to its body's shape and mass, the law the Scope puts
  out of this task: a single-sphere body's moments at most a solid ball's 2/5·m·r². It refuses #2242's hoop (a hoop's
  moments, m·r², inside a ball) with `out_of_range` on `bodies/ball/inertia` and so never steps it.
- The goldens declare no inertia, so the golden test's twin is the runner's own planted `hash_rounds_1e6` (#2010's
  runner that hashes each float rounded to 1e-6): a step that hashes differently, which must fail both goldens.

## Criterion → test → twin

| ID | Test | Twin |
| --- | --- | --- |
| `#4240.30291390` | `every_kit_world_and_recorded_golden_checks_and_steps_as_at_the_merge_base` | `planted_reader_holding_moments_to_a_solid_ball_fails_the_kit_reading_on_the_hoop` |
| `#4240.30291390` | `every_recorded_golden_checks_clean_and_steps_to_its_recorded_hashes` | `planted_runner_hashing_floats_rounded_to_1e6_fails_the_recorded_goldens` |

## Run it

```sh
PATH=~/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 30 -- cargo test --locked -p deep-physics-rapier --test acceptance_4240_redraft_kit
```

Dev profile. The folder runs alone (`lane.json`, binary). The base's run is in `BASE-FAILURE.txt`.
