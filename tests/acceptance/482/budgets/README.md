# Acceptance tests for #482, criteria 4 and 6: the combined envelope and the budgets of subsurface and strands

Written first, from issue #482 (its Scope, its Fields block, its eight criteria, its Proof line), the design sections it
links and those they lean on, its oracle page, and the base commit `2500bfa8d8` ("Merge pull request #6030 …"), by a
job that never saw an implementation; none existed. The implementing agent doesn't edit these files (AGENTS.md, Proof);
a dispute goes to a blind redraft of this job (design: Dogfooding). Other jobs write criteria 1 and 7 (`../lobe/`) and
2, 3, 5 and 8 (`../strands/`); this folder holds only criteria 4 and 6.

## What was read

- Issue #482 and its oracle page (`doneright/oracles/issues/482.md` in `DeepBuildAI/deepbuild`): no upstream test for
  criteria 4 and 6 ("The combined envelope … is our own budget on the reference Mac"; "GPU time budgets on the reference
  Mac; no upstream test measures our build").
- `docs/technical-design.md`: Subsurface and hair; Skinned playback; Every task carries its own budgets (five runs after
  warm-up, the margin, compared with the merge base); The reference Macs (four, their displays, `gpu_others` under the
  line); Dogfooding.
- `docs/canvas-primitives.md`: Material: hair (its fields, "strands two triangles a segment: 50,000 strands of 16 points
  are 1.5 million triangles, about 2 to 3 ms at 1080p with 4× MSAA"); Asset: skinned playback (the pre-skin every pass
  reads, strands rooted on the item among them); Object (`materials` by named part).
- At the base: `crates/deep-gpu-layer/src/envelope.rs` (#1903's `envelope`: its fixtures, the scene row's `frame_time`
  with `passes`, `gpu_memory`, the five-run rule, `same_machine`; it reads no assets, so a `mesh.asset@1` draws nothing
  in it), `view3d.rs` and `view3d_reply.rs` (`timings`: each frame's `gpu_ms` and `passes_ms`; the reply's `surface`
  with `msaa`, `internal_px`), `crates/deep-scene3d-render/src/lib.rs` (`MSAA = 4`), `sss.rs` (the pass names
  `scene3d.subsurface_share` and `scene3d.subsurface_spread`), `skins.rs` (`preskin`),
  `crates/deep-canvas-scene3d/src/gltf.rs` and `gltf/walk.rs` (a primitive whose mode isn't triangles is left out, and
  a mesh with only such primitives is refused `mode_unread`), `scene/scattered.rs` (`mesh.asset@1`'s `overrides` by node
  ID, merged into the node's material; picks `item#node`), `crates/deep-canvas/src/budget.rs` (the showpiece's 10 ms and
  512 MB); `scripts/benchmark.mjs` (`fingerprint`, `judgeMachine`, `judgeLimit` with `idle`, `loads` and `others`),
  `scripts/throttle.mjs` (`timed` grants, `gpuMark` and `gpuOthersSince`); the suites `tests/acceptance/1903/` (the
  envelope's surface), `173/envelope.test.ts` (an every-pass stand-in judged on the reference Mac's own GPU),
  `481/` (subsurface's fields and readers), `526/gpu/` (the skinned character, `ac14-budgets.test.ts` and `measure.ts`:
  five rounds under a timed grant alternated with the merge base's build), `428/budgets.test.ts` (a lobe's added GPU time
  at 1080p as the median with it less the median without), `487/` (`gpu_others` in `judgeLimit`).

## What the base already does, which these tests don't credit

Read from the base's code; no run checked it (`BASE-FAILURE.txt`). `view3d` draws a skinned glTF head through the pre-skin, with `overrides` putting #481's `subsurface` on its face
node's material, and reports each frame's GPU time at 1920 × 1080 with 4× MSAA. There are no strands: a mesh whose
only primitive is lines is refused `mode_unread`, and `strands` and `hair` are no fields. The `envelope` takes no
assets, so a `mesh.asset@1` scene draws nothing in it, and no planted name below is in `Planted`.

## Run them

Both files build `deep-gpu` through `scripts/lease` and draw on macOS's Metal device, `ac6-budgets.test.ts` also builds
the merge base's `deep-gpu` apart (`git merge-base HEAD origin/main`, exported with `git archive` into
`target/acceptance-526-gpu-main/`, #526's helper, shared with that suite), and both time GPU work under a timed grant
(`scripts/throttle.mjs timed --wait 60 -- node timed.ts`), so the folder runs alone (`lane.json`).

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/482/budgets \
  --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/482/budgets/tsconfig.json
```

Off macOS a test fails `INCONCLUSIVE:`. The timing parts count only on a reference Mac (Mac15,7, Mac15,12, Mac17,10 or
Mac18,1) on mains power, Low Power Mode off, thermal state nominal, with every timed run leaving a core idle and the
GPU's other users under `judgeLimit`'s line; anywhere else, or with no timed grant in 60 minutes, they fail
`INCONCLUSIVE:`, never pass. Each test writes into its own temporary folder and deletes it. `BASE-FAILURE.txt` says why
the suite wasn't run at the base and what the base's code says each test meets first.

## Criteria to tests

IDs are the first 8 hex digits of SHA-256 of each criterion's text, trimmed, whitespace collapsed, the leading `- [ ] `
dropped (`scripts/proof-change.mjs`: `criterionId`).

| ID | Criterion (short) | Tests, what each asserts, and the wrong programs |
|---|---|---|
| AC4 `#482.4829b738` | In the combined envelope (#404), a subsurface face and 50,000 strands in frame beside every other pass hold the envelope's totals on the reference Mac | `ac4-envelope.test.ts` (1): the head scene (below) in `envelope` on this Mac's GPU with its asset: a 1 s envelope's scene row lists the passes `preskin`, `scene3d.subsurface_share`, `scene3d.subsurface_spread` and one whose name starts `scene3d.strands`; then, on a reference Mac only, under one timed grant, the 60 s envelope at the display's full size: the same passes, the scene's `frame_time` (limit 10 ms) and `gpu_memory` (limit 512 MB) each PASS, and `--planted strands_drawn_16_times` reads `frame_time` FAIL. Catches: the base (no asset read, no strand or subsurface pass); an envelope that drops the head; strands that cost far more |
| AC6 `#482.38c5d324` | On the reference Mac, compared with the merge base: subsurface on a face filling half a 1080p frame adds under 0.8 ms of GPU; 50,000 strands of 16 points draw in under 3 ms at 1080p with 4× MSAA | `ac6-budgets.test.ts` (2). 1 (any Mac): at 1920 × 1080 with `surface.msaa` 4 and `internal_px` [1920, 1080], the face part `head#face` covers 45–55% of the frame's object IDs, the subsurface lobe changes at least 5% of its pixels, and the 50,000 strands change at least 1% of the head's frame. 2 (reference Mac): a probe that every fixture's frames carry `gpu_ms`; then five rounds after a warm-up under one timed grant, each round running the change, the merge base and the two planted programs in alternating order: per run, the median `gpu_ms` of the last 100 of 130 frames with subsurface less that without, under 0.8 ms, and with the strands less the bare head, under 3 ms, each by `judgeLimit`; `--planted subsurface_spread_64_times` and `--planted strands_drawn_16_times` each read FAIL against the same limit. Catches: the base (the strands' asset refused); a fixture that draws no strands or no lobe; a strand pass or a spread that costs far more |

