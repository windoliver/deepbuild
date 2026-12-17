# Acceptance tests for #2217: a penumbra, a surface's back and a blur ramp as rendering relations

Written first, blind, from issue #2217 (its Scope, its four acceptance criteria and its Proof line), the design sections
it links, and base commit `8e14a71eb` ("Merge pull request #5769 …"), by a job that never saw an implementation; none
existed. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this
job (design: Dogfooding).

## What was read

- Issue #2217, whole.
- `docs/canvas-primitives.md`: Light and the light policy (a sun's fields, `light.area@1`'s `shape` and `size`, the
  `shadow` flag); Material (`roughness`, `transmission`, `ior`, the copy of the opaque scene "with mips … at a level its
  roughness sets"). `docs/technical-design.md`: Light without history (soft shadows sized by the light).
- At the base: AGENTS.md; `crates/deep-gpu-layer/src/relation.rs` (the `relation` call, its eight relations, its
  reply), `full_lane.rs`, `fixtures/parity/relation/*.json`; `tests/acceptance/458/relations/` (README, helpers and
  tests: the contract this suite extends, its helpers copied and cut down here); `tests/acceptance/5530/` (twins.json,
  lane.json, tsconfig.json); `crates/deep-scene3d-render/src/scene3d.wgsl` (`cascade_lit`, `cascade_pcss`,
  `transmitted`), `area.wgsl` (`area_irradiance`, `area_light`); `crates/deep-canvas-scene3d/src/sets.rs` (the
  document's `light_policy` and its `soft`), `light/shadowing.rs`, `light.rs` (a sun's `angle`, an area light's `size`
  and `shape`, a material's `maps.metallic_roughness`), `gltf.rs` (`TEXCOORD_0`); the suites 459-fixtures, 447, 448,
  485 and 1912 for document forms (area lights aimed by `at.rot`, `light_policy.soft`, a map passed as an asset).

## What the base already does, which these tests don't credit

A probe drew every fixture through the base's `view3d` (`linear` and `ids`). The soft penumbra's middle row runs
from 0 (under the plate's shadow) to a lit 0.675, with 22 distinct values between 10% and 90% of it and a running mean
that never darkens; `away` reads 0 on all of its 4,179 pixels and `toward` up to 8.41 before exposure, and both read 0
with the lights at power 0; the ramp keeps its edge over 498 columns, from 0.8 px wide at column 0 to 205 px, with no
column narrower than the one before it and no jump past 15%, and at roughness 0.5 every column is 19.2 px wide. There
is no `penumbra`, `surface-back` or `blur-ramp` relation and none of the planted names below, so every test fails at
the base on `bad_input` (BASE-FAILURE.txt).

**One conflict, left for the implementer's dispute:** with soft shadows off, the base's hard edge takes 4 values across
the row, not 2: its 3 × 3 texel tent leaves two in-between pixels. The issue's twin says 2 and its Scope changes no
shadow drawing, so the twin's last check (`the row takes 2 values`) holds the issue's number as written; the lane's
part of that twin doesn't depend on it.

## Criteria to tests

IDs are the first 8 hex digits of the SHA-256 of each criterion's text, trimmed and with white space collapsed
(`scripts/proof-change.mjs`). Each test's name starts with `AC<n> #2217.<id>`.

| AC | ID | File | Tests |
|---|---|---|---|
| 1 | `#2217.14dd7d37` | penumbra.test.ts | (1) `penumbra` on the soft-shadowed plate: the lane answers PASS and this file's reading of the row finds at least 16 distinct values between 10% and 90% of the lit value and no 9-pixel running mean lower than an earlier one, toward the lit side, by more than 2% of the lit value. (2) `--planted penumbra_four_fixed_taps`: the row takes 5 values; the lane answers FAIL, `values` is 5 and the reason names 5 |
| 2 | `#2217.afd14df3` | surface-back.test.ts | (1) `surface-back`: at the look's exposure and at 10 EV more, every pixel of the plate `away` reads 0 in `exposed`, and the plate `toward` reads above 0; the lane answers PASS. (2) `--planted area_light_skips_horizon_clip`: `away` reads above 0 at the raised exposure; the lane answers FAIL, `first.item` is `away`, `first.side` is `raised`, `first.value` is that plate's largest pixel there, and the reason names `away` and the value |
| 3 | `#2217.123b0512` | blur-ramp.test.ts | (1) `blur-ramp`: the edge's 10%–90% width never narrows from column to column and no two neighbours differ by more than 15% of the larger; the lane answers PASS. (2) `--planted transmission_nearest_level`: the width jumps by more than 15% at a column; the lane answers FAIL, naming in `first.column` and in its reason a column this file finds jumping |
| 4 | `#2217.daa67e1b` | twins.test.ts | (1) `penumbra` with soft shadows off: the lane answers BLOCKED, its `values` and its reason naming the count this file reads, and the row takes 2 values. (2) `surface-back` with both lights at power 0: both plates read 0 at both exposures; the lane answers BLOCKED, the reason naming `toward`. (3) `blur-ramp` with the pane's roughness constant at 0.5: every column's width is within 1% of the widest; the lane answers PASS |

## Run them

Each file builds `deep-gpu` once (`cargo build --locked --bin deep-gpu` into this checkout's `target/`, or
`CARGO_TARGET_DIR`), copies the binary out and draws on the GPU, so the folder runs alone (`lane.json`).

```sh
export PATH=/opt/homebrew/opt/rustup/bin:$PATH
scripts/lease npm ci --ignore-scripts      # once, if node_modules is missing
node scripts/throttle.mjs test --wait 120 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/2217 --testTimeout=1800000 --no-file-parallelism
npx tsc -p tests/acceptance/2217/tsconfig.json
```

Off macOS every test fails with a message starting `INCONCLUSIVE:`. Nothing times a budget. Each test writes into its
own temporary folder and deletes it.

## The surface under test

The issue says the parity suite's rendering relations (#458) gain three fixtures, read in linear light before the tone
map. It names no call, relation name, side, target or reply field: **every name below is this job's choice, and the
implementer builds exactly these.** They extend #458's `relation` call of `deep-gpu run` (tests/acceptance/458/relations
README: `relation`), with its call, its protocol and its reply unchanged:

```json
{"call": "relation", "relation": name, "size": [w, h], "frame": 0, "fps": 30,
 "sides": {side: {"doc": path, "look": look@1}}, "assets"?: {sha256: path}}
```

Each side is drawn once as `view3d`'s `class: "export"` draws it, as for the eight relations. The reply keeps #458's
fields (`relation`, `result`, `reason`, `sides.<side>.<target>` naming each returned target's file under `out`,
`first`) and adds the fields each row below lists. `result` may now also be `BLOCKED` on a hardware adapter: a fixture
the criterion doesn't apply to is never PASS (the four invariants, 2). Every rule reads targets in linear light before
the tone map.

| `relation` | Sides | Targets returned | Reply fields beside #458's | The rule |
|---|---|---|---|---|
| `penumbra` | `ground` | `linear` | `row`, `lit`, `values`, `between` | below |
| `surface-back` | `look`, `raised` (the same document; `raised`'s look 10 EV more exposure) | `exposed`, `ids` | `picks`, `plates` | below |
| `blur-ramp` | `pane` | `linear` | `columns`, `widths` | below |

- **`penumbra`.** The row is the frame's middle row, `row` = ⌊h ÷ 2⌋ (32 in the fixture); a pixel's value is its R in
  `linear`. `lit` is the mean of the 32 pixels at the row's brighter end. `values` is the number of distinct values
  the row takes; `between` the number of distinct values strictly between 10% and 90% of `lit`. The running mean is
  the mean of 9 neighbouring pixels, centred, walked from the row's darker end toward its brighter end. **PASS** when
  `between` ≥ 16 and no running mean is lower than an earlier one by more than 2% of `lit`. **BLOCKED** when the
  document's key sun casts no soft shadow (no `light_policy.soft`: the criterion doesn't apply), its reason naming
  the count as `<n> values`. **FAIL** otherwise,
  its reason naming `penumbra`, the count `values` as `<n> values` and `between`; `first` is `{target: "linear",
  pixel: [x, row]}`, x the first pixel inside the 10%–90% band, or the running mean's centre where it darkens.
- **`surface-back`.** The plates are the items `away` (faces away from its light) and `toward` (faces its light);
  `picks.<side>` is `view3d`'s pick table of that side's frame for its `ids` target, as in #458's
  `instances-keep-hash`. `plates.<side>.<plate>` is the largest R, G or B of `exposed` over the pixels the `ids`
  target gives to that plate. **PASS** when `away` reads 0 at both sides and `toward` above 0 at both. **BLOCKED**
  when `toward` reads 0 at a side (no light reaches the fixture), its reason naming `toward`. **FAIL** when `away`
  reads above 0 at a side, the sides judged in the order `raised`, `look`: the reason names `surface-back`, `away`,
  the side and the value, and `first` is `{target: "exposed", side, pixel, item: "away", value}`, the plate's largest
  pixel at that side.
- **`blur-ramp`.** A column's profile is its R in `linear`, top to bottom (read bottom to top if the bottom is
  darker). Its step is its largest less its smallest value, and its width the distance in pixels between the points
  where the profile crosses 10% and 90% of its step above its smallest, each found by linear interpolation between the
  two pixels around it. The measured columns run from column 0 to the last before the first column whose step is
  under a quarter of column 0's (at a roughness near 1 the copy's last levels average the edge away); `columns` is how
  many, and `widths` their widths. **PASS** when no measured column is narrower than the one before it by more than
  2⁻⁹ of that one's width and no two neighbours' widths differ by more than 15% of the larger. **FAIL** otherwise,
  naming in its reason `blur-ramp` and `column <x>` for the first such column, with `first` `{target: "linear",
  pixel: [x, y], column: x}`, y a row where its profile crosses half its step.

