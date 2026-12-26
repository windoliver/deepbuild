# Acceptance tests for #286, part "preskin": vertex steps before skinning, counted, bounded and checked

Written first, blind, from issue #286 ("Vertex steps before skinning: material operators that move and turn a skinned
mesh's vertices in bind space"), the design sections it links, its oracle page, AGENTS.md, the owner's surface brief
and base commit `31ee05376bc179bf1228b105e3093f2c4a4bd951` (main at 688ae8c4f2 merged with #528's morph targets), by a
job that never saw an implementation, a diff of one, or any other worktree, branch, stash or pull request. The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

| File | Criterion | Tests |
|---|---|---|
| `ac2-once-per-time.test.ts` | `#286.3afa0968`: a 10,000-vertex skinned item whose operator runs in bind space, drawn in 8 passes in one frame, runs its vertex steps on 10,000 vertices over the frame's dispatches; the planted twin that runs them in each pass's vertex stage counts 80,000 and fails | 2 |
| `ac5-bounds.test.ts` | `#286.ed06e857`: with `offset_max` 0.04 m and an operator pushing every vertex 0.04 m along its normal, every drawn vertex stays inside the item's bounds at 100 sampled t; the planted bound with ungrown bone boxes lets one escape and fails, naming the vertex | 2 |
| `ac6-normal-invalid.test.ts` | `#286.5706b22b`: a zero and a NaN `vertex_normal` each keep the vertex's own normal and raise `operator.normal_invalid` once per operator and time, while checks read the unmoved shape; the planted twin that writes the zero normal fails, naming the vertex | 2 |
| `ac8-budgets.test.ts`, `measure.ts` | `#286.d3648914`: on the reference Mac, compared with the merge base, a 30,000-vertex skinned character with a 40-step bind-space graph adds under 0.05 ms of GPU per frame | 1 |
| `helpers.ts` | the runner, the bind-space operators, the read-back readers and the vertex-step count judge, over `../../526/gpu/helpers.ts` (imported read only) | |
| `twins.json`, `lane.json`, `tsconfig.json`, `BASE-FAILURE.txt` | the planted names, the lane, the typecheck and the run at the base | |

Criteria 1, 3, 4, 7 and 9 of #286 belong to the other blind parts.

## What was read

- The issue (`gh issue view 286 --repo windoliver/deepbuild`): its body, Scope, Fields and nine acceptance criteria;
  each criterion's ID worked as `scripts/proof-change.mjs`'s `criterionId` works it.
- `node scripts/design-section.mjs --issue 286`: technical-design GPU operator; canvas-primitives Operator output,
  Operator output: vertex steps before skinning, Asset: skinned playback, Asset: meshes (with its As built (#435)).
- The oracle page `doneright/oracles/issues/286.md`: no upstream test checks any criterion.
- AGENTS.md, and the owner's surface brief for this job.
- At the base, for surfaces only: `526/gpu/` (helpers, `walker.ts`, `ac11-preskin.test.ts`, `ac14-budgets.test.ts`,
  `measure.ts`, lane, twins, BASE-FAILURE), `526/evaluation/rig.ts`, `487/` (helpers, `ac3-vertex-offset.test.ts`),
  `528/bounds/` (helpers, `ac6-bounds.test.ts`), `1988/glb.ts`, `scripts/benchmark.mjs`'s `judgeLimit`,
  `crates/deep-canvas/src/steps.rs` (step names and their arguments), `crates/deep-canvas-effects/src/graph.rs` (how an
  input names where it comes from) and `crates/deep-gpu-layer/src/view3d_reply.rs` (`counts`, `skinning`, frame
  `gpu_ms`).

## How the criteria are read

- **AC2.** The character is 526's generated walker at 10,000 vertices in 526's pass-count document (`passCountDoc`: the
  prepass, color and object ID, 3 sun cascades and 2 shadowed spots: 8 passes), its material naming a bind-space
  operator that pushes each vertex 2 mm along its bind normal. One frame with `counts: true`: the rows of
  `counts.vertex_steps` for the walker and that operator must sum to 10,000, every row's `pass` `preskin`. Under
  `vertex_steps_per_pass` the rows must be 8 passes of 10,000, 80,000 in all, and the judge must fail naming the passes
  and the 80,000.
- **AC5.** 526's walker at 2,000 vertices plays its walk; its operator pushes every vertex 0.04 m along its bind
  normal with `offset_max` 0.04. At 100 times (25 fps from t = 0), every vertex the pre-skin draws
  (`frames[i].preskin.walker`) must be its f64 reference (bind position plus 0.04 × bind normal, skinned by
  `526/evaluation/rig.ts`'s samplers and palette) within 1e-4 m, which shows the push happened, and lie inside
  `items/walker/bounds` within 1e-5 m. Under `bone_boxes_ungrown` the escape check must fail, and each vertex it names
  must be one the f64 reference puts outside the ungrown bone boxes (`rig.ts`'s `boneBoxes` and `boundsFrom`) at that
  time; a probe of the fixture found 217 to 292 such vertices at each of the 100 times, and none past the grown boxes.
- **AC6.** Two walkers of 400 vertices play the walk, side by side. Each one's operator writes `vertex_normal` as its
  bind normal turned around (`neg@1`), except at one vertex picked by its bind position (`distance@1` under 1e-4 m,
  which only that vertex meets): the zero vector for vertex 101 of `walker` (`zero_normal`), and a NaN vector (a u32
  0x7fc00000 through `bitcast@1`) for vertex 257 of `walker_nan` (`nan_normal`). At 4 times, every drawn normal must
  be the CPU evaluation's own normal turned around, except those two, which must be their own normals, within 1e-4;
  each operator must raise exactly one `operator.normal_invalid` naming its item and vertex in each frame's
  `notices`; and `items/<item>/skinned` and `items/<item>/bounds` must read byte for byte what the same document
  reads with no operators. Under `normal_invalid_written` the normal check must fail naming `walker`'s vertex 101.
- **AC8.** First, one frame with `counts: true` must run the 40-step graph once, in the pre-skin, on all 30,000
  vertices, so a change that skipped the graph can't pass the budget. Then the merge base (`git merge-base HEAD
  origin/main`) is built apart by 526/gpu's `mergeBaseGpu` (`git archive` into `target/acceptance-526-gpu-main/`, its
  own target there), and `measure.ts` runs under `scripts/throttle.mjs timed`: after a warm-up each, five rounds, the
  order alternating, of the merge base drawing the walking 30,000-vertex character without the graph and the change
  drawing it with the graph, 130 frames at 640 × 360, each run's reading the median frame `gpu_ms` of its last 100
  frames. A round's addition is the change's reading minus the merge base's, read as 0 when below it. `judgeLimit`
  judges the five additions against 0.05 ms with the rounds' idle cores and loads: PASS, FAIL, or INCONCLUSIVE off the
  reference Mac or under load.

## How to run

```
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/286/preskin \
  --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
```

Each file builds `deep-gpu` through `scripts/lease` and draws on macOS's Metal device (INCONCLUSIVE elsewhere);
`ac8-budgets.test.ts` also builds the merge base's `deep-gpu` and times both under a timed grant. Typecheck with
`node node_modules/typescript/bin/tsc -p tests/acceptance/286/preskin/tsconfig.json`.

## Planted twins

| Criterion | Name | Its wrong program |
|---|---|---|
| `#286.3afa0968` | `vertex_steps_per_pass` | runs the operator's bind-space vertex steps in each pass's vertex stage instead of once in the pre-skin |
| `#286.ed06e857` | `bone_boxes_ungrown` | builds the item's bounds from bone boxes not grown by `offset_max` |
| `#286.5706b22b` | `normal_invalid_written` | writes a zero `vertex_normal` as the vertex's normal instead of keeping its own |

## Surfaces invented here

- `counts.vertex_steps[].op` is read as the `gpu.material@1` item's ID, and rows are picked by `item` and `op`.
- The `vertex` of `operator.normal_invalid` is read as the vertex's index in its mesh primitive (the glb's vertex
  order), compared as text, so `101` and `"101"` both match.
- A normal or position in `frames[i].preskin` that isn't a number (JSON has no NaN) reads as NaN, so a twin's
  non-finite normal fails the comparison, naming its vertex, rather than the reader.
- Step arguments taken from the base's step table: `mul@1` and `add@1` of a vec3 with a number, `sub@1`, `neg@1 {x}`,
  `distance@1 {a, b}`, `lt@1`, `select@1 {f, t, cond}`, `compose@1 {x, y, z}`, `bitcast@1 {x, to: 'f32'}` of a u32
  `const@1`; inputs are named `bp` and `bn` and steps read them by name, as any input is read.
- A mesh asset item takes its material through `material: <ID>`, and the document requires `effects: '^1'` beside
  `scene3d: '^1'`, as 487's documents with operators do.
- AC8's "adds ... compared with the merge base" is read as the change's frame `gpu_ms` with the graph minus the merge
  base's without it, per round, since the merge base has no bind space to run the graph in.

## Not covered here

- AC6's "physics read the unmoved shape": no physics world is built on the skinned walker. The clause is shown only
  through the CPU evaluation (`items/<item>/skinned` and `items/<item>/bounds`, which checks read) reading byte for byte
  what it reads with no operators. A physics world whose source is a skinned mesh asset needs a soft volume (2457's
  surface), which this part's 30 minutes did not reach.
- AC2's "drawn in 8 passes" is the fixture 526 proved; the correct run reports no pass list of its own, so the 8 passes
  are read from the twin's rows.
