# Acceptance tests for #4756: the 2D physics step stops rebuilding its collider and owner maps every step

Written first, blind, from issue #4756 (Scope and two acceptance criteria), the design's physics sections and base commit
`8bb1ff2e8`, by a job that saw no implementation, pull request, other branch or worktree. The implementing agent doesn't
edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

## Criteria, files and tests

| ID | File | Tests |
|---|---|---|
| `#4756.44c3b87b` criterion 1: every step hash, occurrence list, output series and bake key of a 2D world equals the merge base's byte for byte | `ac1-parity.test.ts` | 3: the world's bake equals the base's recorded answers; each of two planted wrong programs is told apart by the same comparison |
| `#4756.2e05ae8e` criterion 2: under `test-count-calls` the 2D step builds no all-collider lookup per step (`uses` counted at build only); a planted per-step rebuild is caught | `ac2-no-lookup-per-step.test.ts` | 2: the count on the real program; the same count on the planted program |

`twins.json` maps each ID to its planted names. `lane.json` runs the suite alone (it builds with cargo into this
checkout's `target/`; 480-step bakes run on a debug build). Node built-ins and vitest only.

## What the 2D world supports at the base (what criterion 1 can and can't use)

The issue says "a 2D world with joints, sensors and contacts". At the base the 2D world runs none of the first two:
`crates/deep-canvas-physics/src/doc/dims.rs` refuses a 2D world's `joints`, `forces`, `inputs`, `outputs`, `solve` and
`soft` sections, a kinematic body, an `inertia` and a shape use's `sensor` with `physics.unsupported`, and
`World2::held()` holds `joints: 0`. **This suite doesn't invent them.** It uses what the 2D world runs: static and dynamic
bodies on `circle`, `segment`, `polygon` and `chain` shapes, contact materials with tags, collision groups (a body that
collides with the floor but never with the balls), a body of three shape uses at offsets (so a use index other than 0 is
written in rows and tags), sleep (rest and wake rows), the speed cap, and every contact the step writes. "Output series" in
a 2D world is the per-body state series (`bodies`, read with `read`): the `outputs` section is refused there. If #4756 is
read to need joints or sensors, that is for the issue to say once the 2D backend runs them; the criterion 1 comparison then
extends the same way.

## The surface under test

At the base the counting build (`cargo build -p deep-physics-rapier --bin deep-physics --features test-count-calls`)
answers `{"call": "backend_calls"}` with `{"ok": true, "calls": {"build": n, "step": n, …}}` (`lib.rs`'s `tally`). Everything
below marked *(ours)* is this job's invention; the implementer builds exactly this.

- **`calls.uses` *(ours)*.** `tally("uses")` once each time the 2D wrapper (`World2`) builds an all-collider lookup of
  shape uses by `ColliderHandle`: the build-time lookup counts 1 in `World2::build`, whatever its size. A step that builds
  such a lookup counts again. An absent `uses` reads as 0. Nothing in a shipped build.
- **`calls.step`** is the base's: the count of `Backend::step` calls, read to prove the two bakes differ by 420 steps.

### Planted twins, `deep-physics --planted <name>` *(all ours; add each name to `planted.rs`'s `PLANTED`)*

| Name | Criterion | The wrong program |
|---|---|---|
| `flat_hit_speed_after_solve` | 1 | In a 2D world, `gather` reads each body's velocity, angular velocity and centre of mass after `world.step()`, not the start-of-step snapshot, so every `hit` row's `speed`, and which contacts reach `hit_threshold`, change |
| `flat_touching_never_cleared` | 1 | In a 2D world, the touching-pair set a step keeps is not cleared between steps (the stale-buffer bug of a reused buffer): a pair that touched once is "still touching", so later `contact_begin` rows for it are never written and its `contact_end` is not written when it parts |
| `flat_lookup_per_step` | 2 | In a 2D world, every step builds the all-collider lookup again (and counts `uses`); all rows and hashes stay the shipped ones |

## The worlds

`fixtures/world-2d.json`: a 2D world, 120 Hz, `solver.max_speed` 40, three collision groups, three contact materials (tags
`stone`, `rubber`, none), a static ground segment and a static chain bowl, a rubber ball, a stone ball, a pebble ghost that
passes through the balls, a raft of three shape uses (plank, wedge and pebble at offsets) that rests and sleeps and is woken
by a late ball dropped from 14 m, and a rocket fast enough to be capped. 480 steps (4 s). At the base it writes 34
`contact_begin`, 26 `contact_end`, 28 `hit` (tags `rubber` and `stone`), 3 `rest`, 2 `wake` and 1 `fault`, 94 rows.

`fixtures/base-2d.json` holds the merge base's answers to its 480-step bake with `checkpoints: true`: for each of
`step_hashes` (481), `occurrences` (94 rows), `occurrences_hash`, `bodies` (the 8 bodies' state series), `key`, `ring` and
`checkpoints`, the SHA-256 of its canonical JSON (keys sorted, `-0` kept apart from `0`). It was recorded by
`node --experimental-strip-types tests/acceptance/4756/record.mjs <merge base's target/debug/deep-physics>` on
`darwin-arm64`, twice, identical. The bake key names the platform, so on another platform the comparison is
`INCONCLUSIVE`, never a pass. The tests never write it.

## Criterion 2's measurement

One counting-build process answers `backend_calls`, bakes the world 60 steps, answers `backend_calls`, bakes it 480 steps (no
store, so it runs), answers `backend_calls`. With *u₆₀* and *u₄₈₀* the growth of `calls.uses` over each bake, the judge
holds: the two bakes' `calls.step` differ by 420 (else nothing measured); *u₆₀* ≥ 1 (the world's build counts the lookup);
*u₄₈₀* = *u₆₀* (420 more steps build none). The base has no `calls.uses`, so it reads 0 and fails the second; a program
that counts `uses` per step fails the third, which `flat_lookup_per_step` is.

## Run them

```sh
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/4756 --no-file-parallelism --testTimeout=3600000
node node_modules/typescript/bin/tsc -p tests/acceptance/4756/tsconfig.json
```

Each file builds what it drives once in `beforeAll`: `cargo build --locked -p deep-physics-rapier --bin deep-physics`
(`ac2` with `--features test-count-calls`), copied into a temp folder. Where `--locked` fails on `cannot update the lock
file` (a stale parent `.cargo/config.toml`), the helper builds with `--offline` instead and restores `Cargo.lock` with
`git checkout Cargo.lock`. No process is started but `cargo` and `deep-physics`, each waited for; none is stopped by name or
port. Nothing here times anything.
