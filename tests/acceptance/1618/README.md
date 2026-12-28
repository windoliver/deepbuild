# Acceptance tests for #1618: material.plausible

Written blind at base `cf269a7496`, from issue #1618 (Scope, Fields, six acceptance criteria, Proof), the design
sections it names (`node scripts/design-section.mjs --issue 1618`: Material, Material: texture maps, Pack: studio@1
quality defaults, Asset job, Look look@1), AGENTS.md (Proof), GLOSSARY.md and the Dogfooding rules. I read the base code
only to find surfaces: `packages/jobs/asset-tools/index.ts` (how it registers check kinds through
`deep.registerCheck` and the verdict a check returns), `packages/hub/src/kinds.ts` (plug-in kinds),
`packages/hub/src/packs.ts` and `canvas.ts` (`readPack`, `Packs.stage`, `checkPacks`, `Canvas`),
`crates/deep-show/src/verdict.rs` (a requirement row's `result` and `asks`), `packs/studio-1.0.0/` (it holds only
looks: no `pack.json` and no material presets yet, which #134 adds), and suites 195/sprites, 1916 and 4478 for
conventions. Every expected value comes from the issue.

## The surface these tests define

The issue and design name the check kind but not its input. The tests use the smallest shape that the issue's words
need. `material.plausible` is registered by the asset-tools plug-in and called in-process, the same way
`tests/acceptance/195` calls `pixel.grid`, with a spec of:

- `mesh`: a binary glTF in base64. Its materials hold `baseColorFactor`, `metallicFactor`, the base colour map
  (sRGB) and the metallic-roughness map (metallic in B, linear), plus `KHR_materials_ior`. Its uv0 charts cover the
  map: one quad over [0, 1]², with every map 64 × 64, so the 64 × 64 mip is the map as written.
- `materials`: `{name → material@1}` values (`base_color`, `metallic`, `ior`, …), as studio@1's presets are.
- `look`: `{pbr: stylized | physical}`.

A result is the plug-in's verdict (`outcome`, `failures[].message`, `readings`). A failure must name the share
(`dark_share`, `bright_share`, `metal_dark_share`, `metal_mid_share`, or `ior`/`ior_out`) and the material. Where a map
is involved, it must also name the map, by its role (`base_color`, `metallic_roughness`) or its image name. `readings`
may be a record or a list, and each entry has to name its share and its material.

The two binary tests in `canvas.test.ts` use existing surfaces. The pack check is `readPack` → `Packs.stage` →
`checkPacks` on the canvas core. The requirement is a `deep-show run` scenario whose claim's `verdict` call carries a
requirement `{kind: material.plausible, items: [piece]}` on a `mesh.asset@1` piece. Its document names a look asset,
studio's `physical_neutral` with `pbr` set.

## Criteria and tests

| Criterion | Tests |
| --- | --- |
| `#1618.8b027b58` non-metal dark/bright | `maps.test.ts`: 0.005 fails `dark_share` naming material and map, 0.04 passes; 0.95 fails `bright_share`; 128/4,096 dark texels fail, 20/4,096 pass |
| `#1618.1ae668ab` metal-dark | `maps.test.ts`: metal at 0.1 fails `metal_dark_share`, polished steel at 0.56 passes; 0.1 on a non-metal passes |
| `#1618.3ffaf7ac` metallic mid | `maps.test.ts`: uniform 0.5 (byte 128) fails `metal_mid_share` naming the metallic map; 0/1 map with a 4-texel ramp at the crossing (6.25% of texels, all within 2 texels) passes; a 0.75 band with no crossing fails |
| `#1618.b14f856c` IOR | `maps.test.ts`: material@1 `ior` 3.5 and 0.8 fail naming `ior`, 1.0, 1.5 and 3.0 pass; glTF `KHR_materials_ior` 3.5 fails, 1.5 passes |
| `#1618.cdb56d52` studio@1 presets | `studio.test.ts`: each preset passes alone and all together; a planted copy of a non-metal opaque preset at base colour 0.98 fails `bright_share` naming it. `canvas.test.ts`: the shipped folder is installed by the pack check; a copy with the planted preset is refused, an issue naming `bright_share` and the preset |
| `#1618.c3913912` stylized look | `studio.test.ts`: charcoal fails under `pbr: physical`; under `stylized` nothing fails and the readings list `dark_share` for charcoal, and `bright_share` and `ior_out` for a 0.98 / ior 3.5 material. `canvas.test.ts`: the requirement on the piece is INCONCLUSIVE with exactly one ask under `stylized`, and neither INCONCLUSIVE nor PASS under `physical` |

The planted materials in the criteria are fixtures built in `helpers.ts`. There are no twins.

## Run

```sh
npm ci
node node_modules/vitest/vitest.mjs run --root tests/acceptance/1618 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/1618/tsconfig.json
```

`canvas.test.ts` builds `cargo build --locked --bin deep-show` into the checkout's `target/` (with `CARGO_TARGET_DIR`
dropped), so `lane.json` keeps the folder alone. It writes temp folders under `$TMPDIR/dh1618-*` and removes them.

## What was run here, and what wasn't

On the base, `maps.test.ts` and `studio.test.ts` ran, and all 13 tests failed at their assertions
(`BASE-FAILURE.txt`). Both studio preset tests failed because `packs/studio-1.0.0/pack.json` is missing. The other 11
failed because the asset-tools plug-in registers no `material.plausible`. tsc, the comment and wait ratchets, and
alone-lint pass. `canvas.test.ts` was not run on this Mac, because it needs cargo. It goes to another machine.

## Limits

- The spec shape above is this job's choice, since nothing upstream defines one. If the implementation needs another
  shape, that is a dispute for a blind redraft, not an edit.
- The studio@1 presets don't exist at the base. Their criterion can pass only once #134 ships `materials` in
  `packs/studio-1.0.0/pack.json`. A preset given as a file name is read from the pack folder.
- "One ask" is read from the requirement row's `asks`, and the verdict's own `asks` may hold at most one entry for that
  requirement. That the ask is never asked twice across verdicts is not tested.
- No test reads a rendered picture, and none passes a threshold to the check.
