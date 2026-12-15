# Acceptance tests for #5024: Volumes — a data volume draws its slices alone where volumes are off

Written first, blind, from issue #5024 (its opening, Scope, two acceptance criteria and Depends on), the design it links
(`node scripts/design-section.mjs --issue 5024`: Volumes, and Volume `volume@1` in `docs/canvas-primitives.md`, its data
fields and the Semantics sentence on volumes off) and base commit `14e7fcca3c` (`14e7fcca3c7d1ea872df36117485e616da5a9923`),
by a job that never saw an implementation of #5024, any other worktree, branch, stash or pull request. The implementing
agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- At the base: `tests/acceptance/479/` (the data volume fixture, `deep-gpu run`, `view3d`, the OKLab midpoint, its planted
  programs), `tests/acceptance/478/ac5-volumes-off.test.ts` and its helpers (`rung: "effects_off"`, `volumes: true` and the
  frame's key), `crates/deep-scene3d-render/src/volumes.rs` (the key: `"volume"`, a fallback's ID or `"none"`),
  `crates/deep-scene3d-render/src/data_volume.rs` (its planted names), `crates/deep-gpu-layer/src/main.rs` (`Planted`),
  `crates/deep-gpu-layer/src/view3d_args.rs` and `view3d_reply.rs` (the `rung` and `volumes` fields).

## Run them

```sh
npm ci --ignore-scripts
export PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_TARGET_DIR=<a target folder of this tree's own>
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/5024 --no-file-parallelism --testTimeout=1800000 --hookTimeout=3600000
node node_modules/typescript/bin/tsc -p tests/acceptance/5024/tsconfig.json
```

The first file of a run builds `deep-gpu` through `scripts/lease cargo build --locked --bin deep-gpu` and copies it to a
folder named by the run's process, which the second file reuses; a later run clears the folders of runs that ended. Both
files draw on macOS's Metal device; off macOS they fail with a message starting `INCONCLUSIVE:`. The lane is in `lane.json`.

## Criteria to tests

IDs are `scripts/proof-change.mjs`'s (computed with its `readIssue`): the first 8 hex digits of SHA-256 of the
criterion's text, trimmed, white space collapsed. Each test's name starts `AC<n> #5024.<id>`.

| ID | File | What it asserts |
|---|---|---|
| AC1 `#5024.d070d5d9` | `ac1-slices-off.test.ts` | #479's rising slice (65 × 16 × 16 f32, voxel i holding i ÷ 64, window [0, 1], ramp `cold` → `warm` at opacity 0, the slice z = 0 face on) over a gray backdrop of 0.2: on the final, tone map none, the centre pixel (x = 0.5) is the OKLab midpoint of `cold` and `warm` within 1 code value at `rung: "effects_off"` and with no rung; at `effects_off` every pixel at least 2 px outside the slice's footprint has the code values of the same view with no data volume. Plant `data_fallback_draws_nothing` fails naming the slice at x = 0.5 with volumes off |
| AC2 `#5024.09c0645e` | `ac2-key.test.ts` | The same document at `rung: "effects_off"` with `volumes: true`: the frame's key has `on: false` and `items.scan` `"slices"`. Plant `data_key_leaves_out_slices` fails naming the data volume `scan` |

## Assumed surfaces

The issue and the design name the behavior; these calls and reports are this job's choices, the most natural extensions
of the base's `deep-gpu run` / `view3d` and of #478's and #479's suites. The implementer provides exactly these.

1. **The data volume as #479 spells it**: `volume@1` with `params.kind: "data"`, `grid` (SHA-256 of the raw voxels),
   `dims`, `dtype`, `size`, `window`, `ramp: [{at, role, opacity}]`, `slice_planes: [{normal, offset}]`, placed by
   `at.pos`, its bytes through `view3d`'s `assets: {<sha256>: <file path>}`, and no `fallback` field.
2. **Volumes off is `rung: "effects_off"` on `view3d`**, the ladder's effects-off rung, as #478's AC5 drives it; the class
   and a GPU over budget aren't driven. Volumes on is the same call with no `rung`.
3. **The final** (`targets: ["final"]`) under a look with `tone_map: "none"` and exposure −log2(1.2) (linear scale 1)
   shows the slice's ramp color, and the sky's color, as sRGB code values, as #479's AC1 reads them.
4. **The frame's key is #478's**: `volumes: true` on `view3d` makes each frame report `volumes: {on, fog, march, items}`.
   With volumes off, `items` maps a data volume with `slice_planes` to the string **`"slices"`** when its slices drew in
   its place (as it maps a cloud layer to its puffs' ID). A data volume without `slice_planes` draws nothing and keeps
   `"none"`, as at the base (not tested here). With volumes on it stays `"volume"`.
5. **Planted programs**, each reachable only through `deep-gpu run --planted <name>` (`Planted` in
   `crates/deep-gpu-layer/src/main.rs`, as #479's data volume names are); at the base each name is refused (`bad_input`):

| Name | Reached by | The wrong program | Criterion | Its failure names |
|---|---|---|---|---|
| `data_fallback_draws_nothing` | `--planted` | where volumes are off a data volume draws nothing, slices or not; the key is unchanged and volumes on is unchanged | AC1 | "with volumes off the slice at x = 0.5" |
| `data_key_leaves_out_slices` | `--planted` | the slices draw where volumes are off, but the frame's key has no entry for the data volume in `items` | AC2 | "the data volume scan" |

## Readings where the issue leaves a choice

- **"The slice through the centre of a grid rising from 0 to 1 along x"**: #479 AC1's fixture: f32 dims [65, 16, 16],
  voxel i holding i ÷ 64, a box 0.64 m a side at the origin, window [0, 1], the slice `{normal: [0, 0, 1], offset: 0}`,
  seen face on from (0, 0, −2), fov 30, 65 × 65 px; x = 0.5 is the centre pixel (32, 32). The ramp's opacity is 0 at both
  ends, so with volumes on only the slice draws.
- **"The ramp's two end roles"**: `cold` (`#1f4fd6`) at 0 and `warm` (`#f2c40c`) at 1; their OKLab midpoint is
  [134, 149, 161] in sRGB code values.
- **"As it does with volumes on"**: the same call with no rung also reads the midpoint within 1 code value.
- **"The backdrop"**: the sky, `top` = `low` = 0.2 linear, no ambient, at code value 124, so a slice drawn black or a
  backdrop darkened shows. **"The pixels beside the slice"**: every pixel whose centre lies at least 2 px outside the
  slice's projected square (half-width 0.32 ÷ (2 tan 15°) × 32.5 ≈ 19.4 px about the centre), 2,376 pixels.
  **"Unchanged"**: the same code values as the same view, at the same rung, of the document with no data volume.
- **"Fails at the slice"**: the failure names the slice at x = 0.5 with volumes off.
- **"Names the data volume as drawn by its slices"**: `items.scan` is `"slices"`, under a key whose `on` is false.
  **"Leaves it out"**: `items` has no `scan`; the test's failure names `scan` for any value other than `"slices"`.

## Fixtures

None on disk: the grid and the documents are made in `helpers.ts` at run time.
