# Blind acceptance tests for #1989: MaterialX on convert-in

Written blind by a job that saw only issue #1989, its design sections, the owner's surface brief and the base commit (`1dd40ad06a`). The implementation was not read. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft (design: Dogfooding).

## What was read

- Issue #1989 (`gh issue view 1989`): scope, the one criterion and the Proof line ("The fixture converted with its colors checked, and each planted converter failing"). The criterion's ID is the first 8 hex characters of the SHA-256 of the checkbox's text (trimmed, whitespace collapsed, `- [ ] ` dropped): `ef22b55a`.
- `AGENTS.md`, its Proof section above all.
- The design: `node scripts/design-section.mjs --issue 1989` (Device gate, capture and export: the convert job bakes MaterialX materials onto a mesh; outside tools run only as your own installs, through private runners kept outside the public repo); `docs/canvas-primitives.md` "Asset job": the MaterialX `convert` line (`{from: mtlx, material: name, onto: asset ID, size: px = 1,024, to: glb}`, out: that mesh asset with the material on every primitive), the encode job's sentence on sRGB base color and emission and linear data maps, and the as-built notes for #1916 (`convert` is `runner: true`, takes `file` and `onto` (many), writes `mesh` and `receipt`, output check `convert.glb`) and #1984 (`side`, the outputs' licence).
- The owner's surface brief: the `deep_job` run shape, the real tool `mtlx-bake@1.39.6` on the private runner, the outputs `mesh` and `receipt` with `dropped: [{name, why}]`, the material in the .glb as glTF metallic-roughness read through `TEXCOORD_0`, a failing output check answering `failed` with its findings and keeping no mesh, a planted tool joined by a plug-in calling `deep.registerJobTool`, and what "naming the map" and "naming it" mean.
- For surfaces only: `tests/acceptance/1984-redraft-a/` (the hub world, the private runner by PID, BLOCKED when it doesn't hold the tool, the Khronos validator by sha512) and `tests/acceptance/1984/` (a planted runner tool on its own HTTP server and plug-in). Outside the repo, the private runner's `README.md`, `serve.mjs`, `plugin.mjs` and `tools.mjs` for its contract.

## Criteria and files

| AC | ID | Sentence | File | Test |
|---|---|---|---|---|
| AC1 | `#1989.ef22b55a` | "A MaterialX standard surface of base color (0.8, 0.2, 0.1), metalness 1, specular roughness 0.3 and subsurface 0.5 converts onto a UV sphere into a .glb that the Khronos validator passes with no errors, whose base color reads back as linear (0.8, 0.2, 0.1) and roughness as 0.3, each within one 8-bit step, with subsurface in `dropped`" | `ac1-bake.test.ts` | the fixture bakes on `mtlx-bake@1.39.6` onto the UV sphere: done; the validator finds no error; at every triangle's uv0 centre, on every primitive, the base color map times `baseColorFactor` reads back within one 8-bit sRGB step of linear (0.8, 0.2, 0.1) and the metallic-roughness map's G times `roughnessFactor` within one 8-bit step of 0.3; the receipt's `dropped` names `subsurface`. **BLOCKED** on a runner that doesn't hold `mtlx-bake@1.39.6`; the runner held it at the base run, where this test passed (`BASE-FAILURE.txt`) |
| AC1 | `#1989.ef22b55a` | "and a mesh without uv0 fails, naming it" | `ac1-bake.test.ts` | the same bake onto the sphere without `TEXCOORD_0`: failed, its answer naming the mesh by its sha256 or its name `bare_sphere`, and no mesh kept. Same test, so BLOCKED with it on a runner without the tool |
| AC1 | `#1989.ef22b55a` | "a planted baker that writes the linear values into the sRGB base color map reads red back as 0.604 and fails, naming the map" | `ac1-planted-baker.test.ts` | a planted tool joined to `convert` writes the sphere with a valid material whose base color PNG holds the linear values as codes (204, 51, 26); its red reads back as 0.604 within 0.0005, and the job fails, its answer naming the base color map, with no mesh kept |

| File | Holds |
|---|---|
| `helpers.ts` | the world (a real hub in a temp home, `deep mcp`, `deep install` of asset-tools and of a runner plug-in), your files seeded in the evidence store with a license, the private runner started by its PID and BLOCKED when it doesn't hold the tool, the planted tool's HTTP server and plug-in, the `deep_job` convert run, stored outputs |
| `fixtures.ts` | the MaterialX 1.39 document, the UV sphere .glb with and without `TEXCOORD_0`, and the planted baker |
| `gltf.ts` | a .glb reader and writer, a PNG decoder and encoder on `node:zlib`, the sRGB transfer functions, the maps read at triangle centres, and the Khronos glTF Validator fetched from npm on first use |

## Run them

Needs the private runner in `$DEEP_PRIVATE_RUNNER`, else `~/.deepbuild/private-runner` (outside the repo, never copied in), and:

```sh
npm ci
scripts/lease npm run build --workspaces
scripts/lease cargo build --locked -p deep-hook -p deep-evidence
NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/1989 --no-file-parallelism --testTimeout=3600000
node node_modules/typescript/bin/tsc -p tests/acceptance/1989/tsconfig.json
```

`lane.json` runs the folder alone: each file starts a real hub. Every folder is under `/tmp/dh1989-*` and removed after the file; every process it starts (the hub, `deep mcp`, the private runner, the installs) is stopped by its PID, and the planted tool's server is closed. The only call that leaves the machine is the validator's first fetch: `gltf-validator` 2.0.0-dev.3.10 from the npm registry, checked against its sha512 and kept in `~/.cache/deepbuild-acceptance/`. No model is called.

## Choices where the brief left room

1. **One 8-bit step.** Base color: a reading `L` (the map's texel decoded from sRGB, times `baseColorFactor`) passes when `|sRGB(L) × 255 − sRGB(expected) × 255| ≤ 1`, the distance in 8-bit sRGB codes; sRGB(0.8) × 255 is 231.11, so red passes for codes 231 and 232, and the plant's 204 is 27 codes off. Roughness: the map's G ÷ 255 times `roughnessFactor` passes when within 1/255 of 0.3 (codes 76 and 77).
2. **Where the maps are read.** At the uv0 centre of every triangle of every primitive, the nearest texel (u right, v down from the top row, wrapped), so a material missing from any primitive, a texture read through another set than uv0, or a map that isn't constant where the sphere samples it fails. KHR_texture_transform is not applied.
3. **The material.** `base` is set to 1 in the fixture, since standard_surface's default `base` of 0.8 would scale the base color to (0.64, 0.16, 0.08); the criterion's base color is the color the surface shows.
4. **`size`** is 256 px, not the default 1,024: the material is constant, so the map's size doesn't change what is read.
5. **"Naming the map"**: the failed answer's text matches `base color` in any case with a space, `_`, `-` or nothing between (so `baseColor`, `base_color` and `baseColorTexture` count). **"Naming it"** for the mesh without uv0: the answer holds its sha256 or its name `bare_sphere`.
6. **The plant** passes the validator and differs from a right bake only in the base color map's codes, so the job's failure can come only from reading the map's values against the MaterialX document. Its receipt lists `subsurface` in `dropped`. Its red is read the same way as the real bake's, and must be 0.604 within 0.0005 (0.6038 exactly).
7. **No metallic read-back**: the criterion reads back base color and roughness only.
8. **BLOCKED before the hub**: the private runner's `/report` is read first, and a runner that doesn't hold `mtlx-bake@1.39.6` ends the test `BLOCKED` with the tools it holds, never `PASS`.

## What wasn't used

Emission and the KHR material extensions (the fixture has none); the `mesh` output's licence and `made_by`; the private runner's other tools.
