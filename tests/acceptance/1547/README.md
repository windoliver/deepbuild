# Acceptance tests for #1547: the clean-rebuild fuzz holds every frame of a history, and fails if nothing was reused

Written first, from issue #1547 (its scope, its seven acceptance criteria and its proof line), the design section it
links and base commit `8e14a71eb6` ("Merge pull request #5769 …"), by a job that never saw an implementation. The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job
(design: Dogfooding).

What was read:

- Issue #1547 and its epic's pointer (#241), and #138's criteria as #138's suite states them.
- `docs/canvas-primitives.md`: Invalidation and damage (the issue's design link), Builder, Builder `extrude`: sweep
  along a curve, and Builder: uv.
- `tests/acceptance/138/` at the base (README, helpers.ts, fuzz.test.ts, twins.test.ts, budgets.test.ts): the `kit`
  call on `deep-show run`, its report (modules, parts, verdicts, failures with `code` and `module`, cases with `seed`,
  `stats`, `corpus`), the `replay` corpus file and scenario `planted` values.
- At the base, for call shapes only: `crates/deep-show/src/kit/` (mod.rs, fuzz.rs, engine.rs, manifest.rs),
  `crates/deep-show/src/main.rs` (how `planted` is read), `crates/deep-show/src/hub/schedule_options.rs` and
  `crates/deep-canvas/src/schedule/` (#854's `runs_every_node`, #896's `View::changed`),
  `crates/deep-canvas-marks/src/modules.rs` (marks2d's in-place draw list), `scripts/canvas-kit.mjs` (the quick lane),
  and in `crates/deep-canvas-scene3d/src/`: `spec.rs` and `uv.rs` (`uv0`, `uv_scale`), `stack.rs` (subdivide's `uv`
  rule, the normals modifier's `weight`), `builders.rs` (extrude's `along`) and `module.rs` (scene3d's fixtures).
  `tests/acceptance/1927/` and `tests/acceptance/441/` for slab, curve@1 and extrude item shapes.

## Run them

Each file builds `deep-show` once with its default features (`full`, as `scripts/canvas-kit.mjs` builds it), honouring
`CARGO_TARGET_DIR`, and copies it out; with `DEEP_BIN_DIR` set it runs `$DEEP_BIN_DIR/deep-show` instead. So the
folder runs alone, one file at a time; `lane.json` says so. `depth.test.ts` times the default kit call.

```sh
npm ci
DEEP_LEASE_WAIT=90 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo build --locked --bin deep-show
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 90 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/1547 --no-file-parallelism --testTimeout=1800000
node node_modules/typescript/bin/tsc -p tests/acceptance/1547/tsconfig.json
```

## The surface under test

`deep-show run` with one `kit` call, as #138's suite drives it: `{"call": "kit", "modules": [...], "parts":
["clean_rebuild"], "sequences": n}`, or `"replay": <corpus file>`, with a scenario `planted` value. No new call, no
new binary, no new kit option. What the report adds is listed under the choices below.

The replayed sequences start from one scene document built in `helpers.ts` (`sceneDoc`): a camera `cam`, two
`slab@1` items `a` and `b` with equal builder params `{size: [1, 1, 1], uv_scale: 1}` at different places, a linear
`curve@1` item `line` through three points, and `rail`, an `extrude@1` swept along `line`. Each item sits on the layer
`alpha-main`, and each patch is alpha's. The corpus file is today's shape: `{module, part: "clean_rebuild", seed,
document, patches: [{writer, patch}]}`.

### `deep-show run`: scenario `planted` values (each reachable only there)

| Value | The wrong program it must be | Criterion | What its failure names |
|---|---|---|---|
| `frame_wrong_healed_next_step` | The live session's result is wrong at step 2 of each sequence and right again at step 3, so a check of the last frame alone passes it | AC1 | a clean_rebuild `mismatch` with `step: 2` and the `seed` of a sequence the part ran |
| `in_place_skips_time_driven` | marks2d's in-place draw list update (#896) replaces the changed items' marks but skips the items whose marks change with t | AC2 | a clean_rebuild `mismatch` with `item` (an ID) and `t` (a number) |
| `runs_every_node` (#854's, reused) | The live session's frame runs every node, changed or not, so nothing is reused | AC3 | each of marks2d and scene3d reads FAIL or INCONCLUSIVE, with a `nothing_reused` failure whose `module` is that module and `stats.reused.nodes` 0 |
| `sequences_stop_short` | clean_rebuild names its depth in its stats but each sequence plays fewer steps than that depth | AC4 | the suite's depth check lists sequences of marks2d whose `steps` fall short of the named `depth` |
| `mesh_key_positions_indices` | scene3d's mesh cache keys a mesh on its positions and indices alone, so after a `uv_scale` patch it serves the old uv0 | AC5 | a `mismatch` naming the `seed`, the `step`, the `item` and `uv0`; on the replayed patch, `seed: 1547`, `step: 1`, `item: "a"` and `uv0` |
| `shared_mesh_written_in_place` | an update writes the patched item's new uv0 into the mesh it shares by content key, so the other item's uv0 changes too | AC6 | a `mismatch` of the replayed sequence (`seed: 1547`) naming both `a` and `b` |
| `sweep_keyed_on_curve_id` | the swept mesh is cached by the curve's ID, so moving a point of the curve keeps the old mesh | AC7 | a `mismatch` with `seed: 1547`, `step: 1`, `item: "rail"` |

## Criteria to tests

| ID | File (tests) | What each asserts |
|---|---|---|
| AC1 `#1547.8513ec3d` | `every-frame.test.ts` (2) | marks2d's 16 sequences pass clean_rebuild, 16 of 16 run, at a depth of at least 3 steps that every sequence plays, and `stats.compared.frames` equals the sum over sequences of their steps plus one; under `frame_wrong_healed_next_step` the module fails with a `mismatch` at `step: 2` naming a seed the part ran |
| AC2 `#1547.40f7fb74` | `time-driven.test.ts` (1) | The same 16 sequences pass unplanted; under `in_place_skips_time_driven` marks2d fails with a `mismatch` naming an `item` and a numeric `t` |
| AC3 `#1547.67ce87e1` | `reuse.test.ts` (2) | marks2d and scene3d pass with `stats.reused.nodes` above 0 and a numeric `reused.nodes` on every sequence; under `runs_every_node` each reads FAIL or INCONCLUSIVE, reused 0 nodes and has a `nothing_reused` failure naming it. Over every module of the build, a module that reused no node reads FAIL or INCONCLUSIVE with `nothing_reused` naming it, and a module that reused one isn't named |
| AC4 `#1547.cbcf2aba` | `depth.test.ts` (2) | clean_rebuild over every module of the build (2 sequences each, at the default depth) names each module's `depth`, and every sequence's `steps` equals it; then the quick lane's kit call (`{"call": "kit"}`, every module and part, the defaults) takes at most 5 minutes: one reading, logged with the load and each module's depth, stopped at 15 minutes; over 5 minutes with the 1-minute load at or above the core count it reads INCONCLUSIVE, otherwise FAIL. Under `sequences_stop_short` the same depth check lists marks2d's short sequences |
| AC5 `#1547.b8fe838e` | `scene3d.test.ts` (2) | scene3d's 32 sequences of 32 seeds pass, each played to the named depth; under `mesh_key_positions_indices` the 32 fail with a `mismatch` naming a seed the part ran, a step from 1 to the depth, an item and `uv0`, and the replayed `uv_scale` 1 → 0.5 patch on `a` passes unplanted and fails planted naming seed 1547, step 1, `a` and `uv0` |
| AC6 `#1547.ca14642b` | `shared-mesh.test.ts` (2) | Replaying `uv_scale` 1 → 0.5 on `a`: the sequence passes, `a` and `b` hold one mesh hash before the patch, `b`'s hash is the same after it, step 1 lists `b` as reused, `a` builds once from step 1 on and `b` never; under `shared_mesh_written_in_place` it fails naming `a` and `b` |
| AC7 `#1547.77bd5b50` | `sweep.test.ts` (2) | Replaying a move of `line`'s middle point: the sequence passes, `rail` builds once from step 1 on and `a`, `b` and `cam` never, and `rail`'s last mesh hash equals the one a replay starting from the moved curve builds at its first frame; under `sweep_keyed_on_curve_id` it fails with a `mismatch` naming seed 1547, step 1 and `rail` |

## Choices the issue left open

- **Steps.** A sequence's steps are its patches, time steps and view changes, counted from 1 in the order played; the
  frame before any change is step 0. A replayed corpus file in today's shape plays each patch as one step, patch k
  being step k, and replays with no patches play the start frame alone.
- **Failures.** A frame that differs from its clean rebuild keeps today's code, `mismatch`, from module and part
  `clean_rebuild`, with fields `seed` and `step`, and `item` where one item differs; `t` where the step's time
  matters. A failure "names uv0" when one of its fields holds the string `uv0`, and "names both items" when each ID is
  a field's value or in a field's list. A run that reused nothing raises `nothing_reused`, whose `module` field (the
  one every failure carries) names the module; FAIL or INCONCLUSIVE are both accepted, as the issue allows.
- **What was reused.** Each clean_rebuild case carries `reused: {nodes}`, the node results its frames reused instead
  of rerunning, and the part's `stats.reused.nodes` sums them.
- **Depth.** "The record" is the kit's report: clean_rebuild's `stats.depth` is the steps each sequence holds, and
  each case's `steps` is the steps it played.
- **Every frame compared.** clean_rebuild's `stats.compared` gains `frames`, the frames compared with their clean
  rebuild: a sequence of n steps holds n + 1 frames, the start and one after each step.
- **Per frame.** A replayed sequence's case lists `frames`, one per frame in order, each `{step, built, reused,
  meshes}`: `built` the item IDs whose mesh that frame built, `reused` those whose mesh it kept, `meshes` each meshed
  item's mesh hash. "Rebuilds once" counts the frames from step 1 on whose `built` lists the item. The curve item
  that a patch moves isn't "another item" in AC7; the camera and the two slabs are.
- **The quick lane** is read as its kit call: `scripts/canvas-kit.mjs` runs `target/debug/deep-show` of the checkout
  and writes the committed ledger, so the test runs the same `{"call": "kit"}` on its own copy of the same default
  build, with no ledger, and times that run. The depth is read from a clean_rebuild run over every module first,
  since `sequences` sets how many sequences run, never how deep each is.
- **AC1's "Today's kit passes it"** is not tested: the base doesn't know the planted program, so it refuses the
  scenario rather than passing it.

## Not tested, because no criterion asks

Pixels on the GPU, a second draw in shipped builds, the fixtures' names (the replayed document holds the shapes the
issue gives the fixtures), and that each random sequence holds at least one `uv_scale`, `uv0`, subdivide `uv` and
normals `weight` patch (the scope line; `mesh_key_positions_indices` failing the 32 random seeds needs a `uv_scale`
patch in them).

## The base run

`BASE-FAILURE.txt` holds the runs of this folder at the base, with home folders written as `~` and temp folders as
`<tmp>`. Every test fails there, each on the surface the base lacks:

- The six tests whose planted value is new (AC1, AC2, AC4, AC5, AC6 and AC7) fail because the base refuses an unknown
  `planted` value (`{"ok": false, "code": "bad_input"}`).
- AC3's two tests fail on the missing `stats.reused`, the first in its unplanted run, before it reaches
  `runs_every_node`, which the base knows.
- AC1's, AC4's and AC5's unplanted tests fail on the missing `stats.depth`, and AC6's and AC7's on the replayed case's
  missing `frames`.
- In the first run, AC4's first test failed on the 15-minute stop of the default kit call under a load of about 25,
  before it read any depth. It was corrected to read the depth first, and that file alone was run again; the second
  run in `BASE-FAILURE.txt` shows it failing on the missing `stats.depth` of `core`.
