# Oracle-lane acceptance tests for #178, criteria 8 and 9: blind redraft b

A blind redraft of the Oracle-lane job for issue #178, written from the issue, the design sections it links (`node
scripts/design-section.mjs --issue 178`), its oracle page (`doneright/oracles/issues/178.md` on branch `doneright` of
DeepBuildAI/deepbuild), the upstream files that page links, the private scene-read runner and the base commit
`5d95d0cd90` (origin/main `a98f272d5d` plus the main suite `tests/acceptance/178/`). No other branch, commit or worktree
was read. The implementer never edits these files (AGENTS.md, Proof).

## Criteria

| AC | ID | Criterion |
| --- | --- | --- |
| 8 | `#178.1d1a2450` | white metal spheres at roughness 0, 0.5 and 1 in a white furnace of radiance 1 render every pixel at 1 within 1% at 1,024 samples; a final without the specular lobe's multiple-scattering compensation renders the roughness 1 sphere's centre at 1 − ln 2 ≈ 0.31 and fails, naming the material |
| 9 | `#178.4bb2de0c` | in that furnace, clear glass of ior 1.5, glass with dispersion 1 and glass with iridescence weight 1 render every pixel at 1 within 1% at 1,024 samples; a final that adds the thin film's reflection without taking it from the refracted path renders the iridescent sphere above 1 and fails |

## The upstream cases taken, and why

The oracle page links three furnace scenes of the upstream renderer's BSDF render tests, its stored references and its
test script, for criteria 1, 8 and 9. Each scene is a 3 × 3 grid of spheres in a uniform grey world; the upstream test
renders it and compares it with a stored reference that is the world's grey everywhere (the references read 188 or 189
of 255 on nearly every pixel). That is the white furnace these criteria run.

- **Criterion 8 takes `metallic_furnace.blend`:** nine conductor spheres of base colour 1 and edge tint 1 (so white
  metal, F = 1 at every angle), the multiple-scattering microfacet distribution, at roughness 0, 0.1, 0.125, 0.25, 0.3,
  0.4, 0.5, 0.75 and 0.95. It holds the criterion's roughnesses 0 and 0.5 as they are. `glossy_furnace.blend` is the
  same grid with a glossy shader of colour 1, which in our material model is the same white metal: it becomes the same
  document, so it is not run a second time.
- **Criterion 9 takes `glass_furnace.blend`:** nine clear glass spheres of colour 1, the multiple-scattering microfacet
  distribution, at ior 1.1, 1.5 and 2.5 (one per row) and roughness 0.1, 0.25 and 0.75 (one per column), with no thin
  film (thickness 0, film ior 1.33). Its middle row is the criterion's ior 1.5 glass; the furnace answers 1 at any ior,
  so the whole grid is held to it, as upstream.
- The stored references and the test script's thresholds (0.016 on 1% of pixels, its default for this folder) are not
  used: they are images of the upstream renderer's own output, and the criteria's band, every pixel within 1% of 1, is
  stricter. The page's other upstream test, of analytic spheres, belongs to criterion 1 only.

## How each becomes ours

`upstream.ts` reads each pinned scene through the private runner and writes our scene document from what it reads:

- **Frame:** the render resolution times its percentage (128 × 128). The perspective camera's world matrix gives its
  position and its view (−Z) and up (+Y) axes; the upstream is Z-up, so (x, y, z) becomes our (x, z, −y). Its field of
  view on the wider side is 2 atan(sensor width ÷ (2 × lens)), as the sensor fit AUTO lays it.
- **World:** the world's output is one background node with nothing linked, a uniform environment. The criteria fix its
  radiance at 1, so it becomes the main suite's uniform environment of radiance 1 (the upstream's grey 0.8 scaled to 1:
  a furnace's answer scales with the world), and every pixel's expected value is 1.
- **Spheres:** each mesh (dimensions 2 × 2 × 2) becomes a `ball@1` of radius 1 at its matrix's translation, 256 segments.
- **Metal:** base colour as read, `metallic: 1`, roughness as read, except that the grid's roughest sphere, 0.95, takes
  the criterion's roughness 1, so the criterion's three roughnesses are all in the grid. Material IDs are
  `metal_r<roughness × 1000>`; the criterion's roughness 1 sphere is `metal_r1000`.
