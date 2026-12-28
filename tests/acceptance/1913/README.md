# Acceptance tests for #1913: the bake from a high mesh

These tests were written first and blind, by a job that never saw an implementation of #1913. None exists at the base (`3cf3d37b6`): `packages/jobs/bake` takes `from: document` only and refuses `from: asset`. The implementing agent doesn't edit these files (AGENTS.md, Proof). A dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- Issue #1913: its scope, its fields (the `bake` params), two criteria and its Proof line. The IDs below are the first 8 hex characters of each checkbox text's SHA-256 (trimmed, whitespace collapsed, `- [ ] ` dropped).
- The design sections the issue links (`node scripts/design-section.mjs --issue 1913`), chiefly Asset job and its as-built note for #1912.
- The owner's surface brief for #1913, which covers:
  - the plug-in `packages/jobs/bake` (`deepbuild/bake`, kind `bake`, tool `deep-bake@1.0.0`, run entry `tool/bake.mjs`), and `bake.texels` as the check that judges an asset bake;
  - the params with `from: 'asset'` (`source` the sha256 of the source input, `cage`, `distance`, `maps` of `normal` and `curvature`), the inputs `mesh` (the low mesh as JSON with `uv1` and optional `normals`) and `source` (the high mesh as a .glb);
  - the texels, the ray, the tangent frame and the 8-bit normal encoding, the curvature map, missed texels, the outputs (`normal`, `curvature`, `receipt {from, mode, size, maps, evaluated, padded, missed}`);
  - what `bake.texels` names when it fails (`missed`, the count, the percentage, `charts` and their numbers, `a cage of <X> m fixes it`; `normal_convention` and `convention error`; the angle);
  - the plant `DEEP_1913_PLANT=green-down`.