`exposed` is #458's (the linear image the tone map reads, after exposure); `linear`, `ids` and the pick table are
`view3d`'s. The three relations join the full lane's GPU fixtures as `parity/relation/penumbra.scene`,
`parity/relation/surface-back.scene` and `parity/relation/blur-ramp.scene`, beside the eight, and `relation` knows
eleven names.

## Planted programs (`deep-gpu run --planted <name>`, each reachable only there)

| Name | The wrong program | Criterion |
|---|---|---|
| `penumbra_four_fixed_taps` | The key sun's soft shadow is filtered by 4 fixed taps, the same at every pixel, each one depth comparison with no blocker search, no turned disk and no bilinear weight, so the ground across the edge takes 5 values: 0, ¼, ½, ¾ and all of the lit value | 1 (issue-named) |
| `area_light_skips_horizon_clip` | An area light's polygon isn't clipped at the shaded point's horizon before its irradiance is summed, and the sum's size is kept, so a surface that faces away from the light takes light on its back | 2 (issue-named) |
| `transmission_nearest_level` | A rough see-through part reads the opaque scene's mip copy at the nearest whole level to the one its roughness sets, not blending the two around it, so the edge behind it doubles in width at each level | 3 (issue-named) |

## The fixtures

Every document and asset is generated in `helpers.ts` and written to a temporary folder. Each draws through the base's
`view3d` (each test's first step; BASE-FAILURE.txt).

| Relation | Fixture (`helpers.ts`) | Size |
|---|---|---|
| `penumbra` | `penumbraFixture(true)`: a white diffuse ground (`specular_level` 0, roughness 1); a white 1 m square plate 0.02 m thick, 1 m above it; a casting `light.sun@1` of 3 lx at 45° (`at.rot` [−45, 0, 0]) with `angle: 5`; a black sky; `light_policy: {soft: {method: "pcss"}}`; an orthographic camera looking straight down at (0.7, 0, −1), 2 m across 512 px. The plate's shadow falls 1 m toward −Z; the middle row runs along +X at z = −1 from x = −0.3 to 1.7 m, starting under the shadow and crossing its side edge at x = 0.5 m at right angles | 512 × 64 |
| `surface-back` | `surfaceBackFixture(100)`: two single-sided 1 m square quads (glTF): `away` at y = 0.8 m facing down, and `toward` at y = −0.8 m facing up, 1.6 m apart across X; over each a 1 m square rect `light.area@1` of 100 lm facing down (`at.rot` [−90, 0, 0]), 1 m above it (`panel` at y = 1.8 m, `panel-twin` at y = 0.2 m); a black sky; a camera at the origin's height 2.5 m back, which sees `away` from below and `toward` from above. `raised` is the look at EV100 −10 | 320 × 240 |
| `blur-ramp` | `blurRampFixture(true)`: a pane (a 2 m square glTF quad facing the camera, uv0 across it) of white, `transmission` 1, `ior` 1.5, metallic 0, `specular_level` 0, roughness 1 with a `maps.metallic_roughness` image 512 × 2 whose G in column x is round(255 x ÷ 511); behind it an unlit white box filling the frame's lower half under a black sky, so the edge between black and white is the frame's horizontal middle line; an orthographic camera looking along −Z, 2 m across 512 px | 512 × 512 |

The twins: `penumbraFixture(false)` names no `light_policy` (soft shadows off); `surfaceBackFixture(0)` sets both
lights' `power` to 0; `blurRampFixture(false)` gives the pane roughness 0.5 and no map.

## Readings where the issue and design leave a choice

- **"The ground takes N distinct values"** counts the distinct R values of `linear` along the row. "Takes 5 values"
  and "takes 2 values" count the whole row (4 taps: 0, ¼, ½, ¾, 1; a hard edge: 0 and the lit value); "at least 16
  between 10% and 90%" counts the band. "Toward the lit side" walks the row from its darker end.
- **"The criterion doesn't apply"** is the lane's `BLOCKED` with the count in its reason: never PASS. The lane
  decides it from the document (soft shadows off), not from the count, so a hard edge that the base filters is never
  judged as a penumbra. The light switched off is read the same way: the twin reading 0 means the fixture shows
  nothing to judge.
- **"A plate that faces down, seen from below, beside a twin that faces up"**: one camera sees the face of each, so
  the two plates sit at two heights, each under its own light 1 m above it. The lower light sits below the upper
  plate's plane, behind its own face, so it can't reach that plate either way.
- **"At 10 EV more"** is the look's `exposure`, an EV100, 10 lower (#458's reading); `exposed` holds the light after
  that exposure.
- **"Roughness runs from 0 to 1 across 512 columns"** is a roughness map, as the base reads glTF's: roughness 1 times
  the map's G. An 8-bit map gives 256 steps, so neighbouring columns share a roughness in pairs.
- **"Never narrows"** allows 2⁻⁹ of the width (two steps of a 16-bit float, #458's tolerance), and "the same within
  1%" is the widest less the narrowest at most 1% of the widest.
- **"Along the ramp"** stops where the edge's step falls under a quarter of its sharp step: the last levels of a
  512-pixel copy average the whole frame, where the edge has no step to measure.

## Not covered, and why

- That the full lane's fixture list holds the three new fixtures, and the release preflight's run of them: the lane's
  runner and its report are #458's suite group's.
- The same three in a path-traced final, and any change to how shadows, area lights or see-through parts draw: out of
  the issue's scope.
