# Acceptance redraft of #1912's AC3 for #4615: the bake's padding across the chest's seams, from a .glb unwrap

A blind redraft, written by a job that never saw an implementation of #4615. Issue #4615 makes the unwrap job read and write binary glTF, so the chest now goes into the unwrap as a .glb and the unwrap's stored .glb goes into the bake as its `mesh`. Only #1912's third criterion is redrafted; AC1 and AC2 stay in `tests/acceptance/1912/`. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

## What was read

- Issue #1912: scope, fields (the `bake` params), the three criteria and the Proof line. The ID below is the first 8 hex characters of the SHA-256 of the checkbox's text (trimmed, whitespace collapsed, `- [ ] ` dropped).
- Issues #1911 and #4615.
- The design sections #1912 links (`docs/technical-design.md#device-gate-capture-and-export` and `docs/canvas-primitives.md#asset-job`, read by anchor, since `--issue 1912` refuses a closed issue), and in the Asset job section the paragraphs "As built (#1911)" and "As built (#1912)".
- The owner's surface brief for #4615: the unwrap's input and output `mesh` as `model/gltf-binary` (items from the default scene's nodes, faces across primitives, `TEXCOORD_1` as FLOAT VEC2, `_SOURCE`, excluded faces at uv1 (0, 0)), the receipt unchanged, and the bake's `mesh` input in atlas mode as the unwrap's stored .glb, as is. Where it and the "As built" paragraphs differ, the brief wins.
- At the base, for surfaces only: `tests/acceptance/1912/` except `ac3-padding.test.ts` and `atlas.ts` (the world, `deep install`, job runs, stored outputs, kept-nothing, the plants, the tinted chest document; copied, since suites don't import each other), `packages/hub/src/jobs.ts` (inputs by absolute path or by SHA-256 in the evidence store, the cache), `packages/evidence/src/index.ts`, `packages/jobs/asset-tools/mesh/gltf.mjs` (for the .glb layout), and the bake's and unwrap's `deepbuild.json`. The bake's descriptor `run: {dir, entry}` is read at test time by importing its `index.ts`, as #1912's suite does.

## Criterion and file

| AC | ID | File | Tests |
|---|---|---|---|
| AC3 | `#1912.a3450a66` | `ac3-padding.test.ts` | the treasure chest written as a .glb (two primitives under one node, one mesh), unwrapped by `planar-unwrap@1.0.0` at 1024 px (64 px/m, padding 32), its stored .glb passed by hash as the bake's `mesh`, baked in atlas mode at 1024 px with padding 16 and a tint that varies with position: every texel within 16 px outside the charts equals its nearest chart texel; at mips 0 to 3 the base colour sampled bilinearly at 6 seeded points along each UV seam differs between the seam's two sides by no more than the change across a non-seam edge of either chart; a rerun of the unwrap and the bake is a cache hit on the same hashes (the Proof). Planted `no-padding` on the same stored .glb: fails `bake.padding` naming `base_color` and `edge`, storing nothing |

| File | Holds |
|---|---|
| `world.ts` | the world (hub, `deep mcp`, cli socket), `deep install` of unwrap and bake, job runs with inputs by path or hash, stored outputs, kept-nothing, the planted bake, the proof |
| `chest.ts` | the chest's boxes, a .glb writer, a .glb reader giving each item's faces across primitives with POSITION and the stored 32-bit TEXCOORD_1, and the tinted chest document |
| `seams.ts` | PNG reading, chart texels from uv1 at texel centres, the padding rule, mips, bilinear sampling, the seams and non-seam edges, and the seam measure |
| `plant/` | the planted tool's entry (`plant.mjs.fixture`) and plug-in (`index.ts.fixture`) |

## Run it

```sh
npm ci
npm run build --workspaces
cargo build --locked -p deep-hook
NO_COLOR=1 node scripts/throttle.mjs test --wait 180 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/1912-redraft-4615 --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/1912-redraft-4615/tsconfig.json
```

- **One at a time** (`lane.json`): each test starts a real hub that runs sandboxed plug-ins and job tools through the supervisor. No GPU: the criterion compares the bake's texels with each other, so `deep-gpu` isn't built.
- **Needs:** `ps` and a shell that may start the supervisor's sandbox.
- **Safety:**
  - Every hub folder is under `/tmp/dh4615-*` and is removed after its file.
  - The hub, `deep install` and `deep mcp` run with `HOME` set to the world's temp folder, and without the caller's `DEEP_*`, `XDG_*`, `GIT_*`, `CLAUDE*`, `CODEX*` or `NODE_OPTIONS`.
  - Every process this suite starts is stopped by its PID.
  - Nothing leaves 127.0.0.1, and no model is called.
- **The proof** is written to `$TMPDIR/deep-1912-redraft-4615-proof/`: the unwrap's and the bake's outputs by hash, the reruns with their `cache`, the counts and per-seam readings, and the plant's failed reply.

## Choices where the brief left room

- **The chest:** the body box 1 × 0.6 × 0.5 m centred on x and z with y from 0 to 0.6, and the lid box 1.1 × 0.2 × 0.6 m on it, y from 0.6 to 0.8. Each box is one primitive of 24 vertices (POSITION, NORMAL, TEXCOORD_0, 16-bit indices), its faces counter-clockwise seen from outside, under one node named `chest` that places the one mesh.
- **The bake's `mesh`** goes in as `{name: 'mesh', sha256}`, the unwrap's stored output by its hash, so it is the stored .glb as is; the document goes by path.
- **Chart texels** are those whose centre ((i + 0.5) ÷ 1024, (j + 0.5) ÷ 1024) lies in a face's stored uv1 triangle, edges included. Every chart texel must be opaque, so a bake that writes nothing can't pass.
- **Within `padding` px:** a non-chart texel whose centre is at most 16 px from a chart texel's centre; its nearest chart texel is the one at the least distance, ties to the earlier one in row order, as "As built (#1912)" says. It must equal that texel in all four channels. Texels farther out aren't read: the criterion says nothing of them.
- **Seams** are the chest's edges in 3D (two faces with the same two stored positions) whose two faces give different uv1 at those ends; **non-seam edges** are those whose two faces give the same uv1 (the quads' diagonals). Charts are faces joined through shared output vertices.
- **The seam measure:** mips are 2 × 2 box averages of the baked map in linear light (alpha as stored), sampled bilinearly with the edge clamped; a difference is the largest over R, G, B (as unrounded sRGB code values) and A. For each seam, 6 points t in [0.1, 0.9] come from one seeded generator (seed 4615); each side is sampled at the same t along its own uv1 edge. "The change across a non-seam edge of the same chart" is, per mip, the largest difference between two samples one mip texel on each side of a non-seam edge of either chart, at the same t values.
- **Why one mip texel on each side:** a seam's two sides each read texels whose centres lie up to one mip texel inside their face, so the non-seam reading spans the same reach. A probe at the base, an ideal bake of the chest (texel-centre tint, nearest-chart-texel padding) on a shelf-packed uv1 shifted by 0 to 0.9 px, put the worst seam at 0.55 to 0.63 of this bound; with samples half a mip texel on each side, as #1912's suite reads it, an ideal bake reached 1.09 of the bound at one shift, so that reading fails a correct bake on a chance layout. The same probe with padding 0 put a seam at 7.4 times the bound at mip 0. The probe was a scratch script and isn't kept.
- **The receipt** isn't read: the criterion doesn't compare it with these counts.
- **The plant's message** must name `base_color` and the word `edge`; `DEEP_1912_PLANT=no-padding` is set on the right tool's own entry, as #1912 shipped it.
