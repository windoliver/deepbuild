# Blind acceptance tests for #482, part `lobe`: the fiber lobe (AC1) and the groom audit (AC7)

Written blind from issue #482, the design sections it links, its oracle page and the base commit `2500bfa8d8`, by a
job that saw no implementation of #482; none existed. The implementer doesn't edit these files (AGENTS.md, Proof); a
dispute goes to a blind redraft (design: Dogfooding). Criteria 2, 3, 5 and 8 are in `../strands/`, 4 and 6 in
`../budgets/`.

## What was read

- Issue #482: Scope, the Fields block (`hair: {…}` on the material of a hair part; `strands: {from, root, width}` on
  `mesh.asset`), the eight criteria, Proof, Depends on.
- `node scripts/design-section.mjs --issue 482`: technical design, Subsurface and hair and Skinned playback; canvas
  primitives, Asset: skinned playback and Material: hair. By heading: Material (the lobes, anisotropy along uv0's u),
  Asset: meshes (the probe, `dropped`, line primitives refused alone with `mode_unread`), Level of detail.
- The oracle page `doneright/oracles/issues/482.md`: for criterion 1, the upstream renderer's hair tests (a white furnace
  with no absorption, sampling and evaluation against each other) and an upstream 3D suite's principled hair renders
  colored by melanin; none for criterion 7. **Ported as a pattern, run on our output:** the furnace with no absorption
  and a CPU reference of the same published model. The upstream test's own bands (5% evaluated, 1% sampled) and its
  render files aren't ours: the 2% at 64 pairs, the bound of 1 and the 0.5° are the issue's.
- At the base: `crates/deep-gpu-layer` (`calls.rs`'s calls, `main.rs`'s `Planted` and `--planted`, `view3d_args.rs`'s
  `assets`, `imports`; `textures.rs`'s import report: one entry per `mesh.asset@1` item with `item`, `materials`,
  `dropped`, `primitives`), `crates/deep-scene3d-render` (`scene3d.wgsl`: `direct` multiplies a lobe by the sun's
  illuminance, `with_lobes` takes the tangent along uv0's u; `mesh.rs`: a box's +Z face runs u along +X; `lib.rs`: the
  linear target is half float), `crates/deep-canvas-scene3d` (`at.rot` is Rz · Ry · Rx in degrees; a sun shines along
  its local −Z; the orthographic `camera@1` with `view_width`), and the suites `tests/acceptance/481/`, `428/`,
  `526/gpu/`, `526/import/`, `526/evaluation/` for the harness, the furnace, the look and the import calls.

## What the base already does, which these tests don't credit

`view3d` draws `material@1` parts with the base lobes and #428's anisotropy; the white furnace reads 1. There is no
`hair` field (a part with it draws as the default material), no groom audit, and no strand reading: a glTF mesh of line
primitives alone is refused `mode_unread`. Neither planted name below is in `Planted`.

## Criteria to tests

IDs are the first 8 hex digits of SHA-256 of each criterion's text, trimmed, whitespace collapsed, the leading `- [ ] `
dropped (`scripts/proof-change.mjs`: `criterionId`).

| ID | Criterion (short) | Test, what it asserts, and the wrong programs it catches |
|---|---|---|
| AC1 `#482.6fb7a4b2` | The fiber lobe matches a CPU reference within 2% at 64 pairs of directions, stays at or under 1 in a white furnace with no absorption, and puts its first highlight twice the tilt from the mirror direction within 0.5° | `lobe.test.ts` (2). 1: 64 pairs drawn by a seeded generator over four hair materials (`reference.ts`: `samplePairs(482, 64)`, `PAIR_HAIRS`), each a 4 m hair card (`mark.box@1`, its +Z face toward an orthographic camera along wo) under one 10 lx sun from wi and a black sky; the mean of the central 16 × 16 pixels of the 32 × 32 linear target is 10 × the reference in each channel within 2%. 2: six 6 cm cards (melanin 0, two materials, three views) in #422's white furnace: the background reads 1 within 1%, no pixel of the card's central 8 × 8 above 1.01 in any channel, its mean luminance at least 0.5; `--planted hair_lobe_over_base` fails it naming `furnace-0`. Then 121 cards (melanin 1, roughness 0.15) turned about +Y in 0.1° steps under a sun 20° from the view, once at the default tilt and once at tilt 5: the turn of the brightest card, from a parabola fitted to the log of every card at 80% of the peak or more, puts the highlight 4° and 10° from the mirror direction, each within 0.5°. Catches: the base (the field ignored; light from behind a card reads 0); another lobe form, color mapping or roughness mapping; R, TT and TRT missing or misweighted; a lobe over the base lobes; the tilt applied once, or not at all |
| AC7 `#482.8f9289b2` | A groom with a 2 cm bald patch at the hairline fails coverage, naming the triangles and the share; a distant LOD with 60 cards fails, naming the level; a card spanning two atlas tiles fails, naming the card | `groom.test.ts` (2). 1: an 8 × 6 cm scalp part of 384 triangles with a root every 2.5 mm, and its twin with no roots in a 2 × 2 cm square at its hairline edge; the patched groom fails exactly one coverage rule on `scalp` with its share within 0.005 of the CPU share (0.9363), naming every triangle wholly farther than 3 mm from every root and none wholly within; the twin fails nothing. 2: a distant level of 60 cards fails the card count naming `distant` with 60 and nothing else; 14 cards with `card_07` spanning tile columns 1 and 2 fail the atlas rule naming `card_07` alone; their twin of 14 cards, each 6 px inside one tile, fails nothing; `--planted groom_atlas_by_corners` doesn't name `card_07`. Catches: the base (no audit); an audit that fails everything; coverage by vertices or counting the wrong area; a count of triangles for cards; a tile test per corner |

