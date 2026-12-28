# #482 criterion 2, blind redraft a: strand roots on a turning head, played and sought

This folder is a blind redraft of #482's criterion 2 under the design's Dogfooding rule, written from the issue, the
design and the base `2500bfa8d8` ("Merge pull request #6030 …"): a fresh run of the blind acceptance-test job with the
same inputs and the criterion, which never saw an implementation, a diff, another draft or a dispute. The implementer
never edits these files (AGENTS.md, Proof).

## What was read

- Issue #482: its Scope, Fields, the eight criteria and its Proof line; its oracle page
  (`doneright/oracles/issues/482.md` on DeepBuildAI/deepbuild's `doneright` branch), which links for this criterion an
  upstream 3D suite's test that moves hair curves with the surface triangle each root is attached to, within 1e-4; the
  0.1 mm band at 50 times and seek against play are ours.
- `node scripts/design-section.mjs --issue 482`: Subsurface and hair; Skinned playback; Asset: skinned playback;
  Material: hair. In `docs/technical-design.md`, Dogfooding; in `docs/canvas-primitives.md`, Asset: meshes (a line
  primitive listed in `dropped` as `mode/lines`; import IDs).
- `AGENTS.md`.
- At the base, for surfaces only: `tests/acceptance/526/gpu/` (`helpers.ts`: `useBin`, `useDir`, `framesOf`,
  `frameAt`, `writeAsset`, `writeJson`, `failsNaming`, `requireMetal`, `cleanEnv`; `ac1-walk.test.ts`'s seek chain and
  pixel hash; `ac11-preskin.test.ts`), `526-redraft-a/helpers.ts` (a `runGpu` that takes its own planted names),
  `1988/glb.ts` (`GlbWriter`, `worldMatrices`, `animationNamed`, `readAccessor`), `423/helpers.ts` (`look`);
  `crates/deep-canvas-scene3d/src/skinning.rs` (`Posed::reading`: `world`, `bounds`, `skinned`),
  `crates/deep-gpu-layer/src/fed.rs` (`values`: how an `evaluate` path resolves), `view3d_args.rs` (`evaluate`,
  `seeks`, `fps`, and the `EdgeFromPreviousFrame` twin, which reads the frame before), `crates/deep-canvas-scene3d/src/gltf/topology.rs`
  (a mesh of line primitives alone is refused with `mode_unread`), `crates/deep-scene3d-render/src/skins.rs` (the
  pre-skin's planted names), `crates/deep-gpu-layer/src/main.rs` (`--planted`), `scripts/proof-change.mjs`
  (`criterionId`).

## Criteria to tests

The ID is the first 8 hex digits of SHA-256 of the checkbox's text, trimmed, whitespace collapsed (`criterionId`).

| AC | ID | Criterion | Tests in `ac2-strand-roots.test.ts` |
|---|---|---|---|
| 2 | `#482.1a5332ca` | On a skinned head turning 90° in 0.5 s, every strand root stays on its triangle within 0.1 mm at 50 sampled times, and the strands at t have the same pixel hash seeked or played on one machine | 1. At 50 times from 0 s to 0.5 s, each of the 176 strands read from the item has its root within 0.1 mm of its own scalp triangle, as the clip skins it in f64. 2. At each of the 50 times, the frame sought in a scrambled order has the played frame's pixel hash, and the played hash differs from the head drawn without its strands. 3. Under `strand_roots_previous_time`, a root leaves its triangle, naming the strand, and a sought frame's hash differs from the played one, naming the frame. |

Every test's name starts `AC2 #482.1a5332ca`. `twins.json` maps the criterion to its planted program.

## The fixture (`head.ts`)

- **The skinned head**: joints `neck`, at the origin, and its child `head`, 0.08 m up; the skinned mesh node `scalp`, a
  dome of radius 0.1 m centred 0.12 m up: six rings at −20°, 0°, 20°, 40°, 60° and 80° of elevation, 16 vertices
  each, and a pole, so 97 vertices and 176 triangles. The two lower rings blend the head with the neck (head weight
  0.25 at −20°, 0.625 at 0°), so their triangles shear as the head turns and a root that followed the head bone rather
  than its triangle would leave it; above them the head alone.
- **The turn**: clip `turn` keys the head's rotation about Y from 0° to 90°, LINEAR, at 0 s and 0.5 s.
- **The strands**: node `hair`, a sibling of the scalp at the scene's root with no transform and no skin, holds 176
  line-strip primitives (mode 3) of 6 points each. Primitive k is rooted at an interior barycentric point of the scalp's
  triangle k (weights between 0.15 and 0.6, so the triangle is unique) and grows 3 cm outward with a slight droop. Since
  the hair node sits outside the skeleton, only each root's binding to its triangle can move a strand.
- **The bald head**: the same file without the hair node, drawn without `strands`.
- **The f64 reference** (`scalpAt`, `distanceToTriangle`): the scalp's vertices skinned by linear blend at t from the
  file's own f32 keys (`1988/glb.ts`'s `worldMatrices`), the palette as joint world × inverse bind; the distance from a
  point to the closest point of a triangle.
- **The document** (`helpers.ts`, `headDoc`): a camera, a sky, a sun and the item `head`, a `mesh.asset@1` drawing the
  whole scene with `strands: {from: "hair", root: "scalp", width: 0.002}`; clip `turn` from the asset; placement
  `turning` from 0 s. Drawn at 320 × 240 and 98 fps, so frames 0 to 49 are 50 times from 0 s to 0.5 s, both ends of
  the turn included.

## Surfaces this suite assumes

1. **The strands field**: `mesh.asset@1`'s `params.strands: {from: string, root: string, width: m}` (Fields). `from`
   names the asset's part whose mesh's line primitives are the strands and `root` the scalp part, each by its node's
   name, as `params.node` and an item's sub-addresses name nodes.
2. **Strands from line strips**: each LINE_STRIP primitive (glTF mode 3) of the `from` part's mesh is one strand, its
   first vertex the root, bound at import to the triangle of the `root` part it lies on. A mesh that holds only line
   primitives draws when `strands.from` names it (the base refuses one with `mode_unread`).
3. **The strands reading**: `view3d`'s `evaluate: ["items/head/strands"]` gives each frame's
   `values["items/head/strands"]`: an array with one entry per strand, `{primitive: n, points: [[x, y, z], …]}`, where
   `n` is the index of the strand's line primitive in the `from` part's mesh and `points` are its points in world
   metres at t, the root first. It sits beside `items/<id>/skinned` (`{node, primitive, positions, …}`), the CPU
   evaluation checks read ("the evaluated bones, computed on the CPU, are what checks read"). Other keys are ignored.
4. **Playing, seeking and the hash**: the base's `view3d` call (`from`, `frames`, `fps`, `seeks: [{after, to}]`,
   `capture: "every"`, `targets: ["final"]`) and each frame's `pixel_hash`, as `526/gpu/ac1-walk.test.ts` reads them.
