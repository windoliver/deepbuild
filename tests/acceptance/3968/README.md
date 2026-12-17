# Acceptance tests for #3968: hash-pinned 3D LUT and color-config transforms (`color.transform@1`)

Written blind, from issue #3968 (scope, fields, "It can never" line, four acceptance criteria, proof line and its
oracle page), the design sections it links and those they lean on, and base commit `cf269a7496` ("Merge pull request
#5673 …"), by a job that never saw an implementation. The implementing agent doesn't edit these files (AGENTS.md,
Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

What was read:

- `docs/canvas-primitives.md`: Look `look@1`: tone mapping and grade ("Status colors, legends and 2D marks with roles
  draw after it and are never graded"); the status-color rule; Status binding; Status guard; Asset (the one checked
  read). `docs/technical-design.md`: Cut, or deferred ("LUT and OCIO files"); Wrong programs; Dogfooding.
- The oracle page `doneright/oracles/issues/3968.md` (branch `doneright` of `DeepBuildAI/deepbuild`): one upstream test,
  for criterion 2, switching project color configs A → B → none in one process. It is GPL, so nothing of it is ported;
  only its order shaped the switching test here.
- At the base, for call shapes only: `tests/acceptance/464/` (helpers, `grade.test.ts`), `418/` and `382/` READMEs,
  `1484/README.md`; `crates/deep-gpu-layer/src/{main,calls,tone,view3d_args,status,parity,refusal}.rs`,
  `crates/deep-scene3d-render/src/{output.wgsl,tone.rs,status.rs}`, `crates/deep-canvas-scene3d/src/look.rs`
  (`Look3::read`), `crates/deep-gpu/src/{counted,device}.rs` (the counted device, the noop backend),
  `crates/deep-canvas/src/stored.rs`.

At the base `look@1` has no `color_transform`, no `.cube` reader and no refusal codes `color.*`; `Look3::read` ignores
the unknown field, so `view3d` draws the film as if no LUT were pinned and `tone` passes the samples through untouched.
`tone` has no CPU path (on `--backend noop` it answers `unsupported_platform`), there is no `gpu_counts` call and no
planted name below. `BASE-FAILURE.txt` says how each test fails there.

## Run them

```sh
scripts/lease npm ci                         # once, if node_modules is missing
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/3968 --testTimeout=600000 --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/3968/tsconfig.json
```

Each file builds `deep-gpu` once with `cargo build --locked --bin deep-gpu` (#464's `useBins`, honoring
`CARGO_TARGET_DIR`), copies it to a temporary folder and fails each test when the build fails. Every test writes into
its own temporary folder and deletes it. The drawing runs on Metal: off macOS a test fails `INCONCLUSIVE:` (#464's
`requireGpu`); a missing call, target, frame or planted program fails `BLOCKED:`, never passing. `lane.json` runs the
folder alone (`binary`). The helpers import #464's `helpers.ts` unchanged (film, look, readers, builds).

## The surface under test

No new binary. Everything goes through #377's `deep-gpu run [--backend noop] [--planted <name>]`, one scenario
`{"out": dir, "calls": [Call]}` per stdin line, one answer line each. A refusal is a reply `{"code", "reason"}`.

| Surface | Fields this suite sends | What it reads back | Criteria |
|---|---|---|---|
| `tone` (#418, #464), adds three fields | `{"call": "tone", "tone_map": "none", "color_transform": {"kind": "cube_3d", "asset": sha256}, "assets": {sha256: path}, "on": "gpu" \| "cpu", "input": path, "size": [40, 25]}` | `output`: the f32 RGBA file, named by its hash, before any encode | AC1, AC2 |
| `view3d` (#378, #382, #418) | the look (#464's `look3d`) with `color_transform: {"kind": "cube_3d", "asset": sha256}`; `assets: {sha256: path}`; `states`; `targets: ["final"]`, `capture: [0]`, `size: [480, 360]` | `frames[0].pixel_hash`, `frames[0].final` (PNG), `status.marks[].bounds`, `status.legend[].swatch`; or the refusal `code` | AC1, AC2, AC3 |
| `gpu_counts` (new) | `{"call": "gpu_counts"}` | `{"uploaded_bytes": n, "textures": n}`: the run's GPU device's counted totals since it opened (`deep_gpu::counted`'s `uploaded` and `textures`) | AC3 |

- **`color_transform`** is the issue's field on `look@1`: `{kind: cube_3d | matrix_curve, asset: sha256, domain =
  [[0,0,0],[1,1,1]], interp: tetrahedral}`. These tests pin `cube_3d` with the defaults. `assets` resolves the hash to
  a file, read through the store's one checked read (its bytes hash to the name).
- **`tone`'s `color_transform` and `assets`**: the transform runs in the pass as the frame's output runs it, after the
  grade and before the encode; with `tone_map: "none"` and no grade the samples (all in [0, 1)) reach it unchanged.
- **`tone`'s `on`**: `"gpu"` (the default) runs the pass on this machine's GPU, as at the base; `"cpu"` runs the same
  tone map, grade and transform on the CPU renderer's side, with no GPU work, and answers the same `output`. The test
  sends `on: "cpu"` to a `deep-gpu run --backend noop` process, where no GPU can draw, so its pixels can only come from
  the CPU path.
- **Refusals**: `color.lut_invalid` for a `.cube` with a non-finite entry or a row count other than its
  `LUT_3D_SIZE`³, `color.lut_size_cap` for a grid past 65³, each the reply of the call whose look pins it, before the
  call sends anything to the GPU.

### Planted programs

| Name | Reached by | The wrong program | Fails |
|---|---|---|---|
| `transform_after_status_marks` | `deep-gpu run --planted transform_after_status_marks` | the look's transform runs over the composited frame after the status marks and legend draw, status pixels included, instead of in the output pass before them | AC1's status check, naming the status pixel hash (AC4's first test) |
| `transform_reads_ambient_ocio` | `deep-gpu run --planted transform_reads_ambient_ocio` | when the environment's `OCIO` names a config file, the look's transform reads it and applies the `.cube` its first `FileTransform` `src` names (resolved beside the config) in place of the pinned asset | AC2's ambient check, naming the pixels that change with OCIO set (AC4's second test) |

`twins.json` maps AC1 and AC2 to these names. Without one built, `deep-gpu` exits 2 on the name and the twin test reads
`BLOCKED:`.

## Fixtures (`helpers.ts`)

- **The 33³ LUT** (`LIFT`): per channel `0.012 + 0.97·x + 0.01·sin(8π·u + p)·sin(8π·v + q)`, the ripple crossing two
  channels (R with G, G with B, B with R), at grid points `i ÷ 32`, red fastest, each value written with six decimals;
  `TITLE`, `LUT_3D_SIZE 33`, `DOMAIN_MIN 0.0 0.0 0.0`, `DOMAIN_MAX 1.0 1.0 1.0`. Its values lie in [0.0028, 0.9912],
  so no clamp touches them. It is built so wrong lookups miss by more than 1e-4 (a probe at writing, over the same
  1,000 triplets): a trilinear lookup at 765 triplets (up to 1.38e-3), the LUT stored as f16 at 436 (up to 2.4e-4),
  no transform at all 1,000. It moves the film's roles a little (each stays at least 0.15 in OKLab from every status
  color, above the look's 0.10) and every status color by at least one 8-bit step (fail `#bf232b` to `#bf333a`), so a
  transform over status pixels can't hide.
- **A second LUT** (`COOL`), the same form with other gains and phases, for the switching test.
- **The conflicting config**: `<tmp>/ambient/config.ocio`, an upstream color-config library's YAML config whose one color
  space, the default role, applies `!<FileTransform> {src: invert.cube}`; `invert.cube` beside it is a 33³ LUT of
  `1 − x`. `OCIO` is set to the config's path in one process's environment and removed from the other's.
- **The malformed files**: the 33³ LUT with `NaN` at grid point (16, 16, 16); the 33³ LUT with its last row dropped
  (35,936 rows); a 128³ grid of finite values from a seeded generator (seed 128, four decimals, about 44 MB), written
  by the test. Each is pinned by its own SHA-256, so only its contents are wrong.
- **The 1,000 triplets**: #464's 32-bit LCG at seed 3968, r, g and b of each triplet in turn, uniform in [0, 1),
  stored as f32 in a 40 × 25 RGBA file (alpha 1); the reference reads them back as f32.
- **The reference** (`tetrahedral`): f64, the input clamped to the domain and scaled by 32, the cell's lower corner
  `min(floor, 31)`, then the six-tetrahedron split by the order of the fractional r, g, b, over the table parsed from
  the same text the file holds.
- **The film**: #464's `film3d` (#382's three boxes on a floor, 480 × 360) under #464's `look3d` (tone map none at
  scale 1, the clean status map), the lamp's badge bound to a verdict with state `fail` for AC1.

## Criteria to tests

| Criterion | Test (file) | What it asserts |
|---|---|---|
| AC1 `#3968.f86c9261` | `transform.test.ts`, first | `tone` with the 33³ LUT over the 1,000 triplets: every channel within 1e-4 of the f64 tetrahedral reference, on the GPU and, in a `--backend noop` process, with `on: "cpu"` |
| AC1 | `transform.test.ts`, second | the bound film with the LUT and without, one process: the frame's pixel hash differs, and the SHA-256 of the protected status pixels' RGBA bytes is the same, else the failure names the status pixel hash and the first pixel that moved |
| AC2 `#3968.f3d51778` | `ambient.test.ts`, first | one process with `OCIO` unset draws the unbound film pinning the LUT, the film with no transform, and `tone` over the triplets; one with `OCIO` set to the conflicting config draws the pinned film and `tone` again: the pinned film differs from the bare one, and with OCIO set zero pixels of the film and zero tone samples change |
| AC2 | `ambient.test.ts`, second | one process (one session), one scenario line per document: film A pinning LUT A, film B pinning LUT B, film C with no transform, film A again (one look id, each call's `assets` holding both LUTs); each frame's pixel hash equals the same call's in a process of its own, and the three documents draw three different frames |
| AC3 `#3968.03457e32` | `intake.test.ts` | one process: `gpu_counts`, then for each malformed file a `view3d` pinning it and `gpu_counts`, then the valid LUT's `view3d` and `gpu_counts`: NaN and the short file answer `color.lut_invalid`, the 128³ grid `color.lut_size_cap`, with no bytes uploaded and no texture made between the readings around each; the valid call draws and its readings grow |
| AC4 `#3968.bd8dc5d7` | `transform.test.ts`, third | AC1's status check under `transform_after_status_marks` fails, naming the status pixel hash |
| AC4 | `ambient.test.ts`, third | AC2's ambient check under `transform_reads_ambient_ocio` fails, naming the pixels that change with OCIO set |

## Readings where the issue leaves a choice

- **"On GPU and Vello CPU"**: the look's finish runs only in the 3D output pass, and Vello CPU draws 2D writer layers,
  which take no grade. So the CPU side is read as the CPU renderer's own form of the transform, the code a frame
  drawn with no GPU would use, reached by `tone`'s `on: "cpu"` in a process with no GPU (`--backend noop`).
- **Protected status-role pixels**: the pixels whose centres lie at least 1 px inside a status mark's chip (its
  `bounds` as a pill, radius half its height) or a legend `swatch` (a square), as the film without the transform
  reports them; there the status layer is opaque, the chip's glyph included. Chip edges and legend words are left
  out: they blend with the 3D frame under them, which the transform rightly changes. Byte-for-byte is the SHA-256 of
  those pixels' RGBA bytes in the two finals, row by row.
- **"Changes zero output pixels"**: the film's final and the 1,000 tone samples, compared between the two processes;
  the pinned film must also differ from the bare one, so a program that ignores the pin can't pass.
- **One session** is one `deep-gpu run` process, which keeps its device, worker and caches between lines.
  **Cross-document cache contamination** is any document whose frame-0 pixel hash in the session differs from the
  same call drawn in a process of its own. The order (A, B, none, A) follows the oracle's A → B → none and comes back
  to A after both others.
- **At intake, before GPU upload**: the refusal is the reply of the `view3d` call that pins the file, and the
  device's counted uploads and textures don't move across that call; the valid call's growth shows the counts see a
  drawn frame.
- **Which code**: a NaN entry and a short row count are `color.lut_invalid`; a 128³ grid is `color.lut_size_cap`.
- **The truncated row count** is one row short, the smallest truncation.

Not tested, because no criterion asks: `matrix_curve`, a domain other than the default, `color.ambient_config_refused`,
unpinned paths, question cards, the 65³ grid at the cap, and `asset_mismatch` for a LUT whose bytes don't hash to
its name.
