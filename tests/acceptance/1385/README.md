# Acceptance tests for #1385: rivers and lakes from a hydro job

Written first, blind, from issue #1385, the design sections it links and the base commit 85163f49e1, by a job that
never saw an implementation; none existed, and no other worktree, branch, pull request or stash was read. There is no
oracle page for this issue; every fixture is worked from the issue's rules. The implementing agent doesn't edit these
files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- Issue #1385: Scope, Fields, the seven criteria (IDs by `scripts/proof-change.mjs`'s rule), Proof.
- `node scripts/design-section.mjs --issue 1385`: Asset job: modeling, simulation and render kinds (with "As built
  (#969)"); Builder plate: terrain.
- At the base, for names and shapes only: `packages/jobs/asset-tools/{index.ts,erode/run-erode.mjs}`,
  `packages/jobs/asset-tools/nav/terrain.mjs` (the plate's expression functions), `crates/deep-canvas-scene3d/src/
  terrain.rs` (the cell split and the heightmap reader), `crates/deep-gpu-layer/src/{view3d_args.rs,effects/
  authored.rs}` (view3d's targets, `assets` and `patches`), `scripts/taste.mjs`, and the suites `969`, `968`, `447`
  (document `channels` moving the camera) and `1216` (`mesh.asset@1`).

## Run it

```sh
npm ci
export PATH=$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH
NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/1385 --no-file-parallelism --testTimeout=3600000
node node_modules/typescript/bin/tsc -p tests/acceptance/1385/tsconfig.json
```

Criteria 1, 2, 3, 4 and 6 run the hydro tool by Node on any machine. Criteria 5 and 7 build `deep-gpu` with cargo
(`CARGO_TARGET_DIR` is honoured) and draw on Metal; off macOS they fail with a message starting `INCONCLUSIVE:`.
Every process is the tests' own; nothing leaves the machine and no model is called. The folder needs no lane of its
own.

## The taste call

`ac7-taste.test.ts` writes `docs/evidence/1385/network.png` (the uneven fork's river network), `lake.png` (the two
basins, both filled) and `low-pass.apng` (60 frames at 15 fps of a camera passing 18 m up along the two basins, from
x = 140 m to −140 m, by the document's `channels`), the renderer's own frames, and prints their SHA-256. Record the
call in `tests/acceptance/1385/TASTE.json` as #969's: `{issue: 1385, criterion: "#1385.0826e246", verdict:
"looks_right" | "looks_wrong", who, when, screenshots: {"network.png": sha256, "lake.png": sha256, "low-pass.apng":
sha256}, note, maker}`. No call, or one on other pictures, is INCONCLUSIVE.

## Fixtures

Each is a `plate@1` item whose terrain height is an expression over position (`helpers.ts`). Sample `[col, row]` sits
at x = −size[0] ÷ 2 + col × spacing, z = −size[1] ÷ 2 + row × spacing (#2014). Ground between samples is read from
the plate's two triangles a cell, split from the (col, row + 1) corner to the (col + 1, row) one (#2014).

- Fork (1, 2, 4): 240 × 120 m at 2 m (121 × 61 samples, 4 m² a sample), `FORK`: a valley along z = 0 for x ≤ 0
  falling 2% toward −x, splitting for x > 0 into two valleys along the grid's diagonals z = ±x, side slopes 10%. On
  the diagonals every valley sample falls to the next, so no depression forms. By symmetry the two valleys drain
  equal areas, about 0.0052 km² each (the ridge row z = 0 goes to one of them, 232 m², under 5%), and meet at the
  origin, where the area doubles to about 0.0107 km², so width a × A^0.5 grows by √2. Hillslope flow lines run
  straight to a valley without meeting, so at `threshold` 0.001 km² only the two valleys carry rivers (a priority
  flood and steepest descent worked here find exactly two river heads, one a valley).
- Uneven fork (1, 6, 7): `UNEVEN_FORK`, the same plate with the valleys z = 0 and z = x for x > 0. The bisector
  z = x ÷ 2 splits the x > 0 half: the side valley drains about 0.0030 km² where it meets the straight one, which
  drains about 0.0104 km². At 0.001 km² both carry rivers and the side valley's curve flows into the straight one's;
  at 0.005 km² the side valley's curve is gone and the straight one, with the trunk below, stays with its last point.
- Two basins (1, 2, 3, 7): 300 × 100 m at 2 m (151 × 51 samples), `TWO_BASINS`: the plane 0.02 x + 10 less two cones
  3 m deep and 30 m in radius centred at x = 80 m and x = −40 m on z = 0. The cones' sides (10%) are steeper than the
  plane, so each rim's lowest sample is where the circle meets the plane's downhill side: the upper basin spills at
  x = 50 m, 0.02 × 50 + 10 = 11.0 m (a sample: col 100), the lower at x = −70 m, 8.6 m. Every path out of the upper
  cone crosses a sample outside it next to one inside, all at x ≥ 50 m, so 11.0 m is its spill height. The upper
  lake's outlet runs down the plane along its row into the lower lake; rows of the plane alone gather at most 151
  samples (604 m²), under `threshold` 0.002 km², so only the outlets carry rivers.
- Sloped reach (5): 100 × 40 m at 1 m, `REACH`: a floor 12 m wide falling 5% toward −x with a 5% V to its centre line,
  and banks rising at 50% beyond |z| = 6 m; `threshold` 0.0005 km², `width: {a: 200, b: 0.5}` so the river is metres
  wide. The camera stands 6 m off the centre line at x = 20 m looking at the river 10° down; the ray reflected at the
  centre pixel meets the far bank near z = 8 m. The river starts near x = 28 m (0.0005 km²), so a flat mirror at the
  reach's top stands about 0.4 m above the water at x = 20 m and moves that point about twice that up the bank, some
  2.5 m along it.

## Assumed surfaces

Where the issue and design leave a shape open, this job chose the one below; the implementer builds to it.

1. **The tool.** `packages/jobs/asset-tools/index.ts` registers `deep.registerJob('hydro', {outputs, …})` and exactly
   one `deep.registerJobTool('hydro', {tool, run: {dir, entry}})`. The tests run `node <asset-tools>/<dir>/<entry>`
   with `erode`'s protocol: stdin `{"params", "inputs": {"heights": base64}}`, stdout `{"outputs": {name: base64}}`
   or `{"refused": text}`, `DEEP_TARGET_TRIPLE` set.
2. **The input `heights`** is what erode's `from` takes: a `plate@1` item's JSON, or a 16-bit greyscale PNG with the
   params `range` and `spacing` (so an erode job's `height` output and its receipt's `range` name one). The tests send
   plates.
3. **Params**: `threshold` (km², drainage area above which a sample is river), `width: {a, b}` (w = a × A^b, A in
   km², w in m; defaults 2 and 0.5), `freeboard` (m). Outlets are the plate's edges, as erode's default.
4. **Outputs**:
   - `surface`: the swept water surface and the lakes' flat surfaces as one binary glTF (positions in m in the plate's
     frame, y up, triangles), with its flow from the curve's tangent; drawn by a `mesh.asset@1` item naming it by hash.
   - `bed`: the heights with the river beds carved, a 16-bit greyscale PNG over the receipt's `range`, one pixel a
     sample, drawn by the plate's `height: {heightmap: {sha256, range}}`; `bed.f64` the same heights, f64
     little-endian, row-major. This is the ground criterion 2 reads.
   - `rivers`: JSON `{curves: [{id, to, points: [{x, z, ground, surface, area, width}]}]}`, one point a sample of the
     curve, from upstream to downstream along the receivers, `x`, `z`, `ground`, `surface` and `width` in m, `area` the drainage area in km². `to` is the `id` of
     the curve it flows into, or null when it ends at an outlet or a lake. Where two rivers meet, the one with the
     larger area (ties: the lower sample index) goes on under its ID and the other ends. A curve's `id` is formed from
     its last sample (e.g. `"<col>,<row>"`), so a rise in `threshold`, which only shortens a curve at its head or drops
     it, leaves every kept curve's ID and last point as they were.
   - `lakes`: JSON `{lakes: [{id, level, spill: [x, z], outlet}]}`, `level` in m, `outlet` the `id` of the curve
     leaving at the spill (it starts there at the level), or null.
   - `receipt`: JSON `{size: [nx, ny], spacing, range: [min, max]}` of `bed`.
5. **Freeboard** bounds rivers: every river point's surface is at most `freeboard` above the ground under it. A lake
   stands at its spill level (criterion 3); no vertex of `surface`, lake or river, is below the ground.
6. **The reflection reading.** `deep-gpu run`'s `view3d` takes the target `reflection_hit`: a file `<sha256>.f32` of
   four little-endian f32 a pixel, rows top-down, `[x, y, z, hit]`: the world point the reflected ray from the water
   at that pixel meets on the height field, and `hit` 1, or 0 where it takes the sky (and where no water is drawn).
   `view3d`'s `assets: {sha256: path}` feeds both the heightmap and the `mesh.asset@1` glTF, as at the base.
7. **The plant.** `deep-gpu run --planted water_planar_mirror` reflects every water pixel through one horizontal
   mirror at the level of the surface's highest vertex (the reach's top, as #166's mirror at its first part's level).
   Criterion 5 reads the miss: the planted point is more than one cell from the traced one and at least the reach's
   drop (that top less the surface where the centre pixel meets it) away from it, or it takes the sky.
8. **The recording** moves the camera by the document's `channels` (`{target: "items/cam/params/position/0", type:
   "f32", keys}`), as #447's suite moves it, through `view3d` with `capture: "every"`.