## Assumed surfaces

The issue fixes the field names; these are the shapes this job chose, each the most natural beside the base's own. The
implementer provides exactly these.

1. **`strands` on `mesh.asset@1`'s params, as the Fields block names it**: `strands: {from: "hair", root: "scalp",
   width: 0.00008}`. `from` names the asset's part (its glTF node, by the name `overrides` and picks use) whose mesh
   holds the line primitives; `root` names the scalp part. The line primitives are one glTF primitive of mode 1
   (`LINES`), indexed: a strand is a chain of segments, each starting where the one before it ends, its first point the
   root, which lies on a triangle of the root part in the asset's bind pose. The asset with them imports (the base
   refuses it `mode_unread`). The line node has no skin; its points are in the asset's space at the bind pose.
2. **`hair` and `subsurface` on the material of an asset's part through `overrides`**, the base's map from node ID to
   material fields: `overrides: {face: {subsurface: {weight: 1}}, hair: {hair: {melanin: 0.3, redness: 0, roughness:
   0.3, azimuthal_roughness: 0.3, tilt: 2, ior: 1.55}}}` (the issue's defaults written out).
3. **`envelope` takes `assets: {sha256: path}`**, as `view3d` and `live` do (#1729), and each fixture's check and
   frames read its `mesh.asset@1` items from it. Its reply is #1903's; the scene row's `frame_time.passes` lists each
   pass its frames ran by the meter's `name`: the base's `preskin`, `scene3d.subsurface_share` and
   `scene3d.subsurface_spread`, and the strands' passes, each named starting `scene3d.strands`.
4. **`view3d` unchanged**: `timings: true` gives each frame's `gpu_ms`; `surface: {internal_scale: 1}` draws at the
   frame's size; the reply's `surface.msaa` is the geometry pass's sample count; `targets: ["final", "ids"]` and the
   frame's `picks` name the face's pixels `head#face`.
5. **Planted programs**, each reachable only through `deep-gpu run --planted <name>`, added to `Planted` in
   `crates/deep-gpu-layer/src/main.rs`:

| Name | The wrong program | Criterion |
|---|---|---|
| `strands_drawn_16_times` | Every pass that draws strands draws each strand's ribbons 16 times over, at the same place, so the frame looks as shipped; everything else as shipped | AC4, AC6 (a twin: a strand pass that costs far more) |
| `subsurface_spread_64_times` | The subsurface spread pass runs 64 times a frame over the same pixels, the last run's output kept, so the frame looks as shipped; everything else as shipped | AC6 (a twin: a lobe that costs far more) |