- **Glass:** base colour as read, `metallic: 0`, `transmission: 1`, ior and roughness as read: `clear_ior<ior × 100>_r<roughness × 1000>`.
  The criterion's variants are the same grid twice more: `dispersion: 1` (`dispersion_…`), and `iridescence: {weight:
  1, ior: 1.33 (the film ior as read), thickness: 400 nm}` (`film_…`); the scene's film is off (thickness 0), so the
  thickness is the glTF iridescence extension's default maximum, 400 nm, which our import reads.
- **Path:** 1,024 samples. The glass finals set `bounces: 255`, the field's ceiling, with roulette after 3 as the
  default: a furnace answers 1 only for paths that end by escaping, and the upstream's rough ior 2.5 spheres hold light
  by total internal reflection for far more than the default 8 bounces. The metal finals keep the default.

## Tests and planted twins

| File | Test | Planted twin (`../178/twins.json`) |
| --- | --- | --- |
| `ac8-metal-furnace.test.ts` | the upstream metal grid as our final: every pixel of every channel within 1% of 1 | `specular_without_ms_compensation`: the `metal_r1000` sphere's centre, a 3 × 3 window at its projected centre, within 0.02 of 1 − ln 2, and a furnace failure naming `metal_r1000` |
| `ac9-glass-furnace.test.ts` | the upstream glass grid as clear, dispersive and iridescent glass, three finals: every pixel within 1% of 1 | `thin_film_outside_refraction`: the iridescent ior 1.5 spheres' mean, over pixels 3 px inside their silhouettes, above 1, and a furnace failure naming one of them |

A furnace failure names the item and material the object-ID pass shows at the pixel (the main suite's
`furnaceFailures`).

## Surfaces

The main suite's surfaces (`../178/README.md`, "Assumed surfaces"), through its helpers: a final is a `deep-gpu run`
`view3d` call with `class: "export"` and `export: {frames: "path_traced", path: {samples, bounces?}}`, run with
`--ray-verdicts` planting `{"hardware": "yes", "emulated": "no"}`; `store` is the final's own empty store; the frame's
`linear` target (f32 RGBA, the traced light before anything drawn after lighting) and `ids` (the object-ID pass and its
`picks`); a planted program through `--planted <name>`; the look with no tone map and exposure scale 1. No upstream
engine renders anything: every case is a final of our own `deep-gpu`.

## Nothing missing or unrun passes

Off macOS, `deep-gpu` reads `BLOCKED:`; a build with no grant reads `INCONCLUSIVE:`; an adapter without ray queries
reads `BLOCKED:`. Without an executable `scene-read/run` under `$DEEP_PRIVATE_RUNNER`, else
`~/.deepbuild/private-runner`, or when it fails, a test reads `BLOCKED:` naming it with one unblock ask. An upstream
scene missing from `~/.deepbuild/fetched/oracle-178-redraft-b/` is fetched with `gh` by its blob and must match its
pinned SHA-256; otherwise `BLOCKED:`.

## Run them

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/178-oracle-redraft-b \
  --testTimeout=600000 --hookTimeout=7200000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/178-oracle-redraft-b/tsconfig.json
```

`lane.json` runs the folder alone: it shares the GPU. `BASE-FAILURE.txt` holds the run at the base.

## Provenance and licenses

From the oracle page's vendor copies on branch `doneright` of DeepBuildAI/deepbuild, the upstream renderer's
repository at commit `0a185570987c77ae54d4f77fa7888f08609e2b96`:

| File | Blob | SHA-256 | Used |
| --- | --- | --- | --- |
| `tests/files/render/bsdf/metallic_furnace.blend` | `f6060d43e8` | `7aaeb0eb6821a172…` | AC8, read by the runner |
| `tests/files/render/bsdf/glass_furnace.blend` | `86dca889ea` | `d002e58cd38824b8…` | AC9, read by the runner |
| `tests/files/render/bsdf/glossy_furnace.blend` | `133eff8b93` | `8e90e758b111456d…` | read once; the same document as the metal grid |
| the three stored references (`…/metallic_furnace.png`, `glossy_furnace.png`, `glass_furnace.png`) | `ee4b6fb4cc`, `d54af948cb`, `ae47a6b878` | | read once; uniform grey |
| the test script `tests/python/…_render_tests.py` | `8820241b98` | | read once; the folder's thresholds |

The upstream repository is GPL-2.0-or-later, its test data included. Nothing of it is committed here: the two scenes
the tests use are fetched at test time into `~/.deepbuild/fetched/oracle-178-redraft-b/` and pinned by SHA-256 in
`upstream.ts`, and only what the runner reads from them (numbers: a camera, nine positions, shader inputs) enters our
documents.