Proof line: "the fiber lobe against its CPU reference" is AC1's first test, whose failure lists each channel off.

## Assumed surfaces

The issue and design name the behaviors and the two fields; the rest is this job's choice, the most natural one
beside the base's own calls. The implementer provides exactly these.

1. **`hair` on `material@1`, exactly as the Fields block gives it**, in `params`: `hair: {melanin, redness, roughness,
   azimuthal_roughness, tilt: deg, ior}` with the block's defaults; `hair: {}` is every default. A part whose material
   has `hair` shades by the fiber lobe alone: its base color, metallic, roughness and specular level add no lobe.
2. **The lobe is the published model on a card**, as `reference.ts` computes it in f64: Chiang et al. 2016's form of
   Marschner's lobes, R, TT and TRT only (p = 0, 1, 2, no residual term), with d'Eon et al. 2011's longitudinal
   function M_p (variance v = (0.726β + 0.812β² + 3.7β²⁰)² for `roughness` β, v/4 for TT and 4v for TRT); the trimmed
   logistic N_p with scale √(π/8)·(0.265β_n + 1.194β_n² + 5.372β_n²²) for `azimuthal_roughness`; A_p from the
   dielectric Fresnel at `ior` and the transmittance exp(−σ_a · 2 cos γ_t ÷ cos θ_t); the tilt α shifting the outgoing
   angle by −2α for R, +α for TT and +4α for TRT. On a card the lobe is the far field: averaged over the offset h
   across the fiber, uniformly on [−1, 1], since a card's pixel covers many fibers across their whole width.
3. **The fiber frame on a card**: the fiber's axis is +u (uv0's u increasing, root to tip, as the shifts above take
   it), the normal plane spanned by the card's bitangent and normal; sin θ is the direction's component along +u and φ
   its angle about it. A `mark.box@1`'s +Z face runs u along the box's +X.
4. **Color from melanin and redness**: a concentration c = −ln(max(1 − melanin, 10⁻⁴)), as an upstream 3D suite maps a
   melanin of 0 to 1, split into eumelanin c·(1 − redness) and pheomelanin c·redness, with σ_a = eumelanin ·
   (0.419, 0.697, 1.37) + pheomelanin · (0.187, 0.4, 1.05) per unit radius, the published absorption coefficients.
5. **A sun on a hair card**: one `light.sun@1` of illuminance E from wi gives the linear target E × S(wi, wo), with no
   cosine to the card's normal, from either side of the card (`shadow: false`).
6. **The white furnace** is #422's (`sky@1` white at both ends, no ambient, `environment: {from: "sky", intensity: 1}`);
   a black `sky@1` with no ambient and no environment leaves the document's lights the only light.
7. **The groom audit's report** is on `view3d`'s import report (`imports: true`): the item's entry (`item` its ID) has
   `groom: {failures: [failure]}`, an empty list when the groom passes, for every `mesh.asset@1` item with `strands`
   or `groom`. Each failure has a `rule`:
   - `{rule: "coverage", part: <scalp import ID>, share: <the part's covered share, 0 to 1>, triangles: [k]}`, k the
     index of an uncovered triangle in the part's primitive, in the file's index order;
   - `{rule: "cards", level: "hero" | "standard" | "distant", cards: <count>}`;
   - `{rule: "atlas", card: <the card's import ID>}`.
8. **Strands from line primitives**: `strands: {from: <import ID of the node holding them>, root: <import ID of the
   scalp node>, width}`; the node's mesh is one `LINES` primitive, each strand a chain of segments sharing their
   indices, its first point its root, on the scalp. Coverage is the share of the root part's area within 3 mm of a
   root, by straight distance.
9. **A card groom**: `groom: {level: "hero" | "standard" | "distant", atlas: {tiles: [cols, rows]}}` on `mesh.asset@1`,
   its card count held to the issue's range for its level. Each node holding triangles is one card, named by its
   import ID; the atlas is the cards' material's base color texture, cut into `tiles` equal tiles, and a card passes
   when all its uv0 lie inside one tile, at least 4 px from its edges at the texture's own size.
