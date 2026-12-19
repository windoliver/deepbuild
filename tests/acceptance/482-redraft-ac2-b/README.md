# Acceptance tests for #482, criterion 2: strands on a skinned head turning 90° in 0.5 s (blind redraft b)

This folder is a blind redraft of #482's criterion 2 under the design's Dogfooding rule, written from the issue, the
design and the base `2500bfa8d8` ("Merge pull request #6030 …"), by a job that saw no implementation, no other branch,
no other `tests/acceptance/482*` folder and no dispute. The implementer never edits these files (AGENTS.md, Proof).

## What was read

- Issue #482: its Scope, its Fields (`hair` on a hair part's material; `strands: {from: line primitives, root: named
  part, width: m = 0.00008}` on `mesh.asset`), its eight criteria and its Proof line; its oracle page
  (`doneright/oracles/issues/482.md`), which ties criterion 2 to an upstream 3D suite's curves-on-surface deformation
  test (curves moved with the surface triangle their roots sit on, compared within 1e-4). That test runs only inside
  its own application, and the page says no criterion has test data our code reads with no engine, so nothing here
  ports it; the 0.1 mm band at 50 times and seek against play are the issue's own.
- `node scripts/design-section.mjs --issue 482`: Subsurface and hair; Skinned playback; Asset: skinned playback;
  Material: hair. Beside them, by heading: Asset: meshes (line primitives are `mode/lines`, dropped at import today;
  import IDs), Asset: skinned playback: bounds and its parts and shared skeletons (node sub-addresses), and Dogfooding.
- At the base, for surfaces only: `crates/deep-gpu-layer/src/view3d_args.rs` (`evaluate`, `preskin`, `sway`, `seeks`,
  `determinism.at_times` and its played and sought sides), `view3d.rs` and `view3d_reply.rs` (each frame's row,
  `values`, `preskin` and `sway` read-backs), `session3.rs` (`preskin`, `sway`), `crates/deep-canvas-scene3d/src/
  skinning.rs` (`items/<id>/skinned`, `#<bone>/world`), `gltf.rs` and `gltf/topology.rs` (primitive modes);
  `scripts/proof-change.mjs` (`criterionId`), `scripts/lease`, `scripts/throttle.mjs`, `scripts/lanes-lists.mjs`
  (`lane.json`). Suites read as models: `tests/acceptance/526/gpu/` (whose helpers this folder imports: the leased
  `deep-gpu` build, frames, `values`, the skinned read), `1988/glb.ts` (the glTF writer), `419/helpers.ts` (the plain
  look), `173/determinism.test.ts` (view3d's determinism check), `481/` and `1897/`.

## Criteria to tests

The ID is the first 8 hex digits of SHA-256 of the criterion's text, trimmed, white space collapsed (`criterionId`).

| AC | ID | Criterion | Tests (`ac2-turning-head.test.ts`) |
|---|---|---|---|
| 2 | `#482.1a5332ca` | On a skinned head turning 90° in 0.5 s, every strand root stays on its triangle within 0.1 mm at 50 sampled times, and the strands at t have the same pixel hash seeked or played on one machine | 1. At frames 1–50 at 100 fps (t = 0.01 … 0.50 s), every one of the 48 strand roots the strand pass read back is within 0.1 mm of its place on its scalp triangle as the CPU evaluation skins it at t. 2. The base's determinism check at the same 50 times reads PASS, each time's played pixel hash equals its sought one, and each differs from the hash of the same head with no hair, so the strands are in the hashed pixels. 3. Under `--planted strands_previous_preskin` the first check fails at frame 50 naming a strand, and the determinism check reads FAIL with a sought hash that differs. |

Each test's name starts `AC2 #482.1a5332ca`. `twins.json` maps the criterion to its planted program.

## The fixture (`head.ts`)

A glTF built in code, as `526/gpu/walker.ts` builds its walker:

- Joints `neck` at (0, 1.45, 0) and its child `head` at (0, 1.6, 0); a skin over both, inverse binds from the bind pose.
- The skinned mesh node `scalp`: a sphere of radius 0.1 m around the head joint, 15 rows of latitude (−60° to 80°) by
  24 segments, 360 vertices and 672 triangles, with NORMAL, JOINTS_0 and WEIGHTS_0. Each vertex blends `neck` and
  `head`, its head share rising from 0 at −60° to 1 at 60° of latitude, so a turn twists the sphere and each triangle
  deforms: a root carried by the head bone alone, not by its triangle, leaves it.
- The node `hair`, with no skin and no transform: 48 strands, each one line strip primitive (glTF mode 3) of 8 points,
  6 cm long, its first point its root, placed in the bind pose strictly inside one scalp triangle (rows 6–9, every
  other segment round the head) at barycentric coordinates from (0.2, 0.25, 0.55) to (0.35, 0.35, 0.3). The hair part
  keeps its file's material; no criterion here reads its shading.
- The animation `turn`: the `head` joint's rotation keyed LINEAR at 0 s (none), 0.5 s (90° about +Y) and 2 s (90°), so
  the head turns 90° in 0.5 s and holds.
- The same file with no `hair` node and no hair mesh, for the head drawn alone.

The document (`helpers.ts`, `headDoc`) places the asset as item `presenter` (`node: {scene: 0}`) under a camera at
(0, 1.8, 0.6) looking at the head, a sky and a sun, at 320 × 240, with the clip `turn` from the asset and one
placement playing it from 0 s; transport span 2 s. Its `strands` are `{from: "hair", root: "scalp", width: 0.002}`.

## Assumed surfaces

Every name below that the issue or the base doesn't give is this job's choice; the implementer provides exactly these,
or a dispute goes to a blind redraft.

1. **`strands` on `mesh.asset@1`** (the issue's field): `strands: {from: <part>, root: <part>, width: m}`. `from` names
   the asset's node whose mesh holds the strands as line primitives, and `root` the skinned mesh node whose triangles
   hold their roots, each by its import ID, as `item#<node>` sub-addresses name nodes (Asset: skinned playback). The
   issue writes `from: line primitives` and `root: named part`; naming both by part is the reading that keeps them
   alike. This suite gives `{from: "hair", root: "scalp", width: 0.002}`.
2. **A strand in the file**: one glTF line strip primitive (mode 3), its points in order, its first point the root,
   on a node with no skin, in the bind pose's space. The base lists every line primitive (modes 1–3) as `mode/lines`;
   a strip is the one mode whose primitive is exactly one strand of up to 32 points.
3. **`strands: [item ID]` on a `view3d` call**, beside the base's `preskin: [item ID]` and `sway: [item ID]`, which
   read back what the GPU drew: each drawn frame's row then carries
   `strands: {<item>: [{points: [[x, y, z], …]}, …]}`, one entry per strand in the asset's order (line primitives by
   node, then by primitive index), the points the strand pass drew in that frame, in world metres, `points[0]` the
   root. The tests read only `points[0]` and the count.
4. **`--planted strands_previous_preskin`** on `deep-gpu run`, the base's way to a wrong program: the strand pass roots
   each strand on its triangle as the pre-skin left it at the previous evaluated time, so the strands trail the head
   by one evaluated time. It shows in the `strands` read-back (the points that pass drew) and in the pixels.

Used as the base has them: `evaluate: ["items/<id>/skinned"]`, whose frame `values` entry is
`[{node, primitive, positions, normals, tangents}]` in world metres in the file's vertex order (#526); and
`determinism: {at_times: [flick]}` on a `view3d` call, whose reply carries `determinism: {result: "PASS" | "FAIL",
frames: [{t, play: {pixel_hash}, seek: {pixel_hash}}]}`, the GPU pixel hash of a canonical render played from 0 to t
against one started 1 s later and sought back to t, on one machine (#173, #1897).

## Readings where the issue leaves a choice

- **"Stays on its triangle within 0.1 mm"** is read as: within 0.1 mm of the place on its triangle that its
  barycentric coordinates from the bind pose give, that triangle as the CPU evaluation skins it at t. The design binds
  each root at import "by barycentric coordinates" and moves it "with that triangle's skinned pose", so this is the
  root's own place; it is at least as strict as the distance to the triangle, and a root that slides inside its
  triangle fails it. Each root sits strictly inside one triangle, so its triangle and coordinates are unambiguous.
- **The triangle at t** comes from the CPU evaluation (`items/<id>/skinned`), which #526 holds within 1e-5 m of an f64
  reference and of the GPU pre-skin's read-back; **the root** comes from the strand pass's own read-back.
- **"50 sampled times"**: frames 1 to 50 at 100 fps, every hundredth of a second of the turn, its end at 0.5 s included.
- **"The same pixel hash seeked or played on one machine"**: the base's determinism check on `view3d` at those 50
  times, read whole (`result` PASS and each time's two hashes equal). The check alone would pass with no strands
  drawn, so each played hash must also differ from that of the head with no hair at the same time.
- **Width**: 2 mm rather than the 80 µm default, so each strand covers pixels at 320 × 240.

## Run them

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/482-redraft-ac2-b \
  --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
```

The file builds `deep-gpu` (`cargo build --locked -p deep-gpu-layer --bin deep-gpu`) through `scripts/lease` once, in
`beforeAll`, with `526/gpu/helpers.ts`'s `useBin`. It draws on macOS's Metal device and reads INCONCLUSIVE elsewhere.
`lane.json` runs the folder alone: it builds into this checkout's `target/`. `BASE-FAILURE.txt` records its run on the
base: the build finished, and no test grant came within 60 minutes, so it reads INCONCLUSIVE and no test has a base
outcome.

## What this suite doesn't cover

- Across machines: the criterion asks one machine, and the GPU pixel hash is compared on one machine only.
- The roots under seeking: the first test plays the turn in order; seeking is the second test's, by pixels.
- Strand counts and their limits (100,000 strands, 32 points), ribbons facing the camera, coverage under MSAA, the
  fiber lobe and hair cards, and the pre-skin count with strands (criterion 5): other criteria's.
- Where a root that lies on no triangle binds: every root here lies on one.
