# Acceptance tests for #3030: a pass with no coefficient costs nothing at check

Written first, from issue #3030 (its body, scope, six acceptance criteria and proof line), the design sections it
links (`node scripts/design-section.mjs --issue 3030`: The cost model, Meter and degrade ladder, Registry and seal:
registries, Document check, Numbers version 0 has to hold) and the base commit `f982cff48a` ("Merge pull request
#5180 …"), by a job that never saw an implementation; none existed. The implementing agent doesn't edit these files
(AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

## What was read

`AGENTS.md`; issue #3030; the design sections above; `docs/canvas-primitives.md` Instance `instance@1`, Light and
the light policy, Inset and Inset: projected, Look `look@1` (the document's `look: {asset}`), for how a document turns
each pass on. At the base: `crates/deep-canvas/costs.json`; `crates/deep-canvas/src/cost.rs` (`Terms`,
`priced_at_nothing`, `Coefficients::get`, the per-pass loop of `estimate_by`); `crates/deep-canvas/src/registry/priced.rs`
(the seal's `pass_priced_at_nothing`); `crates/deep-canvas/src/document/check.rs` (`over_budget` and its `ids`);
`crates/deep-canvas-scene3d/src/module.rs` (the pass names it registers), `spec.rs` (`light.sun@1`, `light.point@1`,
`light.spot@1`, `material@1` `mirror` and `water`, `effect@1` `dof` and `flare`, `instance@1`, `display@1`),
`inset/schema.rs`, `mirror.rs`, `water.rs`, `look.rs`; `crates/deep-canvas-effects/src/module.rs` (`PASSES`);
`crates/deep-scene3d-render/src/module.rs` (each pass's declared `ns_per_px`); `crates/deep-show/src/main.rs` (the
scenario's `planted`, an unknown value answering `bad_input`), `frames.rs` (the registry reply's `passes` and
`costs`), `query.rs` (`cost_reply`), `scene3d/look.rs` and `evidence.rs` (a look asset read from the evidence store);
`tests/acceptance/4631/`, `4631-redraft-ac5/`, `4818/`, `1801/`, `1562-redraft-ac2/`, `166/`, `418/` and `465/` for
their surfaces and documents.

## What the base does

The base build registers 22 scene3d passes and 10 effects passes (32, where the issue read 17 and 10 at `736300c4b`).
`costs.json` prices three of scene3d's (`geometry`, `output`, `shadow`) and five of the effects module's; a name the
file lacks is `Terms::default()`, all zeros, the seal refuses only a pass the file prices at nothing, never one it
lacks, and the registry lists such a pass with `terms: {}`. The estimate charges every pass a module registers to any
document that draws one of the module's kinds, so every scene3d document is charged `scene3d.shadow` (0.05 ns a pixel)
and nothing for a mirror, depth of field, ao, water or cascades. No term says where it came from. The scenario's
`planted` names no `charges_every_pass`, so a run that sets it answers `{"ok": false, "code": "bad_input"}`.

## The surfaces these tests drive

- **The seal:** `deep-show run` (the build's own coefficients) or `deep-show run --costs <file>`, with one
  `{"call": "registry"}`. A sealed build answers `ok: true`, its registry reply listing `passes` (each with its
  `module`) and `costs` (each pass's sealed `terms`). A refused file answers one line `{"ok": false, …}` that names what
  it refuses.
- **The estimate and the query:** a scenario with `{"call": "deep_show", …, "include": ["issues"]}` and
  `{"call": "deep_query", "what": "cost", "by": "gpu_ms", "cap": 1000}`: its `totals` (`gpu_ms`, `gpu_mb`) and its
  pass rows (`{pass, gpu_ms, gpu_mb}`). A refusal is `deep_show`'s `outcome: "refused"` with an `over_budget` issue
  whose `ids` are its top three.
- **A term's charge at a size:** `ns_per_pass + ns_per_px × px + (px × rw_bytes_per_px ÷ 10⁶) × us_per_mb × 10³` ns
  (`us_per_mb_above` from `step_mb` up, as The cost model's Traffic says) and `bytes_per_px × px` bytes, from the terms
  the same run's registry seals.
- **A term's source:** a `source` field in each term of `crates/deep-canvas/costs.json`, `"measured"` or `"declared"`;
  a declared term's figure is its `ns_per_px`.
- **The planted estimate (AC3):** the scenario field `planted: "charges_every_pass"`, an estimate that charges every
  pass a module registers to any document that draws one of its kinds, as the base does.

## The documents

`boxUnderASun` (helpers.ts): a `camera@1`, an 8 × 0.1 × 8 m `mark.box@1` floor with `material: floor_mat`, a 1 m box,
and a `light.sun@1` with `shadow: false`, in a look asset (`look: {asset: look-3030@1}`, put into the evidence store
by its hash) with `ao: none`, at 1280 × 720 in the `export` class. Each pass the criteria name is turned on by:

| Pass | How the document turns it on |
|---|---|
| `scene3d.mirror` | `floor_mat`'s `mirror: {strength: 0.8, blur: 0, plane: floor}` |
| `scene3d.dof` | an `effect@1` with `kind: dof`, `dof: {focus: box}` |
| `scene3d.ao` | the look's `ao` at its defaults |
| `scene3d.water` | `floor_mat`'s `water` with one wave |
| `scene3d.cascade` | the sun's `shadow: true, cascades: 4` |
| `scene3d.local_tone` | the look's `local: {strength: 0.5}` |
| `scene3d.flare` | an `effect@1` with `kind: flare` |
| `scene3d.cull`, `scene3d.depth_pyramid` | an `instance@1` of 300 elements |
| `scene3d.light_clusters` | a `light.point@1` with `fill: true` and a finite `range` |
| `scene3d.local_shadow` | a `light.spot@1` with `shadow: true` |
| `scene3d.inset_view` | an `inset@1` with `view: {camera: cam2}` on a `display@1`'s screen |
| `scene3d.inset_unlit` | an `inset@1` with `project: {onto: floor, shading: unlit}` |

`withEveryPass` turns on all thirteen.

## Criteria and tests

| Criterion | Test | Planted |
|---|---|---|
| AC1 | `ac1-seal.test.ts`: the shipped build seals, and its registry gives every scene3d and effects pass it registers a term that prices something (a time a pixel above the 0.0001 ns floor, or a fixed part, item, vertex or traffic term), the issue's 13 and 5 among them | the shipped file with `scene3d.mirror` removed, written by the test: `deep-show run --costs` refuses it, naming `scene3d.mirror` |
| AC2 | `ac2-estimate.test.ts`, one test a pass: the box under a sun with the pass on estimates more GPU time and memory than without, at least by the pass's sealed term at 1280 × 720, and its cost row charges that term | none named |
| AC3 | `ac3-charged.test.ts`: the box under an unshadowed sun is charged none of `scene3d.shadow`, `scene3d.cascade`, `scene3d.local_shadow`, `scene3d.colored`, and the box under a sun with four cascades and no mirror isn't charged `scene3d.mirror` | `planted: "charges_every_pass"` fails, naming `scene3d.shadow` and `Unshadowed box`, `scene3d.mirror` and `Mirrorless shadowed box` |
| AC4 | `ac4-query.test.ts`: cost on the scene with every pass on lists each of the 13 with GPU time above 0, its rows summing to the totals; a showpiece at 3024 × 1964 is presented as a box and refused with every pass on, `over_budget` naming one of the 13 among its top three | none named |
| AC5 | `ac5-sources.test.ts`: each term in the shipped `costs.json` says `source: measured` or `declared`, and `scene3d.ao`, `mirror`, `inset_view`, `dof` and `water` are declared at the render side's 0.6, 0.5, 0.5, 0.4 and 0.3 ns a pixel (the figures the issue quotes from `crates/deep-scene3d-render/src/module.rs`) | the shipped file with a declared `scene3d.ao` of 0.9 ns a pixel, written by the test: the seal refuses it, naming `scene3d.ao`, 0.9 and 0.6 |
| AC6 | docs-only: proven by diff review and the docs lanes; no test | |

The planted files of AC1 and AC5 are written by the tests into a temporary folder from the shipped
`crates/deep-canvas/costs.json`. AC3's planted estimate lives behind the scenario's `planted` mechanism, which the
implementation adds; at the base the name is unknown and the scenario answers `bad_input`.

## Run them

```sh
npm ci --ignore-scripts         # once, if node_modules is missing
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/3030 <file>.test.ts --testTimeout=600000
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/3030/tsconfig.json
```

Each file builds `sh scripts/lease cargo build --locked --bin deep-show` (debug, `CARGO_TARGET_DIR` defaulting to this
checkout's `target/`), copies the binary to a temporary folder and fails each test with the build's error if it
failed. Nothing reads a GPU or a clock: every check runs on any Mac. Every test writes into its own temporary folder
and HOME, and deletes them. `--root` keeps vitest off the checkout's root `vitest.config.ts`, which imports
`@deepbuild/config-eval` and fails to start where that package isn't built.

`BASE-FAILURE.txt` is the run at the base, each file once: every test fails, each for its criterion's reason. AC1: 24
scene3d and effects passes seal with `terms: {}`, and the file without `scene3d.mirror` seals. AC2: each of the five
passes has the term `{}` and adds no GPU time or memory (depth of field adds only its item's 0.0001 ms of vertex work).
AC3: the unshadowed box is charged `scene3d.shadow` 0.04608 ms, and `charges_every_pass` answers `bad_input`. AC4: all
13 rows read 0 ms, and the showpiece with every pass on is presented at 4.283 ms, as the box is at 4.281 ms. AC5: no
term says a source, the file holds no term for the five passes, and the file with a declared `scene3d.ao` of 0.9 seals.