5. **The planted program**: `deep-gpu run --planted strand_roots_previous_time` (below).

## Readings where the issue leaves a choice

- **"Stays on its triangle within 0.1 mm"**: the distance from the root as read to the closest point of the triangle it
  was placed in, as the f64 reference skins that triangle at t. A root that slid within its triangle would still be on
  it, so the barycentric point itself isn't required.
- **"At 50 sampled times"**: 50 evenly spaced times over the turn, 0 s and 0.5 s included (frames 0 to 49 at 98 fps).
- **"The same pixel hash seeked or played"**: every one of the 50 frames, sought in a scrambled order (frame
  (49 + 11k) mod 50, so no seek lands on the frame after the one drawn before it), against the same frame played. A
  strand pass that drew nothing would pass that trivially, so the played hash must also differ from the bald head's at
  every time.
- **Which roots**: the reading is the item's CPU evaluation, as the design says checks read; what the GPU draws is held
  by the hash. Reading the drawn roots back from the GPU is criterion 5's "every strand rooted on the pre-skinned scalp".
- **The strand width**: 2 mm rather than the default 0.08 mm, so every strand covers pixels at 320 × 240.

## The planted program

`strand_roots_previous_time`: the strands at t, as `items/<id>/strands` reads them and as the strand pass draws them,
are rooted on the scalp as posed at the previous evaluated time, the frame drawn before in play or before a seek (a
call's first frame roots on its own time): a strand carried from frame to frame, which Material: hair says it can never
do. Played at 98 fps the head turns 1.84° a frame, so roots near the dome's rim leave their triangles by up to about
1.5 mm, and sought in a scrambled order each frame roots on a different time than played. The twin test needs both: a
root failure naming a strand and a pixel-hash failure naming a frame.

## Run it

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/482-redraft-ac2-a \
  --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
```

The file builds `deep-gpu` (`cargo build --locked -p deep-gpu-layer --bin deep-gpu`) through `scripts/lease`, by
`526/gpu/helpers.ts`'s `useBin`, and draws on macOS's Metal device; elsewhere a test reads INCONCLUSIVE. `lane.json`
runs the folder alone. `BASE-FAILURE.txt` holds the run at the base.

## What no criterion here asks, and what this suite leaves out

- A strand's points past its root (rigid in the root's frame) are never read; criterion 2 is about roots.
- Shading (criterion 1), the palette count and the GPU-drawn roots (criterion 5), the counts' limits (100,000 strands
  of 32 points) and pictures (criterion 8) are other criteria's.
- Pixel hashes are compared on the machine that runs the file only; the criterion asks no more.
