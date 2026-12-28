# Acceptance tests for #1912: the bake job

These tests were written first and blind, by a job that never saw an implementation of #1912. None exists at the base (`5aee25592`): `packages/jobs/bake` is missing. The implementing agent doesn't edit these files (AGENTS.md, Proof). A dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- Issue #1912: its scope, its fields (the `bake` params), three criteria and its Proof line. The IDs below are the first 8 hex characters of each checkbox text's SHA-256 (trimmed, whitespace collapsed, `- [ ] ` dropped).
- The design sections the issue links (`node scripts/design-section.mjs --issue 1912`), chiefly Asset job and its as-built notes for #1911.
- In `docs/canvas-primitives.md`: Material (`pattern`, `pattern_scale`, `pattern_seed`), Material: texture maps (`maps`, `normal_map`, `uv: uv1` on each map), GPU operator and the closed step list (seeded steps with `period`).
- The owner's surface brief for #1912, which covers:
  - the plug-in `packages/jobs/bake` (`deepbuild/bake`, kind `bake`, tool `deep-bake@1.0.0`, checks `bake.texels`, `bake.wrap`, `bake.padding`);
  - the params, the inputs `document` and `mesh`, the outputs (one 8-bit RGBA PNG per map and `receipt {mode, size, maps, evaluated, padded}`);
  - where each texel is evaluated in tile and atlas mode, periodic tiles, padding and the encodings;
  - the canvas's own evaluation: `deep-gpu`'s JSON-lines call `material_at`;
  - the renderer drawing a `material@1` with `pattern` and `op`, and one with `maps` and `normal_map` on uv1;
  - the plants under `DEEP_1912_PLANT` and the failure messages' words.
- At the base, for surfaces only: the suite `1911` (the world, `deep install`, `deep_job`, stored outputs, planted tools; copied, since suites don't import each other), the suite `423` (driving `deep-gpu run` and `view3d`, PNG reading), `1297` (a JSON glTF with an inline buffer for `mesh.asset@1`), `446` and `431` (a `gpu.material@1` item, `fbm@1`'s args and its `period`), `crates/deep-canvas-scene3d/src/light.rs` (a map slot `{sha256, uv}`, `normal_map`) and `gltf.rs` (`TANGENT`, `TEXCOORD_1`), `crates/deep-canvas/src/steps.rs` (`fbm@1`, `split@1 {x, pick}`, `compose@1`).

## Criteria and files

| AC | ID | File | Tests |
|---|---|---|---|
| AC1 | `#1912.6a6d7f4c` | `ac1-periodic-tile.test.ts` | a periodic 1.2 m tile at 64 px of a material with `stone_courses` (scale 1) and an op whose roughness is a 9-tap blur of an fbm with period 4 cells across the tile and whose normal is an fbm relief: each map's left column equals `material_at` with `period: [1.2, 1.2]` one texel past the right edge (i = size), and its top row the row one past the bottom (j = size), within one code; the maps tiled 3 × 3: no seam step exceeds the tile's largest central difference on its row or column; plant `blur-clamps` fails `bake.wrap` naming `roughness` and an edge, keeping nothing |
| AC2 | `#1912.aaaeddca` | `ac2-texel-centres.test.ts` | a 1 m tile at 64 px of an op of sine waves of position in base colour, roughness (0.5 to 0.9) and normal: every texel of the three maps equals `material_at` at u = (i + 0.5) ÷ size within one code, and every pair of neighbouring texels differs by more than one code in some map; baked at 512 px, a plane with uv0 = uv1 = (x, 1 − y) and tangent (1, 0, 0, 1) drawn orthographically at one texel a pixel under one sun, once with the procedural material and once with the baked maps on uv1: at least 99.9% of the final frame's pixels within 2 codes; plant `corner-samples` fails `bake.texels` naming a map and a texel, keeping nothing |
| AC3 | `#1912.a3450a66` | `ac3-padding.test.ts` | the treasure chest unwrapped by `planar-unwrap@1.0.0` at 1024 px (64 px/m, charts 32 px apart), baked in atlas mode at 1024 px with padding 16 and an op tint that varies with position: every texel outside the charts within 16 px equals its nearest chart texel and every other non-chart texel is (0, 0, 0, 0); the stored output `receipt`'s `evaluated` and `padded` are those counts; at mips 0 to 3 of the baked map, bilinear samples at 6 seeded points along each UV seam differ between the seam's two sides by no more than the change one mip texel across a non-seam edge (the quads' diagonals) of either chart; a rerun is a cache hit on the same hashes (the Proof); plant `no-padding` fails `bake.padding` naming `base_color` and an edge, keeping nothing |

| File | Holds |
|---|---|
| `helpers.ts` | the world (hub, `deep mcp`, cli socket), `deep install` of unwrap and bake, job runs, stored outputs, "kept nothing", the plants, the proof |
| `canvas.ts` | `deep-gpu` built through the throttle and driven by JSON lines (`material_at`, `view3d`), the encodings, PNG reading and writing, the documents and the glTF plane |
| `fixtures.ts` | the three bake documents: the layered periodic stone (AC1), the waves (AC2) and the chest's tint (AC3) |
| `atlas.ts` | the chest; chart texels from uv1 at texel centres; the padding rule; mips, bilinear sampling and the seam measure |
| `plant/` | the planted tool's entry (`plant.mjs.fixture`) and plug-in (`index.ts.fixture`) |

## Run them

```sh
npm ci
npm run build --workspaces
cargo build --locked -p deep-hook
NO_COLOR=1 node scripts/throttle.mjs test --wait 180 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/1912 --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/1912/tsconfig.json
```

- **One at a time** (`lane.json`): each test starts a real hub that runs sandboxed plug-ins and job tools through the supervisor, and AC1 and AC2 build and run `deep-gpu`.
- **Needs:** `ps`, a shell that may start the supervisor's sandbox, cargo on PATH, and for AC2's frames macOS's Metal device.
- `deep-gpu` is built on first use with `node scripts/throttle.mjs build -- cargo build --locked --bin deep-gpu` in this checkout's own target folder (`CARGO_TARGET_DIR` when set) and copied out.
- **Safety:**
  - Every hub folder is under `/tmp/dh1912-*` and is removed after its file; `deep-gpu`'s copies sit in the system temp folder.
  - The hub, `deep install` and `deep mcp` run with `HOME` set to the world's temp folder, and without the caller's `DEEP_*`, `XDG_*`, `GIT_*`, `CLAUDE*`, `CODEX*` or `NODE_OPTIONS`.
  - Every process this suite starts is stopped by its PID.
  - Nothing leaves 127.0.0.1, and no model is called.
- **The proof** is written to `$TMPDIR/deep-1912-proof/`, one JSON file per test: each bake's outputs by hash and its stored `receipt`, the chest's rerun with its `cache`, the measures, and each plant's failed reply.

## Choices where the brief left room

- **Every op reads position as `position@1 {space: 'world'}`**, the only space the operator check takes, then clamps it to ±16 m (`clamp@1`) before any arithmetic, since the check refuses a step that can overflow from position's ±F32_MAX range. The fixtures' parts sit at the origin unscaled, so world space is the part space the brief names. At the base, each fixture's procedural material was drawn on a plane by `deep-gpu view3d` to show the check takes all three ops (the run is in BASE-FAILURE.txt).
- **The receipt** the criteria read is the tool's stored output `receipt`, read from the evidence store by hash; the reply's own `receipt` is the hub's, and only its `cache` is read (the chest's rerun).

