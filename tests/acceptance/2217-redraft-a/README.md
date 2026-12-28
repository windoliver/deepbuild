# #2217's blind redraft a: criterion 4's first sentence, the penumbra with soft shadows off

Written blind at base `8e14a71eb6` from issue #2217 (its whole body), the design sections it links (Light and the light
policy; Material; Light without history), AGENTS.md and the surface #2217's first blind draft chose for the `penumbra`
relation, by a job that never saw an implementation of #2217, another worktree, branch, stash or pull request. It
covers one sentence: criterion 4's first, **"With soft shadows off the penumbra takes 2 values and the criterion
doesn't apply."** Criteria 1 to 3 and criterion 4's other two sentences are not here, and this folder plants nothing
(`twins.json`).

| Criterion | ID | File | Test |
|---|---|---|---|
| AC4, first sentence | `#2217.daa67e1b` | `ac4-soft-shadows-off.test.ts` | 1 |

## What was read

- The issue, its Scope (three fixtures read in linear light before the tone map; "not in this task: any change to how
  shadows, area lights or see-through parts draw") and its criteria.
- `node scripts/design-section.mjs --issue 2217`: Light and the light policy, Material, Light without history.
- `tests/acceptance/458/relations/` (README, `helpers.ts`, `relations.test.ts`): #458's `relation` call of `deep-gpu
  run`, its protocol, reply and fixture checks. `helpers.ts` here copies and cuts down its helpers; nothing is imported.
- At the base, for surfaces only: `crates/deep-gpu-layer/src/relation.rs` (the eight names; any other is `bad_input`),
  `crates/deep-canvas-scene3d/src/sets.rs` (`light_policy`: a document naming one gets PCSS on the key sun, one naming
  none the sun's default filter), `light.rs` (a sun's `angle`), `crates/deep-canvas/src/camera.rs` (an orbit at 90°
  elevation looks straight down with +X as screen right), `crates/deep-scene3d-render/src/sun_plane.wgsl`
  (`receiver_plane_filter`, the 3 × 3 texel tent), `tests/acceptance/448-redraft/README.md` and
  `tests/acceptance/5530-redraft-a/`.

## The surface

`deep-gpu run`, one JSON line in and one out. `view3d` (the base's) draws each document first, as #458's tests do. Then
the `relation` call the first draft chose:

```json
{"call": "relation", "relation": "penumbra", "size": [512, 64], "frame": 0, "fps": 30,
 "sides": {"ground": {"doc": path, "look": look@1}}}
```

and its reply's `relation`, `result`, `reason`, `sides.ground.linear` (the side's linear target, f32 RGBA, rows
top-down, named by its SHA-256 under `out`), `row` and `values`. The first draft's rule: BLOCKED when the document's key
sun casts no soft shadow, its reason naming the count as `<n> values`.

## The fixture

The first draft's, generated in `helpers.ts`'s `penumbraDoc`; nothing is committed as a fixture file.

| | |
|---|---|
| Frame | 512 × 64, frame 0 of 30 fps; the look: tone map none, exposure 0, one export sample, a 1 px box filter, no bloom |
| Camera | orthographic, looking straight down at (0.7, 0, −1) from 10 m (`orbit` azimuth 0, elevation 90), 2 m across 512 px; the middle row runs along +X at z = −1 from x = −0.3 to 1.7 m |
| Ground | `mark.box@1` 8 × 0.2 × 8 m, top at y = 0; white, `specular_level` 0, roughness 1, metallic 0 |
| Plate | `mark.box@1` 1 × 0.02 × 1 m centred at (0, 1, 0), the same material |
| Sun | `light.sun@1`, 3 lx, white, `shadow: true`, `angle: 5`, `at.rot` (−45, 0, 0): 45° down toward −Z |
| Sky | `sky@1` black, no ambient |
| Soft shadows on | `light_policy: {soft: {method: "pcss"}}` |
| Soft shadows off (the twin) | the same document naming no `light_policy` |

The plate's shadow falls 1 m toward −Z, over x from −0.5 to 0.5 m; the middle row starts under it and crosses its side
edge at x = 0.5 m (pixel 204.8) at right angles.

## How the sentence is read

- **"With soft shadows off"** is the twin, the same document naming no `light_policy`: at the base its key sun gets the
  sun's default filter, not PCSS. The Scope changes no shadow, so the twin draws as the base draws it.
- **"The penumbra takes 2 values"**: the penumbra is the part of the row in partial shadow, the pixels strictly between
  the row's shadow (its first pixel, its lowest value) and its light (its last pixel, its highest), and it takes 2
  distinct values. The test reads it from the `linear` target the reply returns (R of row 32), not from the reply's
  word. The sentence carries no "between 10% and 90%" as criterion 1 does, so the whole partial region counts.
- **Why not the whole row.** The first draft read "takes 2 values" as the row's `values`, lit and shadow alone: a
  single-tap hard edge. The base doesn't draw one with soft shadows off: the sun's default filter, the 3 × 3 texel tent,
  spreads the edge over two pixels, and the Scope keeps it ("any change to how shadows … draw" is not in this task). On
  the base the twin's row 32 takes 4 values (0, 0.0613, 0.3682, 0.6748), the same in rows 0, 16, 48 and 63, so the
  whole-row reading needs a change the issue rules out. Criterion 1's window would give 1 (0.0613 is 9.1% of the lit
  value, under 10%). The penumbra between shadow and light takes 2, the issue's number, on this Mac's drawing of the
  twin, while the soft-on fixture's takes 27 (29 row values; read on the base with `view3d`, Readings below).
- **"The criterion doesn't apply"** is `result: "BLOCKED"`: never PASS (a fixture the criterion can't judge doesn't
  pass, the four invariants, 2) and never FAIL (no criterion was broken). Its reason names the count as `<n> values`
  with the reply's `values`, which must be the row's own count as the test reads it (4 on this drawing).
- **That it doesn't apply because soft shadows are off** is held by the same call on the same fixture with soft shadows
  on, in the same run: there the relation judges, PASS or FAIL. Which of the two is criterion 1's, not this sentence's.

## Readings on the base

`view3d` (`class: "export"`, `targets: ["linear"]`) drew both documents at the base on this Mac's Metal device, under a
test grant, from a probe outside the tree. Row 32's R:

| Document | Row values | Between shadow and light | Strictly between 10% and 90% of lit | Shadow, light |
|---|---|---|---|---|
| Soft shadows off (no `light_policy`) | 4: 0, 0.0613, 0.3682, 0.6748 | 2 (pixels 203 and 204) | 1 | 0, 0.6748 |
| Soft shadows on (`soft: {method: "pcss"}`) | 29 | 27 | 22 | 0, 0.6748 |

The lit value is 3 lx × sin 45° ÷ π = 0.675, held at a 16-bit float's 0.6748. The base answers `relation: "penumbra"`
with `{"code": "bad_input", "reason": "relation is one of the eight the full lane holds"}`.

## Wrong programs this test rejects

- The base: no `penumbra` relation (`bad_input`).
- A relation that judges the twin (PASS or FAIL) instead of answering BLOCKED, or one that answers BLOCKED for every
  fixture (the soft-on side must be judged).
- A twin that still draws soft shadows, such as PCSS for a document naming no policy: its penumbra takes 27 values.
- A BLOCKED reply whose `values` or reason misstates the row's count.

## Run it

```sh
node scripts/throttle.mjs test --wait 120 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/2217-redraft-a --testTimeout=1800000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/2217-redraft-a/tsconfig.json
```

The test builds `deep-gpu` with `cargo build --locked --bin deep-gpu` through `scripts/lease` into this checkout's
`target/` (or `CARGO_TARGET_DIR`), copies the binary out and draws on the GPU, so `lane.json` keeps the folder alone.
Off macOS it fails with a message starting `INCONCLUSIVE:`. It writes into its own temporary folder and deletes it.

`BASE-FAILURE.txt` is its run on the base.
