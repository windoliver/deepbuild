# Blind redraft of #3030's criterion 4: the cost query and the refusal on the scene with every pass on

Written from issue #3030 (its body, scope, criterion 4 and proof line), the design sections it links, AGENTS.md and
base commit `f982cff48a` ("Merge pull request #5180 …"), by a job that never saw an implementation of #3030 or the
first draft of these tests. Nothing here edits the first draft; which suite holds criterion 4 is a person's call on the
swap. The implementing agent doesn't edit these files (AGENTS.md, Proof).

## Why a redraft

The first draft's scene with every pass on held a shadowed `light.spot@1` but named no `light_policy` and no sky
shafts, and expected a `scene3d.local_shadow` row. The design's document envelope says a document that names no
`light_policy` "keeps the sun's fixed filter and draws no local shadow map" (`docs/canvas-primitives.md`, the
`light_policy` field), and the base's `crates/deep-canvas-scene3d/src/sets.rs` `policy` gives such a document no
local shadow slots. Criterion 3 says a document is charged a pass only when it turns that pass on, so the scene here
turns each of the 13 on the way the design says the renderer does.

## What was read

`gh issue view 3030`; `node scripts/design-section.mjs --issue 3030` (The cost model, Meter and degrade ladder,
Registry and seal: registries, Document check, Numbers version 0 has to hold); `docs/canvas-primitives.md`'s Document
envelope (`light_policy`), Light policy: cascades and local shadows, Look `look@1`: ao and local tone mapping, and
Instance `instance@1`'s cull; at the base, `crates/deep-canvas/src/cost.rs` (`Coefficients::get`, `estimate_by`),
`crates/deep-canvas/costs.json`, `crates/deep-canvas/src/budget.rs`, `crates/deep-canvas/src/document/check.rs`
(`budget_check`: `over_budget`, its `ids` the estimate's top three), `crates/deep-show/src/query.rs` (`cost_reply`),
`crates/deep-show/src/scene3d/look.rs` (a document's look read from the evidence store by its asset),
`crates/deep-canvas-scene3d/src/module.rs` (the registered pass names), `sets.rs`, `scene.rs`, `spec.rs`, `inset.rs`,
`mirror.rs`, `dof.rs`, and `crates/deep-scene3d-render/src/lib.rs` and `module.rs` for when each pass runs and the
time a pixel each declares; `tests/acceptance/4631/`, `4818/`, `1801/`, `1719/`, `166/`, `446/`, `468/` and `506/` for
call and fixture shapes.

## What the base does

`Coefficients::get` answers a pass with no term with zeros, and the estimate charges every pass of a module to any
document that draws one of its kinds. `costs.json` prices four of scene3d's passes (`scene3d.geometry`,
`scene3d.output`, `scene3d.shadow` and the object-ID writes inside geometry). So `deep_query` `what: cost` lists a row
for each of the 13 at 0 ms, and a showpiece whose 13 passes would put it over 10 ms is presented.

## The scene with every pass on

`everyPassScene(size, look)` in `helpers.mjs`, a `showpiece` naming the look asset `every-pass@1`, held in the
evidence store by its hash. How each of the 13 is turned on:

| Pass | Turned on by |
|---|---|
| `scene3d.cull` | `crowd`, an `instance@1` of 300 elements (above 256 they're culled on the GPU) |
| `scene3d.depth_pyramid` | the same culled list, tested by the camera's occlusion (on unless a view turns it off) |
| `scene3d.light_clusters` | `glow`, a `light.point@1` with `fill: true` |
| `scene3d.ao` | the look's `ao: {radius: 0.5, strength: 1, samples: 8, resolution: half}` |
| `scene3d.cascade` | the shadowed key sun with `cascades: 4` over solids that name materials |
| `scene3d.local_shadow` | `light_policy: {shadowed: {spots: 1}}` with `lamp`, a `light.spot@1` with `shadow: true`, in a class from a work product up |
| `scene3d.mirror` | the material `glass` with `mirror: {plane: mirror_floor}` on the plate `mirror_floor` |
| `scene3d.water` | the material `lake` with `water: {}` on the plate `pond` |
| `scene3d.dof` | `focus`, an `effect@1` of kind `dof` focused at 12 m |
| `scene3d.inset_view` | `screen_view`, an `inset@1` on `screen#screen` with `view: {camera: side}` |
| `scene3d.inset_unlit` | `decal`, an `inset@1` with content projected down onto `block` with `shading: unlit` |
| `scene3d.flare` | `flare`, an `effect@1` of kind `flare` from the lights |
| `scene3d.local_tone` | the look's `local: {strength: 0.5, detail: 1.2}`, off its identity |

## Criterion 4 and its tests

| Part | Test |
|---|---|
| The query | `query.test.mjs`: the scene at 960 × 600 is presented, and `deep_query` `what: cost` holds a row for each of the 13 with its `gpu_ms` and `gpu_mb`, every `gpu_ms` above 0, its rows complete, and the rows' `gpu_ms` and `gpu_mb` summing to the estimate's totals within 1% |
| The refusal | `refusal.test.mjs`: the same scene at 3,456 × 2,234, full screen on the Mac15,7's display, is refused with `over_budget`, and its top three (`ids`, at most three) names one of the 13 |

"None of the 13 reads 0" is read as the time: the scope says only a pass with targets of its own states bytes per
pixel. The refusal's document is the query's at a larger size, so its items cost the same and only the passes' pixels
grow; at the base it is presented (`BASE-FAILURE.txt`), which shows the base's priced passes and items keep it under
the class. Neither test names a planted program: the issue names none for this criterion, and each fails on the base.

## Run them

```sh
npm ci --ignore-scripts         # once, if node_modules is missing
node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/3030-redraft-ac4 query.test.mjs --testTimeout=600000
node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/3030-redraft-ac4 refusal.test.mjs --testTimeout=600000
```

Each file builds `cargo build --locked --bin deep-show --no-default-features --features full` (debug, with
`CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0`, `CARGO_TARGET_DIR` defaulting to this checkout's `target/`), copies
the binary to a temporary folder and runs `deep-show run` with a temporary HOME and evidence store, deleting them.
Nothing reads a GPU or a clock. `BASE-FAILURE.txt` is each file's run at the base.
