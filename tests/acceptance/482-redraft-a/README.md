# Acceptance tests for #482, blind redraft a: criterion 3

This folder is a blind redraft of #482's criterion 3 under the design's Dogfooding rule, written from the issue, the
design and the base `2500bfa8d8`, by a job that saw no implementation, no other `tests/acceptance/482*` folder and no
other redraft. The implementer never edits these files (AGENTS.md, Proof); a dispute goes to another blind redraft.

## What was read

- Issue #482: its scope (the fallbacks: "wrap translucency where the subsurface pass is off and the anisotropic
  highlight where the fiber lobe is off, each reported"), its Fields block (`hair: {melanin, redness, roughness,
  azimuthal_roughness, tilt, ior}` on the material of a hair part), its eight criteria and its proof line. Its oracle
  page (`doneright/oracles/issues/482.md`) has no upstream test for criterion 3: the fallbacks are our ladder rule.
- `node scripts/design-section.mjs --issue 482`: Subsurface and hair, Skinned playback, Asset: skinned playback,
  Material: hair ("Where it's off, cards take the anisotropic highlight, and the fallback is reported"). By heading in
  `docs/canvas-primitives.md`: Material: subsurface ("Where the pass is off (the class or the ladder), wrap translucency
  stands in with the same color and the fallback is reported"), Material (`anisotropy`, "along a hair card's strands",
  and `translucency`'s `wrap` kind), Meter and degrade ladder (the rungs, `effects off` the first taken), Light and the
  light policy ("lights left out are reported once per change, by ID"), Render-back (a reply's `notices`).
  `docs/technical-design.md`: Dogfooding.
- At the base: `crates/deep-gpu/src/meter.rs` (`Rung`, the rung name `effects_off`, `effects()`),
  `crates/deep-gpu-layer/src/view3d_args.rs` (`rung` on `view3d`), `view3d.rs` and `session3.rs` (`set_switches`: at
  `effects_off` only volumes turn off), `view3d_reply.rs` (each frame row's `notices`, rows `{code, …}`, absent when
  none), `view3d/budget_notices.rs` (a notice only on the frame where its set changes), `main.rs` (`Planted::parse`;
  an unknown `--planted` name is `bad_input`), `crates/deep-canvas-scene3d/src/light.rs` (`material@1`'s
  `translucency`, `wrap` 0.5 by default, `subsurface`, `anisotropy`; a field it doesn't know is ignored),
  `crates/deep-scene3d-render/src/scene3d.wgsl` (`extra_lobes`: wrap's `amount` takes its share of the lit diffuse,
  tinted by its color; `sss_keep`), `src/sss.rs` (the subsurface share and spread passes), `builders.rs` (`plate@1`).
- Suites, for surfaces only: `tests/acceptance/481/` (subsurface fixtures and the harness), `428/` (anisotropy on
  `material@1`, wrap translucency, a sun from +x), `478/` and `5024/` (`rung: "effects_off"` on `view3d`, fallbacks
  judged by `pixel_hash`, `twins.json`, `lane.json`, the leased build), `422/` (a frame's `notices`), `526/gpu/`.

## What the base does, which these tests don't credit

Read from the base's code; the base run had no test grant within its wait (BASE-FAILURE.txt). At
`rung: "effects_off"` only volumes turn off: subsurface's share and spread passes run at every rung and nothing
stands in with wrap, so the subsurface balls don't draw as the wrap balls. `material@1` has no `hair` field and ignores
it, so the hair card already draws as its material's anisotropy alone; that part of the check passes at the base and
proves nothing there (the fiber lobe is criterion 1's). No frame reports a lobe fallback, and
`lobe_fallback_reported_every_frame` isn't a planted name, so `--planted` refuses it `bad_input`.

## Run them

`fallbacks.test.ts` brings the debug `deep-gpu` up to date through `scripts/lease` (`cargo build --locked --bin
deep-gpu` in this checkout's `target/`) and draws on macOS's Metal device, so the folder runs alone (`lane.json`).

```sh
npm ci                          # once, if node_modules is missing
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/482-redraft-a --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/482-redraft-a/tsconfig.json
```

Off macOS each test fails with a message starting `INCONCLUSIVE:`, never passes. No test needs a reference Mac or the
network; each writes into its own temporary folder and deletes it.

## Criteria to tests

ID: the first 8 hex digits of SHA-256 of the criterion's text, trimmed, whitespace collapsed, the leading `- [ ] `
dropped (`scripts/proof-change.mjs`: `criterionId`).

| ID | Criterion | Test, what it asserts, and the wrong programs it catches |
|---|---|---|
| AC3 `#482.c6e35a10` | With the ladder's effects off, subsurface falls back to wrap and hair to the anisotropic highlight, each reported once by item | `fallbacks.test.ts` (2). 1: one `deep-gpu run` of eight `view3d` calls. Two balls (`cheek`, `chin`) sharing one white material with `subsurface: {weight: 1, color: [0.9, 0.5, 0.4, 1], thin: false}`, lit from +x, at `rung: "effects_off"` for three frames: the last frame's `pixel_hash` equals the same balls whose material holds `translucency: {kind: "wrap", amount: 1, color: [0.9, 0.5, 0.4, 1]}` in the lobe's place; over the three frames `notices` holds exactly one `subsurface.fallback` row naming `cheek` and one naming `chin`, and no such row names anything else. A two-sided `plate@1` card (`card`) whose material holds `anisotropy: {strength: 0.8}` and `hair` (the Fields' defaults written out), at `effects_off`: its last frame's `pixel_hash` equals the same card with `hair` dropped from its material, and one `hair.fallback` row names `card` over the three frames. The same two documents with no rung report neither code in their frame. Fixture guards: the wrap balls and the anisotropic card each differ from the same part with no lobe. 2: `--planted lobe_fallback_reported_every_frame` fails test 1's check, naming `cheek`, `chin` and `card` as reported more than once. Catches: the base (the spread still runs at `effects_off`; no report); a stand-in other than wrap of the lobe's color (base color, another amount, the bare diffuse); the fiber lobe kept at `effects_off`, or the card dropped to an isotropic highlight; no report; a report on every frame (the twin); one per material, per part or per pass instead of one per item; a report naming the material; a report with the effects on |

