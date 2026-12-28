# Acceptance tests for #4008: stacks of up to 4 slabs, `material.slabs@1`

Written blind, without sight of any implementation, from issue #4008 (Scope, Fields, four acceptance criteria, Proof line), the
design section the change adds (`docs/canvas-primitives.md`, Material: slabs), the Material section it links
(`node scripts/design-section.mjs --issue 4008`) and the base commit `658b8cd641`. No other branch, worktree or pull
request was read. The implementer never edits these files; a dispute goes to this job's blind redraft (AGENTS.md, Proof).

Read for patterns: `tests/acceptance/178/` (raster frames and finals through `view3d`), `422/` (the furnace sky),
`486/` (`live` on the noop backend), `1903/` (`envelope_counts`), and `248/`, `1660/` and `2215/` for the form of
these files. Read at the base for what its calls take and answer, never for an expected value: `crates/deep-gpu-layer/src/`,
`crates/deep-scene3d-render/src/`, `crates/deep-canvas-scene3d/src/`, `crates/deep-canvas/src/document/check.rs` and
`docs/adr/0112-path-traced-finals-sample-their-own-light.md`.

## Criteria to tests

IDs are the first 8 hex digits of the SHA-256 of each criterion's text, trimmed, whitespace collapsed, the leading
`- [ ] ` dropped. `twins.json` maps each ID to its planted programs.

| AC | ID | File | Tests | Planted twin |
|---|---|---|---|---|
| 1 | `#4008.a65e7200` | `furnace.test.ts` | a ball of white base, sheen, coat and dielectric slabs in a furnace of radiance 1: no channel of any of the 64 × 64 pixels above 1.01, in raster and in a path-traced final at 4,096 samples; the ball's mean at least 0.9 | criterion 4 |
| 2 | `#4008.2a329b61` | `absorption.test.ts` | a slab of ior 1.5, 0.01 m thick, absorbing 50 per metre of red, over a white diffuse slab under one sun: red ÷ green within 2% of the f64 slab at 32 view and light angle pairs, in raster and in a path-traced final | `slab_absorption_ignored` |
| 3 | `#4008.3f2d5df1` | `check.test.ts` | `live` refuses a material of 5 slabs with `material.slab_depth`, the issue naming the material; a second material of 4 slabs and the part that wears it add no pipeline to those made at check and in the first frame | `slab_depth_unchecked`; `warms_per_item` |
| 4 | `#4008.d3d5d338` | `furnace.test.ts` | criterion 1's check on the planted build says that the raster frame and the final each send back more than they receive | `slabs_unattenuated` |

## The surface under test

Everything runs through `deep-gpu run`, built with the test seam. All of it but the new material is in the base.

- `view3d` of class `export` draws the raster frame, and with `export: {frames: "path_traced", path: {samples}}` the
  final. Both are read from the `linear` target, before exposure. `--ray-verdicts` plants `{"hardware": "yes",
  "emulated": "no"}`, as #178's finals do. The base refuses a final that differs from the raster frame by more than
  0.33 EV or an IoU under 0.99 (`final.match`), so a program planted in one renderer alone reads as a refused call.
- `live` on the noop backend gives a session's `state` and `issues`.
- `envelope_counts` on the noop backend counts every pipeline the device makes: at check, the warm-up included, and in
  each frame. `live` was not used for this, since its `created` rows leave out what the warm-up makes at check.
- The material is an item `{kind: "material.slabs@1", params: {slabs: [...]}}`, slab 1 first, and a `ball@1` names it as
  its `material`.

## Planted programs (`deep-gpu run --planted <name>`)

| Name | The wrong program | Where from |
|---|---|---|
| `slabs_unattenuated` | sums every slab's lobe with nothing taken from the light below it, in raster and in finals | this change |
| `slab_absorption_ignored` | a slab's medium takes nothing, in raster and in finals | this change |
| `slab_depth_unchecked` | admits a stack of 5 and draws its first 4 slabs | this change |
| `warms_per_item` | the warm-up at check makes a pipeline for each item | the base (#1903) |

## Expected values and how they were read

- **Criterion 1.** The bound is the criterion's: 1.00 within 1%, so 1.01, on every channel of every pixel. The mean of
  0.9 only shows that the furnace lights the ball; the design says that clear white slabs over an opaque white one send
  back what they receive. From the bottom up the stack is base, sheen, dielectric at roughness 0.05 (the coat) and
  dielectric at roughness 0.5, as the design places them.
- **Criterion 2.** `path_length` is the design's: thickness × (1 ÷ cos θ′ of the view + 1 ÷ cos θ′ of the light), with
  sin θ′ = sin θ ÷ ior. The medium absorbs red alone and the slab is white, so green is the same light with nothing
  taken, and red ÷ green is what the medium passes, whatever the Fresnel share is. The coat's own reflection is in both
  channels. The pairs keep the halfway direction 20° to 44° off the normal, where it moves the ratio by under 0.1% at
  roughness 0.1 as asked. The angles are those of the ball at each pixel's centre: view 0.7° to 73°, light 0.4° to 64°.
  A path that isn't bent at the surface is at least 8.9% off at every pair.
- **Criterion 3.** The issue names the material when its ID is a whole word of any field but `fix`. The second stack uses
  the kinds the first doesn't (conductor, subsurface, flake) and other numbers. It adds a part too, since nothing draws a
  material that no part wears.
- **Where the texts differ.** The Scope's "across all slab combinations" is wider than criterion 1, which names one stack:
  only that stack is drawn. The Fields line leaves out `base`, which the Scope and the design list: it is used. The new
  section's Paths row has a final refuse the material with `path_undefined`, while criterion 1 asks for a path-traced
  final: the tests follow the criterion. Criterion 2 names no renderer: it is judged in both.

## Run them

```sh
npm ci --offline --ignore-scripts --no-audit --no-fund
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 10 -- npx vitest run --root tests/acceptance/4008 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/4008/tsconfig.json
```

Each file builds `deep-gpu` through `scripts/lease` into this checkout's `target/`. A build with no grant reads
`INCONCLUSIVE`. Off macOS, or on an adapter that grants no ray queries, the drawing tests read `BLOCKED`. Neither passes.

## At the base

By its source, all eight tests fail at the base: it has no kind `material.slabs@1`, no `material.slab_depth` and none of
this change's three planted names. The suite was not run there, since the build got no grant. `BASE-FAILURE.txt` says what
was run and what each file would read.
