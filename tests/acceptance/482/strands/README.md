# Acceptance tests for #482, part S: strands on a skinned head, the fallbacks, the palette count and the taste call

Written blind, before any implementation, from issue #482 (its Scope, its Fields block for Material: hair, its eight
criteria and its Proof line), the design sections it links, its oracle page and the base commit `2500bfa8d8` ("Merge
pull request #6030 …"). This folder holds AC2, AC3, AC5 and AC8. Two other jobs write AC1 and AC7 (`../lobe/`) and AC4
and AC6 (`../budgets/`). The implementer never edits these files; a dispute goes to this job's blind redraft (AGENTS.md,
Proof).

## What was read

- Issue #482 and its oracle page (`doneright/oracles/issues/482.md` on DeepBuildAI/deepbuild's `doneright` branch): an
  upstream test for criteria 1 and 2 only. For AC2 it names an upstream 3D suite's deform-curves-on-surface test, which
  moves each hair curve with the surface triangle its root is attached to and compares the evaluated curves with a stored
  object within 1e-4. **Ported as a pattern, not run:** it needs that suite's own runtime and judges its output. What is
  ported is what it holds: a root bound to a triangle follows that triangle as the mesh deforms, judged against a
  reference of the same binding. The 0.1 mm band, the 50 times and seek against play are the issue's own, as the page
  says. AC3, AC5 and AC8 have no upstream test.
- `node scripts/design-section.mjs --issue 482`: Subsurface and hair; Skinned playback; Asset: skinned playback; Material:
  hair. By heading: Material: subsurface (wrap as the fallback, reported), Asset: meshes and its As built (#435) (import
  IDs, line primitives listed in `dropped`), Object (`materials: {named part | slot → material}`), Light policy (notices
  reported once per change, by ID).
