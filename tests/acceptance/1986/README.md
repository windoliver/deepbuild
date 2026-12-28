# Blind acceptance tests for #1986: WebP, AVIF, TGA and TIFF textures convert in to PNG

Written blind by a job that saw only issue #1986, its design section, the owner's surface brief and the base commit (`1dd40ad06a`). No implementation of #1986 was read. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft (design: Dogfooding).

## What was read

- Issue #1986 (`gh issue view 1986`): scope, the two criteria and the Proof line. Each ID is the first 8 hex characters of the SHA-256 of the checkbox's text (trimmed, whitespace collapsed, `- [ ] ` dropped).
- `AGENTS.md`, its Proof section above all.
- The design: `node scripts/design-section.mjs --issue 1986` (the convert job decodes WebP and AVIF textures; outside tools run only as your own installs, through private runners kept outside the public repo); `docs/canvas-primitives.md` "Asset: meshes" and "Asset job" (convert-in's `{from, to: glb}`, and the as-built notes of #1916 and #1984: `convert` is a runner job, `side` many with `params.side` naming each side file's URI in input order, `convert.glb` naming what it found, the delivered file kept in the store as it came and the working copy as the job's `mesh` output).
- The owner's surface brief: `convert` from `deepbuild/asset-tools` through the hub's `deep_job`; inputs `file` and `side`, outputs `mesh` and `receipt`; the output check `convert.glb`; the private runner's contract (`serve.mjs`, `GET /report`, `POST /<tool path>` with `{params, inputs}` in base64 answering `{outputs}`, `plugin.mjs <url> <folder>`) and its tools `gltf-decode@1.0.0`, `mesh-import@5.3.0` and `fbx-convert@2020.3.7`.
- At the base, for surfaces only: `tests/acceptance/1984-redraft-a` and `tests/acceptance/1984-redraft-b` (the world: a real hub in a temp home, `deep mcp`, `deep install`, your files seeded in the evidence store with a license; `helpers.ts` is copied from redraft A and changed), `tests/acceptance/1984` for how repeated `side` inputs are passed, and `convertHolds` in `packages/jobs/asset-tools/check/outside.mjs` to know which reason the base gives. Outside the repo, the private runner's `README.md`, `serve.mjs`, `plugin.mjs` and `tools.mjs`.

## Criteria and files

| AC | ID | File | Test | At the base |
|---|---|---|---|---|
| AC1 | `#1986.9d8f0f55` | `ac1-webp-avif.test.ts` | `crate-webp.gltf`, a textured quad whose base color texture has core `source` a 2 × 2 PNG (`albedo-fallback.png`) and `EXT_texture_webp` `source` `albedo.webp`, a lossless WebP of one 256 × 256 PNG, converts on `gltf-decode@1.0.0` with side files `crate.bin`, `albedo-fallback.png`, `albedo.webp`: done; the working copy's base color map (the texture's core `source`) is a PNG equal to the 256 × 256 PNG pixel for pixel; the store still holds `crate-webp.gltf` and `albedo.webp` byte for byte | fails: `convert.glb` finds no image holding `albedo.webp`'s bytes |
| AC1 | `#1986.9d8f0f55` | `ac1-webp-avif.test.ts` | `crate-avif.gltf`, the same quad whose texture has only `EXT_texture_avif` (required) on `albedo.avif`, a lossless AVIF of the same PNG: done; base color map equal to the PNG pixel for pixel; the store still holds `crate-avif.gltf` and `albedo.avif` byte for byte | fails: `convert.glb` finds no image holding `albedo.avif`'s bytes |
| AC1 twin | `#1986.9d8f0f55` | `ac1-planted-fallback.test.ts` | the planted `gltf-decode@1.0.0` reads the fallback: it writes the .glb with the 2 × 2 PNG as the base color map and drops the WebP image. The same convert of `crate-webp.gltf` fails, its reason naming `albedo.webp` or its sha256, with no mesh answered | passes: the base check already names `albedo.webp`, whose bytes no output image holds |
| AC2 | `#1986.67d33593` | `ac2-tga-tiff.test.ts` | `crate.obj` whose `crate.mtl` names `map_Kd albedo.tga` (64 × 48, 24-bit, uncompressed, bottom-left origin) converts on `mesh-import@5.3.0` with side files `crate.mtl`, `albedo.tga`: done; base color map a PNG equal pixel for pixel to the TGA's reference decode | fails: `convert.glb` finds no image holding the TGA's bytes |
| AC2 | `#1986.67d33593` | `ac2-tga-tiff.test.ts` | `crate.fbx`, an ASCII FBX 7.4 quad whose diffuse texture is `albedo.tif` (64 × 48 RGB, 16 bits a sample, uncompressed), converts on `fbx-convert@2020.3.7` with side file `albedo.tif`: done; base color map a 16-bit PNG equal pixel for pixel to the TIFF's reference decode | passes: the private runner's fbx-convert already writes a 16-bit PNG equal to the TIFF, and `convert.glb` checks no side image of an FBX |
| AC2 twin | `#1986.67d33593` | `ac2-planted-truncate.test.ts` | the planted `fbx-convert@2020.3.7` writes a quad whose base color map is the TIFF truncated to 8 bits (each sample's high byte). The same convert of `crate.fbx` fails, its reason naming `albedo.tif` or its sha256, with no mesh answered | fails: the base answers done, since no check compares an FBX's side image with the output |

| File | Holds |
|---|---|
| `helpers.ts` | the world (a real hub in a temp home, `deep mcp`, `deep install` of asset-tools and of a plug-in the private runner's `plugin.mjs` writes for either runner), your files seeded with a license, the runner started and stopped by its PID, `deep_job` convert runs, BLOCKED reasons, and the done, failed and map assertions |
| `fixtures.ts` | the images' pixels, the .gltf quads, the OBJ and MTL, the ASCII FBX, and each world's source files |
| `images.ts` | the test's own PNG writer and reader (all color types, 1 to 16 bits, non-interlaced), TGA and 16-bit TIFF writers, the TIFF reader the planted runner uses, and the first-difference comparison |
| `encoders.ts` | the lossless WebP (`cwebp -lossless -exact`) and the lossless AVIF (the pinned `@jsquash/avif` 2.1.1 encoder, 4:4:4, quality 100) |
| `glb.ts` | the .glb writer and reader, the textured quad, and the base color map reader |
| `planted-runner.ts` | the planted runner: same contract, same tool ids and paths, each route doing the wrong thing its criterion names |

## Choices where the brief left room

1. **One world per file.** The planted runner joins through a plug-in with the same id and tools as the private runner's, and the job cache keys by tool, params and inputs, so each twin gets its own hub, never one where the real convert already ran.
2. **BLOCKED** when the private runner is missing, when its plug-in doesn't join the tool, or when the runner's report doesn't list it; never PASS.
3. **The base color map** is the image the base color texture's core `source` names in the working copy, held in its binary chunk. A working copy that keeps only the extension's source has no map a reader without the extension draws, and fails.
4. **Pixel for pixel** compares every sample of RGBA at the reference's bit depth; an opaque PNG without alpha reads alpha as full. A map at another size or depth fails, so an 8-bit map of the 16-bit TIFF fails on "keeps 16 bits".
5. **Reference decode.** The TGA and TIFF are uncompressed files the test writes from known pixels, so their decode is those pixels. While drafting, every fixture was decoded independently and matched: the WebP by `dwebp`, the AVIF by `sips` and `ffmpeg`, the TGA and the TIFF (16-bit) by `sips`.
6. **Which source carries which format.** OBJ carries the 8-bit TGA and FBX the 16-bit TIFF, so each tool and each format is converted once.
7. **The delivered file keeps its image**: the evidence store still holds the delivered .gltf and its WebP or AVIF side file under their own sha256, byte for byte.
8. **"Naming the image"**: its URI as the source names it (`albedo.webp`, `albedo.tif`) or its sha256.
9. **The .gltf sources** keep their buffer and images as side files, so the image has a URI the reason can name.

## Run them

Needs the private runner in `$DEEP_PRIVATE_RUNNER`, else `~/.deepbuild/private-runner` (outside the repo, never copied in), `cwebp` in `/opt/homebrew/bin`, and:

```sh
npm ci
scripts/lease npm run build --workspaces
scripts/lease cargo build --locked -p deep-hook -p deep-evidence
NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/1986 --no-file-parallelism --testTimeout=3600000
node node_modules/typescript/bin/tsc -p tests/acceptance/1986/tsconfig.json
```

`lane.json` runs the folder alone: each file starts a real hub and a runner on 127.0.0.1. Every folder is under `/tmp/dh1986-*` and removed after the file; every process it starts (the hub, `deep mcp`, the runner, the installs) is stopped by its PID. The only call that leaves the machine is the first fetch of `@jsquash/avif` 2.1.1 from the npm registry, checked against `sha512-LMRxd0fMgfCLtobDh0/sFYJMMiRJTNYSEEWvRDKXlAeZ08t3gI5V+1thIT0XjXJ+SVG7Zug9B0XPyx0Ti5VRNA==` and kept in `~/.cache/deepbuild-acceptance/`. No model is called.

## What wasn't used

The scope's skinned FBX, LWO, MDD and VTK sentences (no criterion names them); the receipt's `contents`; the Khronos validator (neither criterion names it).