## Fixtures

Generated by `helpers.ts` (`generatedHeads`), written to each test's folder by SHA-256:

- **The head**, a skinned glTF: two joints, `neck` at (0, 1.45, 0) m and its child `head` at (0, 1.55, 0); an
  ellipsoid about (0, 1.66, 0) with radii 0.078, 0.105 and 0.095 m on a 101 × 200 grid, split by each triangle's centre
  into the part `face` (polar angle 50°–150° from the crown, within 70° of the front) and the part `scalp` (the rest),
  each its own node, mesh and material, every vertex weighted 1 to `head`: 20,200 grid vertices, a few hundred more
  where the parts split. Its clips: `sway`, the head turning ±5° about the vertical over 1 s, and `turn`, 0° to 90° in 0.5 s and
  back by 1 s.
- **Its strands**: the node `hair`, one `LINES` primitive of 50,000 strands of 16 points (750,000 segments, 15 a
  strand), each rooted at a point of a scalp triangle within 95° of the crown, by barycentric coordinates, and combed
  over the head 1–4% off its surface, 10° down at the front and to 115° from the crown elsewhere. The bare head is the same
  file without the `hair` node.
- **Documents** (`headDoc`): a showpiece with the head item `head` (`node: {scene: 0}`), a shadowed sun, a sky with
  ambient light, and a placement playing the clip from t = 0, repeating. The face view: a camera 0.52 m in front of the
  head's centre with 30° across the frame's width, where the face fills 49.8% of a 1920 × 1080 frame by a CPU
  projection of the fixture this job made (no GPU run checked it: see `BASE-FAILURE.txt`). The head view: a 30° camera at (0.42, 1.8, 0.62) on the head's three
  quarters, the strands in frame.
- **The envelope's scene**, its every-pass stand-in: the head view with `subsurface` on the face, the strands and the
  `turn` clip over a 60 s span, in a look with ambient occlusion (#526's) and frame history (antialias, window 8) beside
  the sun's shadow map, as the writer's payload at the display's size.

## Readings where the issue and design leave a choice

- **"The envelope's totals"** are the scene row's frame time against the showpiece's 10 ms by the five-run rule and its
  GPU memory against 512 MB, as #173's suite reads its envelope criterion. The calibration metrics stay BLOCKED until the
  owner sets their limits (#1903) and aren't this criterion's. "On the reference Mac" is the envelope's own
  `same_machine` verdict together with `judgeMachine` before the run.
- **"Every other pass"** is a stand-in, as #1903's and #173's suites read it: the build's other passes mostly have no
  fixture, so the scene carries the pre-skin, subsurface, strands, the sun's shadow map, ambient occlusion and frame
  history. "In frame" is the camera: AC6's first test shows the strands change the head view's frame.
- **The envelope run** is the design's 60 s, five runs, full screen at the reference Mac's display (3456 × 2234,
  2560 × 1664, 3472 × 2266 or 3024 × 1964). It runs under a timed grant, so the five runs see no other build.
- **"Adds under 0.8 ms of GPU"** is, per run, the median `gpu_ms` over the last 100 of 130 frames with subsurface less
  the median without it, in one process at 60 fps while the head sways (so every frame draws). **"Draw in under 3 ms"**
  is the same with the strands less the head without its `hair` node. A difference below 0 reads 0. Five runs after a
  warm-up round are judged by `judgeLimit` with each run's idle cores, load and `gpu_others`.
- **"Compared with the merge base"**: the merge base's own `deep-gpu` runs in every round beside the change, in
  alternating order, on the fixtures it can draw (the face with and without subsurface, the bare head), and its readings
  are printed beside the change's, as #526's suite reads it. They aren't judged: the merge base draws no strands, and its
  subsurface is #481's, whose added time the criterion limits only on the change.
- **"A face that fills half of a 1080p frame"** is 45–55% of the frame's pixels picked `head#face` at frame 0.
  **"With 4× MSAA"** is `surface.msaa` 4, the base's geometry pass. **"At 1080p"** is 1920 × 1080 drawn at internal
  scale 1.
- **The twins.** A timing check that passed whatever is drawn would pass a strand pass or a spread that costs many times
  as much; each test runs one under the same grant and requires its FAIL. Off a reference Mac both read INCONCLUSIVE, so
  the twins are only proven there.

## Not tested, because no criterion here asks

Hair cards, the fiber lobe's shape, roots on their triangles, seek against play, the fallbacks and their reports, the
palette count, the groom audit and the pictures (the other folders' criteria); the envelope's calibration metrics,
input on screen and `separate-items`; strands past 100,000 or 32 points; the glTF export. The implementer owes these a
mapping or a note (AGENTS.md: review requirement → change → proof).