- At the base, read only for the call shapes and what the base already draws: `crates/deep-gpu-layer/src/view3d_args.rs`
  (`rung`, `preskin`, `counts`, `seeks`, unknown call fields ignored), `view3d_reply.rs` (`notices`, `counts.skinning`,
  `preskin`), `crates/deep-gpu/src/meter.rs` (the ladder's rungs, `effects_off`),
  `crates/deep-canvas-scene3d/src/light.rs` (`material@1`'s lobes, `subsurface`, wrap `translucency`, `anisotropy`),
  `crates/deep-scene3d-render/src/scene3d.wgsl` (`extra_lobes`: wrap's light past the shadow line in its color),
  `crates/deep-canvas-scene3d/src/gltf.rs` and `gltf/topology.rs` (line primitives left out), `gltf/skinned.rs`,
  `builders.rs` (a plate lies flat with a projected uv0, so the card is a mesh asset whose uv0 and tangent the suite
  writes).
- The suites `tests/acceptance/526/gpu/` (the pre-skin and its count, `useBin`, `runGpu`, `walkDoc`, the taste test),
  `481/` (the subsurface lobe, `frame0`, `readLinear`, `readIds`), `428/` (`pixelRay`, `hitSphere`, the anisotropic
  highlight's runs, wrap's dark angle, `SHOW_LOOK`, `SHOW_SKY`), `478/` (`rung: "effects_off"`), `419/` (the plain look,
  `encodeApng`), `1988/glb.ts` (`GlbWriter`, `worldMatrices`).

## Criteria to tests

IDs are the first 8 hex digits of SHA-256 of each checkbox's text, trimmed, whitespace collapsed
(`scripts/proof-change.mjs`: `criterionId`). Every test's name starts `AC<n> #482.<id>`.

| AC | ID | Criterion (short) | Tests |
|---|---|---|---|
| 2 | `#482.1a5332ca` | Strand roots on their triangles within 0.1 mm at 50 times of a 90° turn in 0.5 s; seek equals play on the pixel hash | `ac2-roots.test.ts` (3): the 1,000 roots read back at 50 played times, each within 0.1 mm of its bound place on its scalp triangle as the f64 reference skins it at t; 50 frames sought in a scrambled order draw each frame's pixel hash and read back each root byte for byte as played; twin `strands_previous_pose` fails the first test, naming frames 1 and 49 |
| 3 | `#482.c6e35a10` | Effects off: subsurface to wrap, hair to the anisotropic highlight, each reported once by item | `ac3-fallbacks.test.ts` (3): at `rung: "effects_off"` a subsurface ball lights 3–12 mm past its shadow line at 2% or more of its lit side's red, in its subsurface color within 3%, where the full rung leaves that band dark; a hair card's highlight is at least 1.5 times longer one way than the other, where a plain card's is round within 20%, and differs from the card at the full rung by 1% or more of its light; 4 frames of both at the rung carry exactly one `subsurface.fallback` notice naming `face` and one `hair.fallback` naming `card`; twin `fallback_reported_every_frame` fails that, naming both |
| 5 | `#482.7ff0df1e` | 20,000 vertices through the palette per frame with 50,000 strands in the prepass, color and one shadow map, roots on the pre-skinned scalp; the vertex-stage twin fails the count, naming the pass | `ac5-palette.test.ts` (2): one frame's `counts.skinning` rows sum to 20,000, every one in pass `preskin`, and each of the 50,000 roots is within 1e-5 m of its bound place on the scalp as the GPU pre-skin reads back; twin `strands_skin_roots_in_vertex_stage` draws roots within 1e-5 m of the shipped program's, reports palette work in a pass other than `preskin`, and fails the count naming every such pass |
| 8 | `#482.78ff641a` | Shown to you: the cards and strands on the skinned head, the wrap and anisotropic fallbacks, a recording of the 90° turn; one taste call, else INCONCLUSIVE | `ac8-taste.test.ts` (1) |

## Fixtures

All generated by the suite (`head.ts`), none committed:

- **The head** (`head()`): a glTF skin of two joints, `neck` at the origin and its child `head` 5 cm above it, and a
  sphere of radius 10 cm centred 12 cm above the neck, split at a 20° hairline into two skinned mesh nodes on that skin,
  `face` (below, with a nose bump at the front, +Z) and `scalp` (above): rows of `columns` vertices plus a pole each.
  AC5's head is 198 columns × (40 + 61) rows + 2 poles = **20,000 vertices**; AC2's is 48 × 30 + 2 = 1,442. Weights blend
  `neck` and `head` by height: for AC2 and AC5 the scalp runs from half `head` at the hairline to all `head` at the crown,
  so the turn deforms its triangles and a root must follow its own triangle, not the head bone; for AC8's pictures the
  head is rigid above the chin and only the neck twists. Clip `turn`: `head`'s rotation about Y from 0° to 90°, LINEAR, two
  keys at 0 and 0.5 s. A placement plays it from 0 s.
- **The strands**: a third node `hair` (no skin) whose mesh is one indexed LINES primitive (mode 1). Strand k is the chain
  of segments (kP, kP+1), (kP+1, kP+2) … of P points; its first point lies on a scalp triangle at the bind pose, at
  barycentric coordinates drawn from a seeded generator inside (0.15, 0.85) before normalizing, the triangles taken in
  turn over the scalp; then it rises along the triangle's normal and falls back and down, 10 cm long. AC2: 1,000 strands
  of 8 points. AC5: **50,000 strands** of 8 points. AC8: 50,000 of 16. Checked offline before this commit: every root
  lies within 9e-9 m of its bound place at the bind pose; at 0.5 s every root at its bind position is 1.4 mm or more off
  its place; one frame (1/98 s) of lag puts all of AC2's 1,000 roots and 49,368 of AC5's 50,000 more than 0.1 mm off.
- **The cards** (AC8): a node `cards` on the same skin, 120 strips of 4 quads (the hero range's 80–200), rooted on four
  rings of the scalp, leaving the front of the face clear below 60°, draped 45° down the head 3 to 15 mm off it; uv0's u
  runs along each card, the fibre's direction.
- **The card** (AC3): one 2.4 m square of 8 × 8 quads in the XY plane, normal +Z, TANGENT (1, 0, 0, 1), uv0's u along +X.
- **The f64 reference** (`scalpAt`): the scalp's own f32 positions and weights, the palette from the file's own keys
  sampled by `1988/glb.ts`'s `worldMatrices` (slerp for LINEAR rotation) times the file's inverse bind matrices, linear
  blend in f64; a root's place is the barycentric combination of its bound triangle's three skinned vertices.

## Assumed surfaces

The issue and design name the behaviours; these shapes are this job's choice, each the most natural one beside the base's
own. The implementer provides exactly these.

1. **`strands` on `mesh.asset@1`**, in `params`, with the Fields block's names: `strands: {from: "hair", root: "scalp",
   width: 0.00008}`. `from` names the part whose line primitives are the strands, and `root` the scalp part; a part of a
   mesh asset is named by its node's import ID (#435: the node's name at the scene's root). A strand is a chain of
   segments of a LINES primitive, numbered in the order its first segment appears in the indices; its root is the
   chain's first point.
2. **The strands read back**: a `view3d` call's `strands: [<item ID>]`, as `preskin` is, adds to each frame row
   `strands: {<item ID>: {roots: [[x, y, z], …]}}`: strand k's root, in metres in world space (the head item sits at the
   origin), where the strand pass placed it at that frame's t, read from what the pass draws.
3. **The ladder's effects off** is the base's `rung: "effects_off"` on `view3d` (#478's surface).
4. **The fallback reports** are the base's frame `notices`: `{code: "subsurface.fallback", item: <ID>}` for a part whose
   subsurface draws as wrap and `{code: "hair.fallback", item: <ID>}` for a hair card drawn with the anisotropic
   highlight, each once per item over frames whose scene doesn't change, as the light policy reports a dropped light.
   Other fields on a notice are the implementer's.
5. **Hair on a material**: `material@1`'s `params.hair: {melanin, redness, roughness, azimuthal_roughness, tilt, ior}`,
   the Fields block's names. A whole mesh asset takes a material by the base's item `material`; **a part of a mesh asset**
   takes one by the item's `materials: {<node import ID>: <material ID>}` (Object's field; AC8 only).
6. **Counts and the pre-skin are the base's (#526)**: `counts: true` → `frames[i].counts.skinning: [{pass, item,
   vertices}]`; `preskin: [<item ID>]` → `frames[i].preskin.<ID>: [{node, primitive, positions, normals, tangents}]`,
   the scalp's entry `node: "scalp"`. A strand pass that blends the palette itself reports its own rows there, as
   #526's per-pass twin does.
7. **Planted programs**, each reachable only through `deep-gpu run --planted <name>`:

| Name | The wrong program | Criterion |
|---|---|---|
| `strands_previous_pose` | The strand pass places each root on its triangle as the pre-skin held it at the previous evaluated time (its own at the first); everything else as shipped | AC2 |
| `fallback_reported_every_frame` | Each fallback is reported on every frame drawn, not once | AC3 |
| `strands_skin_roots_in_vertex_stage` | The strand pass skins each strand's root triangle by the palette in its own vertex stage, in every pass that draws strands, instead of reading the pre-skinned scalp; it draws the same strands | AC5 (issue-named) |

8. **The taste call**: `tests/acceptance/482/strands/TASTE.json`, the one file anyone adds to this folder after this
   commit, and only to record the owner's answer: `{issue: 482, criterion: "#482.78ff641a", verdict: looks_right |
   looks_wrong, who, when: ISO 8601, screenshots: {<name>: <sha256>}, note?}`.

## Readings where the issue leaves a choice

- **"Stays on its triangle within 0.1 mm"** is read as within 0.1 mm of its bound place on the triangle, the barycentric
  combination of the triangle's vertices as skinned at t. That is on the triangle, and stricter than the distance to it:
  the design binds each root by barycentric coordinates, and the turn moves a root mostly within its triangle's plane, so
  a root that slid within the triangle would pass a distance-to-triangle test.
- **"At 50 sampled times"** of the turn are t = n ÷ 98 s, n = 0 … 49, so 0 and 0.5 s both. The reference is f64; the
  base's pre-skin meets its own f64 reference within 1e-5 m (#526), well inside 0.1 mm.
- **"Seeked or played"**: one call plays frames 0 … 49; another starts at one and seeks through all 50 in the order
  (49 + 17k) mod 50, as #526's AC1 does; each frame's `pixel_hash` and its roots must match byte for byte.
- **"Subsurface falls back to wrap"** is read off what wrap does that the spread can't: it lights a part past its shadow
  line. A white ball with `subsurface: {weight: 1, color: [1, 0.25, 0.1], radius: 0.1 mm, thin: false}`, lit from +X:
  its pixels with N·L from −0.12 to −0.03 (3 to 12 mm past the line, 30 or more mean free paths) must carry red of at
  least 2% of the lit side's mean, and green and blue at 0.25 and 0.1 of red within 3% (the same color). At the full rung
  that band must be dark, under 0.2% of the lit side: the spread can't reach it, so only wrap lights it. The wrap amount
  and angle are the implementer's.
- **"Hair to the anisotropic highlight"** is read off the highlight's shape: on a flat card facing the camera with the
  sun behind it, a round highlight's runs through its peak above half its height (over the card's 5th-percentile floor)
  are equal along x and y, and an anisotropic one's are not. The hair card at the rung must run at least 1.5 times longer
  one way than the other; a card with the same base and roughness and no `hair` must run within 20% (the fixture's
  check); and the hair card at the rung must differ from the same card at the full rung by 1% or more of its light, so
  the fiber lobe isn't what draws it. Which way the highlight stretches is the implementer's.
- **"Each reported once by item"**: over 4 frames of an unchanged scene at the rung, exactly one notice per item that
  fell back, naming it, and none for anything else.
- **AC5's count "as in #130's pre-skin criterion"** is #526's count: the frame's `counts.skinning` rows summed, here
  over the scene's only skinned item, must be 20,000, all in pass `preskin`. "The prepass, color and one shadow map":
  #526's look with `ao` on (so the prepass runs), the final target, and one sun with `shadow: true` and `cascades: 1`.
  "Rooted on the pre-skinned scalp": every root within 1e-5 m of its bound place on the scalp's triangles as the GPU
  pre-skin read back holds them.
- **"Draws the same strands … naming the pass"**: under the twin every root is within 1e-5 m of the shipped program's
  in the same frame, the twin reports palette work in at least one pass other than `preskin`, and the count's failure
  names each such pass.
- **The pictures** (AC8) are drawn under #428's `SHOW_LOOK` and `SHOW_SKY` with one shadowed sun, at 960 × 720, the
  face and scalp in `subsurface: {weight: 1}` skin and the cards and strands in a brown `hair` material, at t = 0.24 s.

## The taste call

`ac8-taste.test.ts` writes these to `docs/evidence/482/` (git ignores pictures there; `node scripts/evidence-media.mjs
push 482 <file>…` puts them on `refs/evidence/482`), printing each SHA-256:

| File | What it shows |
|---|---|
| `head-cards.png` | The head with 120 hair cards, mid-turn, at the full rung; the renderer's final PNG byte for byte |
| `head-strands.png` | The head with 50,000 strands of 16 points, mid-turn, at the full rung |
| `head-fallbacks.png` | The cards head at `rung: "effects_off"`: the face in wrap, the cards with the anisotropic highlight |
| `head-turn.apng` | The strands head turning 90° over 0.5 s: 26 frames at 50 fps |

Then it reads `TASTE.json`: none, or one made on other pictures, is INCONCLUSIVE; `looks_wrong` fails; `looks_right` on
exactly these passes. No other test reads these pictures or the call.

## Run them

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/482/strands \
  --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
```

Each file builds `deep-gpu` (`cargo build --locked -p deep-gpu-layer --bin deep-gpu`) through `scripts/lease`, as
`../../526/gpu/`'s `useBin` does, and draws on macOS's Metal device; elsewhere a reply of `unsupported_platform` reads
INCONCLUSIVE. Nothing needs a reference Mac or the network. `lane.json` says the lane runs this folder alone.

## The base run

Not run: under the throttle no test grant came within 60 minutes, so no test here has met deep-gpu at the base yet
(`BASE-FAILURE.txt`). Read from the base's code, each should fail there: a mesh asset whose `hair` node holds only line
primitives is refused or loses that node, `strands` reads back nothing, `effects_off` leaves the face dark past its
shadow line, writes no fallback notice and leaves `hair` unread, and every planted name is refused as `bad_input`.

## Not tested here, because none of AC2, AC3, AC5 and AC8 asks

The ribbons facing the camera at their width, their coverage under MSAA and the live view's history; strands at the
effects-off rung; the fallbacks under a budget class rather than the ladder; the glTF export listing subsurface and hair
as dropped; the 100,000-strand and 32-point limits; a root's binding refused off the named part; the strand's shape
after its root; motion blur's samples on strands; the path-traced lobe. The fiber lobe (AC1), the groom audit (AC7),
the combined envelope (AC4) and the budgets (AC6) are the other two jobs'.