10. **Planted programs**, each reachable only through `deep-gpu run --planted <name>`, added to `Planted`:

| Name | The wrong program | Criterion |
|---|---|---|
| `hair_lobe_over_base` | The fiber lobe added on top of the material's base diffuse and specular lobes instead of replacing them | AC1 |
| `groom_atlas_by_corners` | The atlas rule tests each uv0 corner of a card against the tile that holds that corner, not all of a card's uv0 against one tile | AC7 |

The fixtures use only what the base has besides these: `mark.box@1`, `material@1`, `light.sun@1`, `sky@1`,
`camera@1` orthographic and perspective, `mesh.asset@1` with `sha256`, `node: {scene: 0}` and a document asset entry,
and `view3d`'s `assets`, `imports` and `linear` target. Every glb is built in code (`groom.ts`); nothing binary is
committed.

## The CPU reference

`reference.ts`, from the published model in f64 (Assumed surfaces 2 to 4): the h average by 8,192 midpoints in γ_o =
asin h, M_p in its log form with I₀ by its series below 30 and its asymptotic series above. Checked on its own before
this commit, with the scratch probes the run record names: with melanin 0 its furnace integral over the sphere is 0.992
straight on and 0.988 at 40° (the residual term carries the rest), at roughness 0.3 and at 0.6 alike; for melanin 1,
roughness 0.15 and a light 20° from the view, its brightest card turns 3.997° from the mirror direction at tilt 2,
9.999° at tilt 5 and −0.005° at tilt 0.

## Readings where the issue leaves a choice

- **"64 sampled pairs"**: drawn by a seeded generator, θ_o in ±60°, φ_o from 30° to 150° (so the card's front faces the
  camera), θ_i in ±75°, φ anywhere, keeping a pair only where the lobe is at least 0.002 sr⁻¹ in every channel: the
  pairs where it carries light, so 2% is a band the half-float target can hold. They cover R-, TT- and TRT-led pairs
  and four materials: the defaults, red (melanin 0.6, redness 0.8), blond (0.1, 0.3, tilt 3, ior 1.6) and dark (0.85,
  tilt 1). "Within 2%" is per channel, relative to the reference.
- **"At or under 1"** is at most 1.01, the upstream renderer's pass rule as #422 ported it; the floor of 0.5 is there
  so a card the furnace doesn't light can't pass.
- **"Its first highlight"** is the R lobe: melanin 1 leaves TT and TRT under 10⁻⁵ of it, and roughness 0.15 keeps the
  model's own peak within 0.01° of twice the tilt. Turning the card by ψ moves θ_i and θ_o together, and the highlight
  lies λ − 2ψ* from the mirror direction for a light λ from the view; both tilts are judged, so a fixed shift can't pass.
- **"A 2 cm bald patch at the hairline"**: a 2 × 2 cm square with no roots against the scalp part's front edge. The
  rule is 98% of the named part, so the part is the front 8 × 6 cm of a scalp: a 2 cm patch on a whole scalp's
  500 cm² is under 1% of it and passes by the rule. "The share" is the covered share.
- **"Naming the triangles"**: every triangle wholly farther than 3 mm from every root is named, and none wholly within
  3 mm; a triangle the patch's edge crosses may be named or not.
- **"A distant LOD with 60 cards"** is a groom item of level `distant` at the issue's default range, 8 to 20; its twin
  holds 14 cards. A spanning card's twin is a card in one tile with 6 px of padding.
- **Coverage of a card groom** isn't asked: the card fixtures name no scalp.

## Run them

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo build --locked --bin deep-gpu
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/482/lobe --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/482/lobe/tsconfig.json
```

Each file builds `deep-gpu` into the checkout's target folder (or `$CARGO_TARGET_DIR`), so the folder runs alone
(`lane.json`). Every test draws on macOS's Metal device; elsewhere it fails with a message starting `INCONCLUSIVE:`.
Nothing needs the network or a reference Mac. Each test writes into its own temporary folder and deletes it.
`reference.ts` and `groom.ts` import no vitest.

`BASE-FAILURE.txt` records the base run: it didn't run, for want of a test grant within 60 minutes, so no test is yet
shown failing on the base; it lists each one's expected failure and what was checked without a grant.

## Not tested, because no criterion here asks

Strands' drawing, rooting and seeking (AC2, AC5), the fallbacks (AC3), the envelope and budgets (AC4, AC6) and the
pictures (AC8) are the other folders'. Root density per flow region, the hero and standard ranges, coverage of a card
groom, padding under 4 px without a second tile, the path-traced lobe, environment light other than the furnace, and
local lights on hair are asked by no criterion; the implementer owes them a mapping or a note.
