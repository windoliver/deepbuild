# Acceptance tests for #4010: reusable groups of material steps, `op.group@1`

Written blind, without sight of any implementation, from issue #4010 (Scope, Fields, four acceptance criteria, Proof line),
the design text the change adds (`docs/canvas-primitives.md`: GPU operator: groups; Operator output: `slab_mask` and the
`aov` target; Material: slabs: `op`; Export: path-traced finals), the design sections around it and the base commit
`0f03ae920f`. No other branch, worktree or pull request was read, and no upstream renderer's tests. The implementer never
edits these files; a dispute goes to this job's blind redraft (AGENTS.md, Proof).

Read for patterns: `tests/acceptance/4008/` (a raster frame and a final in one run, `live` on the noop backend, the form of
these files), `4009/`, `178/`, `431/`, `485/` and `4744/` (operators as items, `use@1`). Read at the base for what its calls
take and answer, never for an expected value: `crates/deep-gpu-layer/src/view3d_args.rs`, `view3d_reply.rs`,
`crates/deep-canvas/src/steps.rs` and `crates/deep-canvas-effects/src/{check.rs, check/inner.rs, graph.rs, module.rs}`; and
for the redraft below also `check/procedural.rs`, `values.rs`, `emit.rs`, `graph/read.rs`, `crates/deep-canvas/src/{budget.rs,
cost.rs, document/check.rs}`, `crates/deep-canvas-scene3d/src/{light/slabs.rs, module.rs, passes.rs, spec.rs}`,
`crates/deep-gpu-layer/src/live.rs` and `tests/acceptance/4009-redraft-fixtures/README.md`.

## Criteria to tests

IDs are the first 8 hex digits of the SHA-256 of each criterion's text, trimmed, whitespace collapsed, the leading
`- [ ] ` dropped. `twins.json` maps each ID to its planted programs.

| AC | ID | File | Tests | Planted twin |
|---|---|---|---|---|
| 1 | `#4010.935b097d` | `agreement.test.ts` | weathered metal nested 3 groups deep: base color, roughness, normal and slab mask of the raster frame's `aov` and the final's within 1e-3 at 99.9% of 128 × 128 pixels, and each as the graph gives it | `final_lowers_its_own_graph` |
| 2 | `#4010.2bdd6c2c` | `refusals.test.ts` | G1 -> G2 -> G1 refused with `op.group_cycle`, depth 5 with `op.group_depth`, each naming the call's step, depth 4 admitted; 4 nested heavy groups past the figure class refused with `cost_understated` or `over_budget`, by what they declare | criterion 4 |
| 3 | `#4010.608dee43` | `folding.test.ts` | the same weathered metal, folded and as flattened: the raster frame's and the final's `pixel_hash`, `linear` and four `aov` hashes are equal | `folds_in_half_precision` |
| 4 | `#4010.573af821` | `refusals.test.ts` | criterion 2's budget check on the planted build says that the heavy groups which declare a cost within the class are admitted | `group_steps_uncounted` |

## The surface under test

Everything runs through `deep-gpu run`, built with the test seam.

