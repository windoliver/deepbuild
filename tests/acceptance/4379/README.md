# Acceptance tests for #4379: the VBD soft-body solver and flat binary physics checkpoints

Written first, from issue #4379 (its Scope, four acceptance criteria and Proof line) and the owner's binding comment of
Dec 7, 2026 (the VBD solver in `crates/deep-physics-vbd` becomes the soft@1 solver for live ropes, cloth and soft volumes
behind the physics backend interface; the upstream engine's soft bodies are retired; it keeps rigid bodies and joints),
the design sections it names and base commit `9162d8f7b1` ("Merge pull request #4897 …"), by a job that never saw an
implementation; none existed, and no other worktree, branch, pull request or plan was read. The implementing agent
doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- The issue and its comments, live with `gh issue view 4379 --repo windoliver/deepbuild --comments`; #4039's body (open,
  no suite at the base) for what its tests would be.
- `node scripts/design-section.mjs --issue 4379`; `docs/technical-design.md`'s Physics line and the Decided rows the
  owner's comment overrides; `docs/canvas-primitives.md`: World and backend `physics.world@1` (the backend interface's
  `checkpoint()` and `restore()`), Force (`wind`, `aero_triangles`, `applies_to`), Checkpoint ring, Bake, Golden.
- At the base, for the surfaces this suite extends: `tests/acceptance/524/` (the labs, `soft@1`, `check`'s `soft`,
  `seek` and goldens on `{scene, world}`, the soft cube `jelly`), `2012/` (the lane's linux/amd64 image, `onLane`,
  `matchFailures`), `2010/`, `2009/` (the `deep-physics` build and protocol), `522/` (`stack`), `4393/` and
  `4393-redraft-speed/` (a probe crate built against the checkout and the merge base, timed grants, `judgeLimit`),
  `docs/evidence/2012/README.md`; `crates/deep-physics-rapier` (`Cargo.toml`, `lib.rs`'s `checkpoint`/`restore`,
  `runner.rs`'s base64/JSON checkpoint, `build.rs`), `crates/deep-canvas-physics/src/backend.rs` (`Backend`,
  `Checkpoint`, `Targets`, `Canonical`) and `doc.rs` (`read`); `scripts/benchmark.mjs` (`judgeLimit`, `fingerprint`,
  `idleMark`, `idleSince`), `scripts/throttle.mjs`, `scripts/proof-change.mjs` (criterion IDs), `scripts/lane-x86.json`.

## Run them

```sh
npm ci                                      # once, in a fresh worktree
colima start                                # once, if Docker is down (ac2)
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_TARGET_DIR=$PWD/target NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 240 -- npx vitest run --root tests/acceptance/4379 --testTimeout=600000 --no-file-parallelism
npx tsc -p tests/acceptance/4379/tsconfig.json
```

`lane.json` runs the folder alone. What a run builds: `deep-physics` (#2009's helper, once a file); for ac2 the two
planted `deep-physics` builds on this Mac and, in the #1983 lane's pinned image as linux/amd64 (`--pull never`, the
checkout read-only, caches under `target/acceptance-2012-linux/amd64/`, `--network none` for every run after a build),
the real build (#2012's `onLane`) and the planted builds (`--target-dir /target/planted-<plant>`); for ac3 and ac4 the
probe `probe/main.rs` in release, twice: against the checkout's crates (`target/acceptance-4379/probe-change/`) and
against the merge base's (`git archive` of `Cargo.toml Cargo.lock crates vendor packages/contracts packs` into
`target/acceptance-4379/base-<sha>/`, built at `probe-base/`), each `--offline` with its tree's lock and its tree's
`[patch.crates-io]`, under a `build` grant. Timings run `measure.mjs` under a `timed` grant: one warm-up, then five runs,
each with its loads and idle cores. Gates: no arm64 Mac, Docker down or the lane's image missing is `BLOCKED:` (#2012's
helpers); a timing judged off a reference Mac at rest is `INCONCLUSIVE:` and fails, never passes.

## The surface under test

Every name below that the issue or the design doesn't give is this job's invention, the smallest the criteria need. The
implementer builds exactly these, or a dispute goes to a blind redraft.