- **The canvas's evaluation** is always `material_at` on the same document the bake got, with `period: [tile, tile]` for the periodic tile and `null` otherwise; nothing here re-implements a pattern or a step.
- **AC1, one past the edge:** the left column is held to i = size, u = (size + 0.5) ÷ size, at position (u × tile, (1 − v) × tile, 0); the top row to j = size, below the tile's bottom edge.
- **AC1, tiled 3 × 3** is read in texture space, as a plane whose uv repeats the tile three times samples it at texel centres: at each of the two seams on every row and column, per channel, the step across the seam is at most the largest |T(k + 1) − T(k − 1)| inside the tile on that line.
- **AC1, the blur** is nine `fbm@1` taps 3 texels apart averaged in the op, so the taps at the tile's edges reach past it; the plant's message must name `roughness` (the only map the blur feeds) and one of left, right, top or bottom followed by `edge`.
- **AC2, the render** uses the same op at 512 px, where the waves are 48 texels or more long, drawn at one texel a pixel, so filtering the baked maps and evaluating the procedural material agree within 8-bit rounding; the baked material is `base_color [1, 1, 1, 1]`, `metallic 1`, `roughness 1` with `maps.base_color`, `maps.metallic_roughness` (G the roughness map, B the metallic map, composed here) and `normal_map`, each `{sha256, uv: 'uv1'}`. The frame must span more than 50 codes in red, so a frame that draws neither material can't pass.
- **AC2 redraft (the waves' roughness):** the first draft's roughness wave ran from 0.15 to 0.85. A dispute showed that at the base the waves frame drawn with its normal rounded to 8-bit codes inside the op is within 2 codes of the exact frame on only 98.49% of pixels: at roughness near 0.15 the highlight is narrow enough that an 8-bit normal step moves it by up to 20 codes, so the render half measured 8-bit normal precision under a near-mirror lobe, not whether the bake draws what the canvas draws. The criterion's 2 codes and 99.9% stand; the fixture's roughness wave now runs from 0.5 to 0.9 (0.7 ± 0.2), keeping the normal relief, the base colour waves and a change in every texel. At the base, with no bake, the same frame with its normal and roughness rounded to 8-bit codes inside the op is within 2 codes of the exact frame on 100.000% of pixels, the worst 2 codes (BASE-FAILURE.txt).
- **AC2, "changes in every texel"** is asserted on the canvas's own values: every horizontal and vertical pair of neighbouring texels differs by more than one code in one of the three maps.
- **AC3, padding 16 and charts 32 px apart:** a bilinear sample at mip 3 reads up to 12 px from its point, so padding 16 covers mips 0 to 3 and the gap keeps one chart's padding from meeting another's within them; the criterion's "within `padding` px" holds for any padding.
- **AC3, the seam measure:** mips are 2 × 2 box averages of the baked map in linear light (alpha as stored), sampled bilinearly with the edge clamped; differences are the largest over R, G, B (re-encoded to sRGB codes) and A. "The change across a non-seam edge" is, per mip, the largest change between two samples one mip texel apart straddling either chart's diagonal at the same seeded points.
- **AC3's plant message** must name `base_color` and the word `edge`.