- **A group** is an item `{kind: "op.group@1", params: {about, inputs, outputs, steps}}`, its fields under `params` as a
  `gpu.material@1`'s are. A call is `{op: "use@1", args: {name: <group's item ID>, <socket>: …}}`, read as `<call>.<output>`.
- **A slabs material with an operator** is `{kind: "material.slabs@1", params: {slabs, op: <gpu.material@1 item ID>}}`.
- **The aov** is read from `view3d` with `"aov"` in `targets`, in a raster call and in a final. `frames[0].aov` is
  `{base_color, roughness, normal, slab_mask}`, each the SHA-256 that names `<sha>.f32` in `out`: little-endian RGBA f32,
  row by row from the top. `base_color` is read in lanes 1 to 3, `roughness` in lane 1, `normal` in lanes 1 to 3 (world
  space) and `slab_mask` in lanes 1 to 4, the lowest slab first. The lanes left over aren't judged.
- **A frame's hashes** are those of `frames[0].pixel_hash`, `frames[0].linear` and the four `aov` files.
- **The check** is `live` on the noop backend: a session's `state` (`live` or `refused`) and `issues`. An issue names a step
  or an operator when its ID is in any field but `fix`. For the cycle, either of its two calls may be named.
- Finals run with `--ray-verdicts` planting `{"hardware": "yes", "emulated": "no"}`, as #178's do. A final that differs from
  its raster frame by more than 0.33 EV is refused by the base (`final.match`).

## Programs run with `deep-gpu run --planted <name>`

| Name | What it does |
|---|---|
| `final_lowers_its_own_graph` | wrong: the final's function is lowered from a second graph, in which `smoothstep@1` is the straight ramp clamp((x − lo) ÷ (hi − lo), 0, 1); the raster shader keeps the document's |
| `group_steps_uncounted` | wrong: the check's cost and limits count the operator's own top-level steps alone, and what its groups hold counts nothing |
| `folds_in_half_precision` | wrong: each folded step's value is rounded to half precision (f16) before it becomes a literal, in raster and in finals |
| `graph_drawn_as_flattened` | right, and the yardstick of criterion 3: the graph is drawn as flattened, with nothing folded and nothing dropped, in raster and in finals |

Criterion 3's un-optimized evaluation is a planted program and not the same graph written by hand without groups, since the
design folds and drops after flattening, in every operator: a graph written by hand would be folded too.

## Expected values and how they were read

- **Criterion 1.** 1e-3 is taken on every lane, and a pixel counts as differing when any of the four outputs differs, so at
  most 16 of 16,384 pixels may. The part is one face that fills the frame, turned 35° about the vertical, so its world,
  object and view spaces differ and no pixel is at a silhouette. The second half of the test keeps two equal but empty or
  constant targets from passing: the wear read from the mask must vary by 0.5 across the face, and with it base color is
  metal + (rust − metal) × wear, roughness 0.26 + 0.6 × wear, the mask [1, 1 − wear, 0.5 × (1 − wear), 0], and the normal a
  unit vector at 1 ÷ √(1 + (0.4 × wear)²) from the face's own. `base_color` and `roughness` are the lowest slab's.
- **Criterion 2.** The figure class has 1 ms of operator time, which at 1,000 × 1,000 pixels is 1 ns a pixel. The heavy
  groups are 4 deep: each of the first three calls the next 3 times and the fourth holds 16 `voronoi_3d@1`, so 432 are
  drawn a pixel, about 15 ns at the base's calibrated weight, in under 2,048 flattened steps. Declaring 0.9 ns understates
  that by more than 25%: `cost_understated`. Declaring 100 ns is past the class: `over_budget`. Depth 4 with one
  `voronoi_3d@1` and the same 0.9 ns is admitted, so neither nesting nor the material is what is refused.
- **Criterion 3.** The graph has constants to fold (2.6 × 1.3 passed through two sockets, 0.7 × 0.3 + 0.05), and unread
  steps to drop (a ridge noise no caller reads, and a whole call whose output nothing reads). Neither 0.26 nor 3.38 is a
  half-precision number, so the twin shows that a folded value does reach the pixels.
- **Where the texts differ.** The issue writes `steps: [step]` and the design `steps: {step ID → step}`: the tests follow the
  design. Criterion 2 gives no code for the budget: the codes are the design's. `op.group_socket_type` is in the issue's
  Fields and in no criterion, so nothing here tests it.

## Redrafted before it landed: fixtures the base check accepts

The first draft's operators would have been refused by rules of the base that have nothing to do with the issue, so no right
program could have passed. Every step of every fixture was then read once against those rules. The criteria, thresholds,
planted names and what each test judges are as they were; only `weathered.ts` and `refusals.test.ts` changed.

| First draft | Now | The base's rule |
|---|---|---|
| a step named `P` | `place` | a step ID is lowercase letters, digits and `_` (`graph.rs`, `steps`) |
| `position@1` with no argument | `space: "world"` | position takes `space: world` (`check.rs`) |
| `weathered.ts`: position goes into the groups as it is | `near_the_face`, position clamped to ±100 m, goes in | position's proven range is all of f32, so `mul@1` by the cells per meter could overflow (`values.rs`, `operator.value`). The part is 6 m wide at the origin, so the clamp changes no pixel |
| `weathered.ts`: a socket and a step named `scale` | `cells_per_m` | `scale` is one of the argument names read as a literal, so a name given to it isn't bound to a socket or a step (`graph.rs`, `LITERAL_FIELDS`) |
| `refusals.test.ts`: calls named `level_1_calls_2_0` | `calls_2a` | a step ID has at most 64 characters (`graph.rs`, `ident`), and the design's flattened name of the deepest step, `<call>__<step>` at each level, had 74. It now has 47 |

The depth test expects the refused call by its new name, `calls_5a`. It is the same call: the one in the fourth group that
reaches the fifth. `refusals.test.ts` gives its groups the position unclamped, since only `voronoi_3d@1` reads it, whose
range is bounded whatever the point.

This was read, not run: no build has checked or drawn these documents yet.

## Run them

```sh
npm ci --offline --ignore-scripts --no-audit --no-fund
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 10 -- npx vitest run --root tests/acceptance/4010 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/4010/tsconfig.json
```

Each file builds `deep-gpu` through `scripts/lease` into this checkout's `target/`. A build with no grant reads
`INCONCLUSIVE`. Off macOS, or on an adapter that grants no ray queries, the drawing tests read `BLOCKED`. Neither passes.

## At the base

By its source, every test fails at the base: it has no kind `op.group@1`, no `aov` target, none of the `op.group_*` codes
and none of this change's planted names. The suite was not run there, since the build got no grant in 10 minutes.
`BASE-FAILURE.txt` says what was run and what each file would read.
