# Blind redraft b of #482's criterion 3: subsurface and hair fall back with the ladder's effects off

This folder is a blind redraft of #482's criterion 3 under the design's Dogfooding rule, written from the issue, the
design and the base `2500bfa8d8` ("Merge pull request #6030 …") by a job that never saw an implementation of #482, any
other `tests/acceptance/482*` folder, branch, pull request or session's notes. The implementing agent doesn't edit these
files (AGENTS.md, Proof); a dispute goes to another blind redraft.

The criterion, third in the issue's list: "With the ladder's effects off, subsurface falls back to wrap and hair to the
anisotropic highlight, each reported once by item". Its ID is `#482.c6e35a10` (`scripts/proof-change.mjs`:
`criterionId`); each test's name starts `AC3 #482.c6e35a10`.

## What was read

- Issue #482: its Scope ("wrap translucency where the subsurface pass is off and the anisotropic highlight where the
  fiber lobe is off, each reported"), its Fields block for Material: hair, and its criteria. Its oracle page names no
  upstream test for criterion 3 ("our ladder rule").
- `docs/canvas-primitives.md`: Material: hair ("Where it's off, cards take the anisotropic highlight, and the fallback is
  reported"; cards shaded "along uv0's u direction, as anisotropy reads a card"), Material: subsurface ("Where the pass
  is off (the class or the ladder), wrap translucency stands in with the same color and the fallback is reported"),
  Material (`anisotropy: {strength, rotation}`, "the highlight stretched along uv0's u direction … along a hair card's
  strands"; `translucency: {kind: thin | wrap, amount, color, wrap: 0..1 = 0.5}`), Meter and degrade ladder (the rungs,
  `effects off` second), Light policy ("Lights left out are reported once per change, by ID"), Render-back (the
  `ladder_rung` kind of a render's fallback list).
- `docs/technical-design.md`: Subsurface and hair; Skinned playback; Dogfooding.
- At the base: `crates/deep-gpu/src/meter.rs` (`Rung::EffectsOff`, `effects()`), `crates/deep-gpu-layer/src/view3d_args.rs`
  (`rung` on `view3d`), `session3.rs` (`set_switches`: the rung turns volumes off and nothing else),
  `view3d_reply.rs` and `view3d/budget_notices.rs` (each frame row's `notices`, `lights_over_budget` reported once per
  change), `main.rs` (`Planted`), `crates/deep-canvas-scene3d/src/light.rs` (`lobes`: `subsurface`, `anisotropy`,
  `translucency`), `crates/deep-scene3d-render/src/lib.rs` (`spreads`, `drawn_lobes`), `scene3d.wgsl` (`extra_lobes`'
  wrap, `spec_d_vis`' anisotropic GGX, `with_lobes`' tangent along uv0's u), `mesh.rs` (a box face's uv0 and tangent),
  and the suites `tests/acceptance/481/` (subsurface), `428/` (the anisotropic highlight's runs on a ball) and `478/`
  (a fallback at `rung: "effects_off"` judged by pixel hash).

## What the base already does, which these tests don't credit

`view3d` takes `rung: "effects_off"`, which turns volumes off and nothing else: a subsurface part still spreads, and a
part whose material has `hair` draws as its other fields say, since `material@1` ignores a field it doesn't know, so a
hair card shows an isotropic highlight at every rung. `translucency: {kind: wrap}` and `anisotropy` draw. No notice
reports a fallback, and `fallback_reported_every_frame` isn't a planted name, so `--planted` refuses it.

## Run them

```sh
npm ci --ignore-scripts
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/482-redraft-b --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/482-redraft-b/tsconfig.json
```

The file builds `deep-gpu` once with `scripts/lease cargo build --locked --bin deep-gpu` in this checkout's `target/`
and copies it to a temporary folder; `lane.json` runs the folder alone. Every test draws on macOS's Metal device; off
macOS it fails with a message starting `INCONCLUSIVE:`. Each test writes into its own temporary folder and deletes it.

## Criteria to tests

| ID | File | Test, what it asserts, and the wrong programs it catches |
|---|---|---|
| AC3 `#482.c6e35a10` | `fallbacks.test.ts` | 1. In one `deep-gpu run`, at `rung: "effects_off"`: the skin fixture with `subsurface` has the final PNG's and the linear target's SHA-256 of the same fixture with wrap translucency in the subsurface's color in its place, and the wrap fixture's linear target differs from the one with neither lobe (so the equality can't hold for a part drawn with no lobe). The hair fixture's card `fringe`: above half the way from its floor (5th percentile) to its peak, its highlight runs at least twice as far along one of uv0's axes as along the other, and at least 1% of its pixels differ by over 0.5% of its peak from the same card at the base rung. Catches: the base (subsurface still spreads; the hair card's highlight is round and the same at both rungs); a pass that turns off and leaves the diffuse whole; wrap in the base color or at another amount; the fiber lobe left on; an isotropic stand-in |
| | | 2. Each fixture drawn for 3 frames in one call at each rung: at the effects-off rung, `subsurface_fallback` notices name `face` and `ear` once each and nothing else, and `hair_fallback` notices name `fringe` and `lock` once each and nothing else, with 3 frame rows a call; at the base rung neither code appears. Under `--planted fallback_reported_every_frame` the same check fails naming `face`, `ear`, `fringe` and `lock`. Catches: the base (no notice); a report every frame or every pass; a report by material (one row naming `skin` or `hair_brown`); a report with effects on |

## Assumed surfaces

The issue's Fields block names `hair` and the design names the fallbacks, but not these calls and reports. Each is
this job's choice, the most natural one beside the base's own; the implementer provides exactly these.

1. **`hair` on `material@1`, exactly as the issue's Fields block gives it**, in `params`: `hair: {melanin: 0..1 = 0.3,
   redness: 0..1 = 0, roughness: 0..1 = 0.3, azimuthal_roughness: 0..1 = 0.3, tilt: deg = 2, ior: f32 = 1.55}`, on the
   material of a hair part. A mesh part whose material has it is a hair card, shaded along uv0's u direction.
2. **`rung: "effects_off"` on `view3d`**, the base's field with `deep_gpu::meter`'s rung names, is the ladder's
   effects-off rung; with no `rung` the frame draws at the class's base, effects on. At the effects-off rung the
   subsurface pass and the fiber lobe are off, beside volumes.
3. **The wrap fallback.** At the effects-off rung a part whose material has `subsurface: {weight: w, color: c, …}`
   draws byte for byte, in the final and linear targets, as the same part whose material has in its place
   `translucency: {kind: "wrap", amount: w, color: c, wrap: 0.5}` (Material's own wrap default). The fixture's w is 1.
4. **The anisotropic fallback.** At the effects-off rung a hair card draws a specular highlight stretched along one of
   its uv0 axes, as `anisotropy` draws one, and no fiber lobe. The strength, sign, rotation, color and roughness it takes
   are the implementer's; the test reads only the highlight's shape and that the rung changes the card.
5. **The reports.** Each frame row of a `view3d` reply carries the base's `notices` list. A fallback adds one row
   `{code: "subsurface_fallback", item: <item ID>}` or `{code: "hair_fallback", item: <item ID>}` (other keys may
   follow) naming the item whose part fell back, never its material: in the first frame of a call that the fallback
   holds in, and in no later frame of that call while it still holds, as the base's `lights_over_budget` notice is
   reported once per change. No such row while the rung keeps effects on.
6. **The planted program**, reachable only through `deep-gpu run --planted fallback_reported_every_frame` (`Planted`
   in `crates/deep-gpu-layer/src/main.rs`): every frame of a call reports each item's fallback again; everything else
   as shipped.

## The fixtures

- **Skin** (320 × 240, camera 0.8 m away on +z, 40°): `face`, a 10 cm ball, and `ear`, a 6 × 12 × 2 cm `mark.box@1`,
  both of material `skin` (`base_color [0.8, 0.55, 0.45, 1]`, roughness 0.6) with `subsurface: {weight: 1, color:
  [0.9, 0.3, 0.2, 1], radius: [0.0036, 0.0014, 0.0007], thin: true}`, or the wrap translucency of Assumed surfaces 3, or
  neither; one π lx sun along −x without a shadow, so the shadow line runs down the middle of each part as the camera
  sees it and wrap lights past it; a black sky with no ambient.
- **Hair cards** (320 × 320, camera 1.3 m away on +z, 45°): `fringe`, a 1 × 1 m card 2 mm thick, and `lock`, a 12 cm
  card at (0.4, 0.4, 0.05), both `mark.box@1` of material `hair_brown` (`base_color [0.12, 0.08, 0.05, 1]`, roughness
  0.12, `hair: {melanin: 0.3, redness: 0.1, roughness: 0.12, azimuthal_roughness: 0.3, tilt: 2, ior: 1.55}`); one π lx
  sun from behind the camera, so the highlight peaks at the card's centre. A box's front face has uv0's u along +x and
  its tangent along +x at the base, so x on screen is along the strands and y across them.

## Readings where the issue and design leave a choice

- **"The ladder's effects off"** is `view3d`'s `rung: "effects_off"`; the class's own fallback and the live meter
  stepping down aren't driven.
- **"Subsurface falls back to wrap"** is the frame byte for byte equal to the one with wrap translucency of the
  subsurface's color in its place (as #478's fallbacks are judged by pixel hash), with weight 1 so only "amount 1 at
  weight 1" is pinned of the share.
- **"Hair to the anisotropic highlight"**: the card's highlight at least twice as long along one uv0 axis as along the
  other, either axis, since a negative strength or a rotation of 90° stretches it across the strands; and the card
  changing between the rungs, since a fiber lobe left on would be anisotropic too. Both roughnesses are 0.12 so an
  isotropic spot stays under half the card's width whether a stand-in reads α as roughness² (about 14 px across) or
  as roughness (about 120 px), and the card is square so a spot the card clips is clipped alike on both axes.
- **"Each reported once by item"**: one notice per item for the call, across its frames, naming the item by ID; two
  items share each material so a report by material can't pass; none with effects on, since nothing falls back there.

## Not tested, because no criterion asks

The glTF export listing subsurface and hair as dropped (Scope); strands at the effects-off rung; a budget class that
turns the subsurface pass or the fiber lobe off; the live meter stepping to the rung and back; a fallback's entry in a
render's `degradations`. The implementer owes these a mapping or a note (AGENTS.md: review requirement → change →
proof).