## Assumed surfaces

The issue and the design name the behaviors; these names and shapes are this job's, each the most natural one beside
the base's own. The implementer provides exactly these.

1. **`hair` on `material@1`, exactly as the issue's Fields block gives it**, in `params`: `hair: {melanin: 0..1 = 0.3,
   redness: 0..1 = 0, roughness: 0..1 = 0.3, azimuthal_roughness: 0..1 = 0.3, tilt: deg = 2, ior: f32 = 1.55}`, beside
   the material's other fields, as #481's `subsurface` sits.
2. **The ladder's effects off is `rung: "effects_off"` on `view3d`**, the base's own switch (`deep_gpu::meter`'s rung
   names), as #478's AC5 and #5024 drive it; the budget class and a GPU over budget aren't driven.
3. **Subsurface's stand-in.** At `effects_off` a part whose material holds `subsurface: {weight: w, color: c, …}` draws
   byte for byte (the frame's `pixel_hash`) as the same part whose material holds no `subsurface` and instead
   `translucency: {kind: "wrap", amount: w, color: c}`, with `wrap` at its default, 0.5. Natural because the design says
   wrap "stands in with the same color", and in the base's shader `amount` is what wrap takes of the part's lit diffuse
   as the lobe's weight is what subsurface takes (`extra_lobes`, `sss_keep`), while `wrap` has no counterpart in
   `subsurface`, so it keeps the field's own default. The fixture uses w = 1 and `thin: false`, so thin light through
   the part, which the shadow map feeds, plays no part.
4. **Hair's stand-in.** At `effects_off` a hair card draws byte for byte as the same card whose material holds no
   `hair`: the material's own `anisotropy`, base color and roughness, since the design gives the anisotropic highlight
   as `material@1`'s `anisotropy` (the highlight stretched along uv0's u, "along a hair card's strands") and the fiber
   lobe reads a card along u "as anisotropy reads a card". The fixture's material roughness equals `hair.roughness`
   (0.3), so the stand-in reads the same roughness whichever field an implementation takes it from.
5. **The report** is a row in each `view3d` frame row's `notices` (the base's list of `{code, …}` rows):
   `{code: "subsurface.fallback", item: <ID>}` and `{code: "hair.fallback", item: <ID>}`, dotted as
   `light_response.range` is. `item` is the ID of the item drawn with the lobe (the `ball@1` or `plate@1`, not its
   `material@1`). One row per item, in the frame where its fallback begins and not again while it holds, as
   `lights_over_budget` is reported once per change; none while effects are on. A row may carry more fields; the tests
   read `code` and `item` only.
6. **The planted program**, reachable only through `deep-gpu run --planted lobe_fallback_reported_every_frame`, added
   to `Planted` in `crates/deep-gpu-layer/src/main.rs` (`twins.json`):

| Name | The wrong program | Test 1 fails naming |
|---|---|---|
| `lobe_fallback_reported_every_frame` | At the effects-off rung each `subsurface.fallback` and `hair.fallback` row is repeated in every frame, not only the frame where its fallback began; everything drawn is as shipped | `cheek`, `chin`, `card`, "not once" |

The fixtures use only what the base has besides these: `ball@1`, `plate@1` with `grid`, `size` and `two_sided`,
`light.sun@1`, `camera@1` perspective, a black `sky@1`, `material@1` with `translucency` and `anisotropy`, `look@1`.

## Readings where the issue and the design leave a choice

- **"The ladder's effects off"** is the effects-off rung alone. The design also lets the budget class turn the
  subsurface pass off; the criterion names the ladder, so the class isn't driven.
- **"Falls back to wrap"** is drawing as wrap translucency of the lobe's color stands in (Assumed surfaces, 3), judged
  on the last of three frames, so a first frame that settles doesn't decide it; byte for byte, since the stand-in is
  the same part drawn through the same lobe.
- **"Hair to the anisotropic highlight"** is judged on a card, as the design says "cards take the anisotropic
  highlight"; strands at `effects_off` are left out, since neither the design nor the criterion names what they fall
  back to.
- **"Each reported once by item"**: one row per item over the run's three frames at a held rung. Two balls sharing one
  subsurface material are two items, so two rows; a two-sided card, with its `top` and `bottom` parts, is one item, so
  one row. A report with effects on, where nothing fell back, is a wrong report.
- **The fixtures**: the balls are lit from +x and seen from +z, so wrap's light past the shadow line faces the camera;
  the card faces the camera with the sun behind the camera, so its highlight is in view. The guards hold that each
  stand-in changes the frame, so a fallback that draws the bare material is caught.

## Not tested, because criterion 3 doesn't ask

The class turning the subsurface pass off; strands' fallback; a material that holds both `subsurface` and `hair`; a
subsurface weight under 1; thin light at `effects_off`; the report when the rung climbs back (a change back is a new
report under the base's once-per-change rule, but no criterion names it); the glTF export's dropped list; the fiber
lobe itself (criterion 1).