- **`deep-physics`'s `runtime`** answers `soft_solver` beginning `deep-physics-vbd` (the crate the issue names), the
  solver that steps every soft body in the shipped build.
- **Wind on a cloth.** A `forces` entry `{kind: "wind", velocity, gust, coupling: {kind: "aero_triangles",
  coefficient}, applies_to: ["banner"]}` on the banner lab's world is admitted and pushes the soft body: its step
  hashes leave the windless banner's within 120 steps. This is the issue's "aerodynamic drag/wind" and the "wind banner".
- **Goldens, seeks and bakes** are the base's calls (#2010, #2012, #524) on `{scene, world: "lab", track}`, unchanged,
  now with the soft bodies on VBD.
- **Planted solvers**: two cargo features of `crates/deep-physics-vbd`, each changing nothing but what it names, reached
  as `cargo build --locked -p deep-physics-rapier --bin deep-physics --features deep-physics-vbd/<feature>` (so
  `deep-physics-vbd` is a dependency of `deep-physics-rapier`):
  - **`test-hashmap-order`**: the solver iterates its constraints (each colour's batch) in the order of a
    `std::collections::HashMap` with its default `RandomState`;
  - **`test-fused-multiply-add`**: the solver's multiply-adds are fused (`mul_add`) when compiled for a target with
    fused multiply-add in hardware (aarch64) and left as a multiply then an add on baseline x86_64, as fast-math
    contraction does.
- **The probe** (`probe/main.rs`, a crate of this folder) reaches the physics module through the backend interface the
  issue keeps: `deep_canvas_physics::doc::read(&Value) -> Result<World, _>`, `deep_canvas_physics::backend::{Backend,
  Checkpoint, Targets}` (`build`, `step(&[], &Targets::default())`, `canonical()`, `checkpoint()`, `restore()`), and
  `deep_physics_rapier::Rapier: Default + Backend`, the backend that holds rigid bodies and VBD soft bodies together.
  `Checkpoint.state` is the checkpoint's bytes. `probe cost <world.json> <steps> <repeat>` steps a world, then times
  `checkpoint()` and `restore()` into a freshly built world `repeat` times, reporting the bytes, the times and whether
  the restored world's canonical state, and its next step's, equal the straight run's bit for bit; `probe steps
  <world.json> <steps>` times each step. Built against the merge base with its feature `json-base64`, a checkpoint is the
  base runner's form: the JSON text `{step, backend, features, state: base64(bincode)}`, parsed and decoded back.

## Criteria to tests

IDs are `scripts/proof-change.mjs`'s. Each title starts with its criterion's ID.

| ID | File (tests) | What it asserts | What fails it |
|---|---|---|---|
| 1 `#4379.f5b0c8a5` | `ac1-bincode.test.ts` (2) | No `[[package]]` named `bincode` at 1.x in the workspace's `Cargo.lock`; twin: the same judge finds `bincode 1.3.3` in the lock at `9162d8f7b1` | bincode 1 still resolved by any member |
| 2 `#4379.59701363` | `ac2-cross-machine.test.ts` (3) | `soft_solver` is VBD; wind moves the banner. The rope bridge lab, the wind banner and the soft-volume jelly (#524's soft cube, kicked at step 360): goldens of 600 steps recorded on this Mac (macOS, aarch64) replay on this Mac and on Linux x86_64 (`machines: different`, PASS, same key and runtime digest, every step hash equal); on each machine a bake into a store, then a `seek` to step 330 playing 270 steps, forks from the checkpoint at or before 330 and its step hashes equal the golden's from there to 600. Twins: each planted feature, built on both machines, records goldens on this Mac that fail on Linux x86_64 under the same key, step for step, for all three worlds | soft bodies still on the upstream engine; wind ignored; any step differing across machines, straight or after a fork; a planted solver the golden can't catch |
| 3 `#4379.f889cd69` | `ac3-cloth-budget.test.ts` (2) | `soft_solver` is VBD; `check` reads the 32 x 32 net's 1,024 particles; through the probe, a checkpoint after 600 steps is at most 65,536 bytes and restores bit for bit; on a reference Mac at rest, five runs each: p95 of 600 steps at 120 Hz at most 1.5 ms, p95 of 200 checkpoint + restore roundtrips at most 50 us. Twin: the merge base's net (on the upstream engine's soft bodies) is caught by the checkpoint judge | a slow solver or codec, a fat checkpoint, a checkpoint that drops state |
| 4 `#4379.c0ff1c74` | `ac4-rigid-checkpoint.test.ts` (2) | A 200-box pile (#522's `stack(5, 8, 5)`, `parallel_islands: false`) after 120 steps: the checkout's checkpoint at most a fifth of the merge base's bincode 1 + base64/JSON bytes, restoring bit for bit; on a reference Mac at rest, five runs of p50 roundtrip here over p50 at the merge base, each at most 0.2. The #2009, #1918, #1919, #1921 suites and any `tests/acceptance/4039*` folder unchanged from the merge base, and their checkpoint files (`2009/ac4-interface`, `1918/ac1-channel-targets`, `1921/ac5-seek-columns`) pass | the old codec kept; under 5x; an edited or broken kept suite |

Test count: 2 + 3 + 2 + 2 = 9.

## Readings where the issue leaves a choice

- **"Across the entire workspace"** is the workspace's one `Cargo.lock`, which resolves every member; the twin is the
  lock at this suite's base, where bincode 1.3.3 is.
- **"Soft-volume jelly"**: no jelly lab exists at the base, so the jelly is #524's soft cube, whose volume is `jelly`,
  run on its scene with its launch. **"Wind banner"**: the banner lab with a wind on its cloth.
- **"Straight-run and seek-after-fork"**: straight is `golden_verify`'s own step hashes; the fork is `seek`, which
  restores a checkpoint and steps forward (Bake: only a fork re-simulates). Both are compared with the golden recorded
  on macOS, on both machines.
- **"Linux x86_64"** is the #1983 lane's image as linux/amd64 on this Mac (Golden: it counts as the other architecture
  for CPU checks).
- **"-ffast-math FMA"**: Rust has no fast-math flag, and `f32::mul_add` is correctly rounded on every target, so a
  plant that fused everywhere would match across machines. Fast-math contraction fuses only where the hardware has the
  instruction, so the planted build fuses on aarch64 and not on baseline x86_64. The HashMap plant uses std's random
  per-process order, which no golden can repeat.
- **The cloth's budgets** are the solver's own, measured through the backend interface in a release build (opt-level
  3), with no rigid body in the world: p95 over the 600 steps of each run, and p95 over 200 roundtrips; "checkpoint +
  restore" is `checkpoint()` then `restore()` into a freshly built world.
- **"Rigid-body checkpoint size and roundtrip time … vs full-world bincode@1 + base64/JSON"**: measured on both sides
  in the same test through the same probe, the merge base's checkpoint in the form its runner writes (base64 of the
  bincode state inside JSON); size is bytes, time the p50 roundtrip. At the base the pile's checkpoint is 2,234,566
  bytes in that form (1,675,830 bytes of raw bincode state), so a change passes at or under 446,913 bytes; the base's
  roundtrip time wasn't read (no timed grant within the hour, BASE-FAILURE.txt) and is read beside the change's on
  every run.
- **"Preserving … tests unchanged"**: no file of those suites differs from the merge base, and the files of theirs that
  take, restore or seek a checkpoint still pass; #4039 has no suite at the base, so any `tests/acceptance/4039*` folder
  the merge base holds by then is held unchanged.
- **Criterion 4's twin** is the merge base itself: run there (BASE-FAILURE.txt), the checkout's probe is the merge
  base's, its bytes equal and the 5x judge fails.

## Not tested, because no criterion reaches it here

Tetrahedral volume constraints by name, pins and attachments by name, two-way rigid contact coupling by name, #4296's
cage meshes, offline cloth bakes, `postcard` versus a hand-written writer, the parallel-islands checkpoint path, #4039's
own criteria, wasm32 goldens of soft bodies.

## What the implementer adds outside this folder

- `crates/deep-physics-vbd` with the two planted features above, a dependency of `deep-physics-rapier`, and the
  `soft_solver` name; bincode 1 out of `Cargo.lock`.
- Nothing in `scripts/lanes-lists.mjs`: `lane.json` here says how the folder runs.

`BASE-FAILURE.txt` is the run at the base.
