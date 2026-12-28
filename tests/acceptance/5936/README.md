# Acceptance tests for #5936: the slab's shadow edge under a grazing sun

Written blind at the base `2500bfa8d8` (origin/main) from issue #5936, the design and that base. The job saw no fix, no
branch, no pull request, no other worktree and no other session's work. The implementing agent doesn't edit these files
(AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## Sources

- **The issue**, #5936: its account (the castle's lawn is a raised slab under a 12° sun; its shadow's edge follows the
  shadow map's texels, in teeth about 4 px apart and up to 5 px deep, at 1:1 in the 1280 × 800 picture), its table,
  scope, both criteria and Runs on. Its pictures were not opened.
- **The design**: `docs/canvas-primitives.md`, Light policy: cascades and Light policy: soft shadows
  (`node scripts/design-section.mjs --issue 5936`). **AGENTS.md.**
- **The base, for surfaces only**: `packs/examples/castle.json` and `castle.look.json`;
  `packs/composites-1.0.0/island@1.json` (the lawn is its `grass` step, a `plate@1`); `plate@1` in
  `crates/deep-canvas-scene3d/src/builders.rs`; the camera's orbit in `crates/deep-canvas/src/camera.rs`;
  `crates/deep-gpu-layer/src/view3d_args.rs` (the call's `targets`, `world`, `packs`, `cascades`) and `axes.rs` (`world`);
  `crates/deep-scene3d-render/src/shadow.rs` (the map's size); `is_derived` in `crates/deep-canvas/src/document/packs.rs`
  (a recipe's derived IDs); the suites `tests/acceptance/2033/` (its helpers and
  README, for the surfaces; nothing is imported from it), `tests/acceptance/1297/`, `1297-redraft-2047/`, the READMEs of
  `1297-redraft-5931/` and `1297-redraft-5931-b/`, and `tests/acceptance/422/helpers.ts` (how the castle is drawn);
  `scripts/proof-runs.mjs` (`twinsOf`, `twinOverlay`, the before lane), `scripts/proof-change.mjs` (`criterionId`),
  `scripts/lanes-lists.mjs` and `known-failures/` (which of #1297's files are live).

## Criteria to tests

Each test's name starts with `AC<n> #5936.<id>`; the ID is the first 8 hex digits of SHA-256 of the criterion's text,
trimmed and whitespace collapsed (recomputed from the issue body).

| ID | Criterion (short) | Tests |
|---|---|---|
| AC1 `#5936.3b6f5c99` | In the fixture and in the castle at 1280 × 800, the slab's drawn shadow edge stays within 1 px of the CPU rays' edge; the castle's sun settings of today fail it, naming the worst row | `ac1-slab-shadow-edge.test.ts`: the fixture (1), the castle as it ships (1) |
| AC2 `#5936.c1d859f3` | #2033's and #1297's tests still pass unchanged | `ac2-suites-unchanged.test.ts`: #2033's four files (1), #1297's two live files (1) |

## How AC1 is read

**"The edge CPU rays give."** Every quarter pixel of a window around the slab (its footprint's screen box, 24 px
wider each way) gets an f64 ray from the eye through the view's pinhole (+Y up, the field of view across the wider
side, as `crates/deep-canvas/src/camera.rs` orbits it). The ray meets the receiving plane, and from that point a ray
toward the sun asks whether the slab stands in the way. A sample is `lit` or `shadowed` by that alone; a sample whose
receiver point is hidden from the eye by the slab keeps its state, so the edge of a shadow the slab hides (under its
front edge) lies where the slab's silhouette hides it. The edge is every midpoint between two neighbouring samples of
opposite state; a pixel's distance from the edge is the distance from its centre to the nearest such point (to an
eighth of a pixel).

**"The drawn edge."** Three frames are drawn per scene: casting (A), the same with the sun's `shadow: false` (B), and
with the sun's `illuminance: 0`, all else kept (C). From the linear target (before exposure and the curve), a pixel's
drawn lit fraction is `(lum A − lum C) / (lum B − lum C)`: the share of the sun's light the casting frame lets through
there. A pixel is drawn lit at 3/4 or more, drawn shadowed at 1/4 or less, and between them it is part of the drawn
edge. The issue is silent on the level; this one is chosen because the teeth it describes are drawn partly shadowed:
on this base the castle's cap beside the lawn is drawn darkened by more than a quarter of the sun's light up to 8 px
from the rays' edge (`BASE-FAILURE.txt`), while its mid-level (1/2) contour strays under 2 px (1.86 px, read by an
earlier draft of this file), which would miss the teeth. The sun's 0.53° gives these casters a penumbra under a
millimetre, far under a pixel, so the rays' hard step is the edge to hold the drawn one to.

**"Stays within 1 px."** Judged pixels are those whose centre and four corners meet the visible receiver (no slab, no
other item in the way), within 16 px of the CPU edge, where the sun adds light (B − C over a quarter of the median).
Each judged pixel whose centre lies more than 1 px from the CPU edge must be drawn wholly on the side the CPU rays give:
lit (3/4 or more) outside the shadow, shadowed (1/4 or less) inside it. A pixel that isn't is the drawn edge straying
past 1 px; the test lists, row by row, the farthest such pixel from the rays' edge, and fails naming the worst row
first: its row, its column, how it is drawn (its lit fraction), what the rays say and its distance from their edge.

**"The sun settings the castle ships today fail it, naming the worst row."** Read as the criterion's planted failure:
on this base the castle ships its sun with 3 cascades, `split` 0.6 and `shadow_far` 140, and both tests draw with those
settings, so the base run is the proof that the tests fail on them, naming the worst row (`BASE-FAILURE.txt`). The
proof lanes count a test that fails on the merge base at its assertion as proven; no twin is laid for it.

## The scenes

- **The fixture** (`scenes.ts`, `fixture`): "a slab on a plane under a 12° sun", drawn at 1280 × 800 from the castle's
  own frame-0 camera (orbit azimuth 0, elevation 8°, distance 62 m about (3, 7, −2), fov 50°). A 64 m square ground
  plane at y = 0 and a slab 20.8 m square (the castle's lawn: the island's radius 16 × 1.3) and 0.1 m tall resting on
  it, both `mesh.asset@1` items whose positions-only JSON glTF holds their triangles in world coordinates, so the CPU
  rays meet exactly the triangles the renderer reads (f32 as the file holds them). A black sky with no ambient; a grey
  plane and a green slab; a 10 lx `light.sun@1` at `rot` (−12, 48, 0), the castle's sun direction, 12° up. Its
  shadow settings are the castle's: every param of the castle's sun but `illuminance`, `color` and `shadow`, and the
  castle document's `light_policy` when it has one, are read from `packs/examples/castle.json` when the test runs. A
  neutral filmic look at exposure 0 (the linear target is read before it).
- **The castle** (`scenes.ts`, `castleDocs`, `castleScene`): `packs/examples/castle.json` with `castle.look.json`, its
  pack folder `packs/composites-1.0.0`, frame 0 (azimuth 0 by its orbit channel) at its own 1280 × 800. The variants B
  and C are copies of the castle with only the sun's `shadow` or `illuminance` changed. The slab is the lawn: the
  island's `grass` step, a `plate@1` 1.3 × the island's radius square, 0.02 m above the island's top (`island@1.json`,
  checked when the test runs). The receiver is the island's top, the plane y = the island's y, within 0.92 × its
  radius of its centre (inside the 9-sided cap). Every other solid of the castle (the island's rocks, towers and their
  merlons, walls, keep, lamps, the far island and its tower, the cloud bank's balls) is the box of the world vertices
  the GPU layer reports for it (`view3d`'s `world`), asked for by the IDs a recipe's derived items carry,
  `<item>.<step>[.<index>]`, read from the recipes. The windows are `mark.box@1` primitives, for which `world` reports
  no vertices (it reads meshes), so each is the box its document gives: its `pos`, unturned, and its `size`. Each box
  is grown by 0.5 m; a sample whose ray to the eye or to the sun meets one is not judged and is no part of the edge, so
  the CPU rays say nothing they can't be sure of, and no other item's shadow is counted as the lawn's. The castle's
  `puff@1` items are volumes, not solids, and the gate is an opening its wall's mesh already holds, so neither is
  modelled. The test checks that `island.grass`'s vertices span exactly the lawn it models and that `island.body`'s
  top is the flat cap at the island's y and radius.

## Guards

So an empty, unshadowed or misplaced frame can't pass, each scene must: hold `scene3d.shadow` among the casting
frame's passes and report as many cascade maps as the sun names; name the receiving item (`plane`, or `island.body` or
`island`) in the object-ID target at 99% or more of the pixels the CPU rays put whole on it; gain light from the sun at
99% or more of the pixels beside the slab; and darken by more than half the sun's light at least one visible pixel the
CPU rays put in the slab's shadow. The fixture must judge 200 or more pixels more than 1 px inside the slab's shadow
and 2,000 or more more than 1 px outside it. The castle must judge pixels in 10 or more rows. In the castle the lawn
stands 2 cm proud, so its shadow beside the left edge is under 2 px wide and no judged pixel lies more than 1 px inside
it (0 on this base): there the test sees shadow drawn too far, and the fixture's 0.1 m slab, whose shadow is several
pixels wide, sees both directions.

## How AC2 is read

"#2033's tests" are its four files. "#1297's tests" are the live files that hold its criteria on this base:
`tests/acceptance/1297/convex-sun.test.ts` (AC1) and `tests/acceptance/1297-redraft-2047/ac2-shadow-edge.test.ts` (AC2,
which runs #424's cutaway suites and #422's cascade suites). Its AC3 test in `1297-redraft-2047/` is retired by
`known-failures/` in favour of the two `1297-redraft-5931` folders. Those AC3 redrafts are left out: they hold #1297's
report of the castle's and others' picture hashes to the pictures the program draws, and the issue says a change here
moves the castle's pictures, so they would fail on any change that meets AC1; the issue names #422's, #2516's and
#2691's records as the ones that need new readings, and this reading is flagged for the owner.

"Unchanged" is held on the bytes: each file run and the helpers it imports keep the base's SHA-256. "Still pass" is
the checkout's own vitest running the files, one at a time, and every test in them passing: none failed, skipped or
missing. A test of theirs that fails with its own `INCONCLUSIVE:` message, or skips, makes this one INCONCLUSIVE (a
skip, never a pass); a failure anywhere is a failure.

## Twins

`twins.json` maps AC2 to `no-bias` (`twins/no-bias/lines.json`): the same five lines #2033's `no-bias` twin edits in
`crates/deep-scene3d-render/src/` (`scene3d.wgsl`, `sun_plane.wgsl`, `local_lit.wgsl`): the sun's and the local
lights' shadow lookups with no bias and no normal offset. #2033's AC1, AC3 and AC4 fail on it (`TWINS-RUN.txt`). The
issue keeps #2033's bias out of scope, so the change shouldn't touch these lines; a twin whose lines no longer match
reads BLOCKED, never a pass. AC1 needs no twin when its tests fail on the merge base (above).

## Runs on

Every test first reads the machine: off a reference Mac (`crates/deep-show/reference-macs.json`, plus the Mac18,1 as
#2033's suite counts it) it skips with `INCONCLUSIVE: …`, never a pass; on a software adapter (the full lane's device
type `cpu`) it throws `BLOCKED: …`.

## What was run

Each file once on the base and the twin once, on a Mac17,10 (`BASE-FAILURE.txt`, `TWINS-RUN.txt`):

| File | Base | Twin |
|---|---|---|
| `ac1-slab-shadow-edge.test.ts` | both FAIL, as AC1 asks. The fixture: worst row 619 (x = 286, lit fraction 0.25 where the rays say shadowed, 4.33 px from their edge), 540 px in 123 rows. The castle: worst row 595 (x = 822, lit fraction 0.70 where the rays say lit, 8.33 px), 329 px in 30 rows | none (the base failure is the proof) |
| `ac2-suites-unchanged.test.ts` | #2033's four files PASS; #1297's INCONCLUSIVE (skip): 3 tests pass, and #1297-redraft-2047's #422 showpiece test is INCONCLUSIVE off a Mac15,7 or Mac15,12 | `no-bias`: #2033's test FAILS (its AC1, AC3, AC4) |

On a Mac17,10, #1297's half of AC2 can't pass: one of its tests reads #422's showpiece budget, which counts only on a
Mac15,7 or Mac15,12. It reads INCONCLUSIVE here by #1297's own test, not by this suite.

## Run them

```sh
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run tests/acceptance/5936/ --testTimeout=25200000 --no-file-parallelism --reporter=verbose
node node_modules/typescript/bin/tsc -p tests/acceptance/5936/tsconfig.json
```

The files build `deep-gpu` with cargo, draw on macOS's Metal device, and write only into temporary folders they delete.
`lane.json` keeps the folder alone (binary).