- At the base, for surfaces only: the suite `1912` (the world, `deep install`, `deep_job`, stored outputs, "kept nothing", the planted tool wrapper, PNG reading and the proof files; copied, since suites don't import each other) and `packages/jobs/bake/index.ts` (how its tool registers, which the plant copies).

## Criteria and files

| AC | ID | File | Tests |
|---|---|---|---|
| AC1 | `#1913.f1b1fbc8` | `ac1-tangent-normals.test.ts` | the bumped 20,000-triangle sphere baked onto the 960-triangle sphere at 1,024 px with cage 0.01 m: the stored normal map, decoded in the low's tangent frame, is within 3° of the analytic bump normal on at least 99% of covered texels, and within half the bump's tilt on 99% of the texels tilting 2° or more; a rerun is a cache hit on the same hashes (the Proof); the planted `green-down` bake fails `bake.texels` naming `normal_convention`, `convention error` and an angle past 3°, keeping nothing |
| AC2 | `#1913.a75dfcd8` | `ac2-missed-and-curvature.test.ts` | the same bake at cage 0.001 m fails `bake.texels`, its reason naming `missed`, the count and the percentage of covered texels this suite's recast finds (above 1%), `charts` followed by the charts they lie in, and `a cage of <X> m fixes it` with X the largest gap rounded up to 0.00001 m, keeping nothing; at cage 0.01 m the stored `receipt` says `from: asset` and `missed: 0`, and the curvature map is above 0.5 at 95 or more of 100 seeded crest points and below 0.5 at 95 or more of 100 seeded trough points |

| File | Holds |
|---|---|
| `helpers.ts` | the world (hub, `deep mcp`, cli socket), `deep install` of the bake plug-in, job runs, stored outputs, "kept nothing", the plant, the two spheres written as inputs, PNG reading, the proof |
| `sphere.ts` | the bump, the low sphere with its uv1 charts, the high sphere and its .glb, covered texels and the tangent frame, the analytic hit and normal, the recast of missed texels and gaps, charts, the seeded points and their texels |
| `plant/` | the planted tool's entry (`plant.mjs.fixture`) and plug-in (`index.ts.fixture`) |

## Run them

```sh
npm ci
npm run build --workspaces
cargo build --locked -p deep-hook -p deep-evidence -p deep-replica
NO_COLOR=1 node scripts/throttle.mjs test --wait 180 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/1913 --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/1913/tsconfig.json
```

- **One at a time** (`lane.json`): each test starts a real hub that runs sandboxed plug-ins and job tools through the supervisor, and bakes 1,024 px by ray casting.
- **Needs:** `ps`, a shell that may start the supervisor's sandbox, and the hub's helpers `deep-hook`, `deep-evidence` and `deep-replica` built in this checkout's `target`. No deep-gpu and no Metal.
- **Safety:**
  - Every hub folder is under `/tmp/dh1913-*` and is removed after its file.
  - The hub, `deep install` and `deep mcp` run with `HOME` set to the world's temp folder, and without the caller's `DEEP_*`, `XDG_*`, `GIT_*`, `CLAUDE*`, `CODEX*` or `NODE_OPTIONS`.
  - Every process this suite starts is stopped by its PID.
  - Nothing leaves 127.0.0.1, and no model is called.
- **The proof** is written to `$TMPDIR/deep-1913-proof/`, one JSON file per test: each bake's outputs by hash and its stored `receipt`, the rerun with its `cache`, the measures, and each failed reply.

## Choices where the brief left room

- **"A 1 m sphere" is 1 m across**, radius 0.5 m. At radius 1 m the 960-triangle sphere's faces sag up to 9.6 mm inside the sphere, which with the 5 mm bump puts the source more than 0.01 m outside the low, so no correct bake could report `missed` 0 at cage 0.01 m.
- **The low sphere** is a UV sphere of 32 segments and 15 rings (11.25° steps, 960 triangles) with radial `normals`; its uv1 is written here, not by the unwrap job: four charts of 8 segments (90° of longitude) each, every chart its own vertices, laid out equirectangularly at u = 0.015 + 0.25 c + 0.22 × (column ÷ 8) and v = 0.02 + 0.96 × (ring ÷ 16), each pole triangle with its own pole vertex at its segment's middle. Faces run north cap, bands, south cap, segment by segment, so chart c is segments 8c to 8c + 7. With radial normals the low's N at a texel is the texel's own direction from the centre, so every ray is radial.
- **The high sphere** is a UV sphere of 100 segments and 100 rings (20,000 triangles), each vertex moved out along its direction by the bump, NORMAL the analytic normal there, positions and normals as float32, one node with no transform.
- **The bump** is 5 mm × (f − mid) ÷ half, f = Σ (d · a)^10 over the icosahedron's six vertex axes: +5 mm crests at its 12 vertices (the 12 lobes) and −5 mm troughs at its 20 face centres, mid and half taken from those two values. The icosahedron is turned (yaw 0.4 rad about z after pitch 1.424 rad about y) so every crest and trough lies at least 22.5° from the poles; among the yaws tried at that pitch (0, 0.2, 0.4, 0.6) 0.4 gave the reference curvature below the widest margin: at yaw 0, 12 of 100 trough points sit where the coarse low's own cotangent curvature is off enough to read above 0.5.
- **`distance` is 0.05 m**, past the deepest trough (5.09 mm inside the low) from either cage.
- **Checked analytically** in a scratch script in f64, on the same meshes (float32 high positions): the gap from the low out to the source runs from −5.09 mm to 9.46 mm over the 832,976 covered texels; at cage 0.01 m none is missed; at 0.001 m 328,658 are (39.46%), in charts 0, 1, 2 and 3, the largest gap 9.4607 mm, so the fixing cage is 0.00947 m. A reference bake (the high's NORMAL interpolated at the radial hit, in the brief's frame, plain 8-bit rounding) is within 3° of the analytic normal on 100% of covered texels, the worst 0.36°; with green flipped, 66.8%.
- **AC1, a flat map isn't the bump**: the bump's analytic normal tilts at most 2.87° from the low's N, so a map of flat normals would sit within 3° nearly everywhere (94.7% with the code 128, 128, 255; all of them with an exact (0, 0, 1)). The test also holds the map to the bump where it shows: on texels whose analytic normal tilts 2° or more from N, the decoded normal lies within half that tilt of the analytic normal on 99% of them. The reference bake does on 100%, a flat map on 0%, the green-flipped map on 17.6%.
- **AC1's plant message** must name `normal_convention`, `convention error` and an angle above 3, written with `°` or `degrees`.
- **AC2, the reason's numbers** are compared with this suite's own recast (the ray from the cage along −N at each covered texel's centre against the .glb's triangles): the count within 0.1% (or 3 texels), the percentage within 0.06 points (so one or two decimals both read), the charts exactly, in order, and the cage exactly to 0.00001 m. A chart is faces joined through a shared vertex index, numbered by each chart's lowest face.
- **AC2, the seeded points** are 100 directions within 5° of a crest (seed 1913) and 100 within 5° of a trough (seed 1914), each read at the texel holding its point on the low (the low face its direction passes through, uv1 by barycentrics, floor of u × size and v × size). Above 0.5 is R ÷ 255 > 0.5 and below is R ÷ 255 < 0.5, with alpha 255. A reference curvature (cotangent Laplacian with one-third areas on each mesh welded by position, ΔH at the radial hit) reads 100 of 100 on each side, the weakest crest ΔH +0.47 m⁻¹ and the weakest trough −0.24 m⁻¹.
- **The receipt** the criteria read is the tool's stored output `receipt`, read from the evidence store by hash; the reply's own `receipt` is the hub's, and only its `cache` is read (the rerun).
