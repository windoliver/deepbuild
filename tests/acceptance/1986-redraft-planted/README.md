# Acceptance tests for #1986: the planted twins, redrafted

Written blind by a job that saw only issue #1986, its design and the base commit (`8be041a6ef`, main's head). This folder redrafts only the two planted twins of the first draft: since #1985, a tool joins `convert` only after passing convert's qualification on its formats' fixtures (`CONVERT_FIXTURES` in `packages/jobs/asset-tools/index.ts`), their `rows`, and a receipt whose `contents` hold. A planted runner that doesn't qualify is refused at `deep install`, so its twin never reaches the convert it tests. Here the planted runner is a correct convert in every other way: it qualifies, and its one wrong reading is the one the criterion names. At the base the planted runner installs and joins `convert` in both files; AC2's twin fails there as expected (the convert is `done`), while AC1's twin passes there, its reason at the base not yet read (BASE-FAILURE.txt). The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft (design: Dogfooding).

## What was read

- Issue #1986 (`gh issue view 1986`): scope, the two criteria and the Proof line. Each ID is the first 8 hex characters of the SHA-256 of the checkbox's text (trimmed, whitespace collapsed, the checkbox dropped).
- `AGENTS.md`, its Proof section above all. `node scripts/design-section.mjs --issue 1986` prints no section at the base (the issue is closed, so it is not among the open issues the script reads); the issue's design link is the section "Device gate, capture and export". `docs/canvas-primitives.md`, "Asset: meshes" and "Asset job", with the as-built notes of #1916, #1984 and #1985 (`convert.side`, `convert.glb` reading the receipt's `contents`, the fixtures' `rows`).
- For surfaces only: `tests/acceptance/1984-redraft-a`, `tests/acceptance/1984-redraft-b` and `tests/acceptance/1985` (the world, `deep_job`, the private runner behind a server of the test process, the BLOCKED reasons); `packages/jobs/asset-tools/index.ts` (`CONVERT_FIXTURES`) and its `fixtures/convert/` (`plate.gltf`, `crate.fbx`). Outside the repo, the private runner's `README.md`, `serve.mjs`, `plugin.mjs` and `tools.mjs` for its contract, and `contents.mjs` for how its receipt rows are matched.
- Not read: the first draft's folder `tests/acceptance/1986/`, other branches or worktrees, any implementation of #1986, the private runner's `decode.mjs`.

## Criteria and files

| AC | ID | File | Test |
|---|---|---|---|
| AC1 | `#1986.9d8f0f55` | `ac1-planted-fallback.test.ts` | a planted `gltf-decode@1.0.0` qualifies at `deep install` and joins `convert`; for `panel.gltf`, whose base color texture has a 2 × 2 PNG core `source` (`textures/panel-2x2.png`) and an `EXT_texture_webp` source (`textures/panel.webp`, a lossless encoding of one 256 × 256 PNG), it writes a 2 × 2 base color map, its receipt lists one row per source entry, each kept image in its .glb; the convert fails, its reason naming `textures/panel.webp` or the WebP's sha256, with no mesh answered |
| AC2 | `#1986.67d33593` | `ac2-planted-8-bit.test.ts` | a planted `fbx-convert@2020.3.7` qualifies and joins `convert`; for `panel.fbx`, whose diffuse texture is the side file `grade.tif` (4 × 4 RGB, 16 bits a sample, written by hand), it writes the map as a 4 × 4 8-bit PNG (each sample shifted right 8 bits), its receipt rows as above; the convert fails, its reason naming `grade.tif` or the TIFF's sha256, with no mesh answered |

| File | Holds |
|---|---|
| `helpers.ts` | the world (a real hub in a temp home, `deep mcp`, `deep install` of asset-tools and of the planted runner's plug-in), your files seeded in the evidence store with a license, the private runner started and stopped by its PID, the planted runner on 127.0.0.1 in the test process, `deep_job` convert runs, the lossless WebP encoding and the BLOCKED reasons |
| `planted.ts` | the planted converts: `readsTheFallback` on `/gltf-decode` and `truncatesTo8Bits` on `/fbx-convert` |
| `fixtures.ts` | the .gltf, PNG, 16-bit TIFF and ASCII FBX writers, a TIFF reader for the planted convert, and a .glb reader and writer |

## The planted runner

A server of the test process on 127.0.0.1 that answers the private runner's contract: `GET /report` is the private runner's own (same tool ids), and `POST /<tool path>` on the same paths. Each call goes to the private runner; the planted convert then rewrites the answer's .glb on its two paths only:

- `/gltf-decode`, `readsTheFallback`: for each texture of the source .gltf with an `EXT_texture_webp` or `EXT_texture_avif` source and a core `source`, the image the answer's texture points at gets the fallback's bytes (a new buffer view; the image keeps its name). The receipt stays the private runner's.
- `/fbx-convert`, `truncatesTo8Bits`: for each side file that is an uncompressed 16-bit RGB TIFF, the answer's image named by its uri gets an 8-bit PNG of its samples shifted right 8 bits. The receipt stays the private runner's.

On every other source both pass the private runner's answer through byte for byte: no qualification fixture at the base has a texture extension or a 16-bit TIFF (checked against `plate.gltf` and `crate.fbx`: same .glb and receipt as the private runner's). So `node plugin.mjs <planted url> <folder>` writes a plug-in that `deep install` qualifies, and each test asserts its tool joined `convert`.

## Choices where the brief left room

1. **"Naming the image"** is read as the image the map should have come from: the WebP (AC1) or the 16-bit TIFF (AC2), by its uri as the source names it or by its sha256, found anywhere in the answer's `reason` (as JSON text, so a list of check reasons counts).
2. **"Fails"** is `status` `failed` or `refused`; **"no mesh answered"** is no `outputs.mesh.sha256` in the answer.
3. **That the failure comes from the map**, not a contents row: each test reads the planted runner's own answer for the test's source and asserts its base color map is the wrong one the criterion names (2 × 2; 4 × 4 at 8 bits) and that its receipt has one row per source entry with each kept image held in the .glb by name, the rows `convert.glb` reads.
4. **The images are side files**, not `data:` URIs, so the reason can name a uri. The fallback is `textures/panel-2x2.png`, the WebP `textures/panel.webp`; the 256 × 256 PNG is encoded by `cwebp -lossless -exact` (Homebrew, `/opt/homebrew/bin/cwebp`) at test time; without it the test throws BLOCKED.
5. **The TIFF** is 4 × 4, RGB, 16 bits a sample, little-endian, uncompressed, one strip; none of its 48 samples has a zero low byte, so truncation changes every one. The FBX is an ASCII 7.4 file like the qualification fixture `crate.fbx`: one quad `Panel` with UVs, material `Painted`, its `DiffuseColor` texture `grade.tif`.
6. **The planted converts rewrite the answer** rather than the request, so the private runner reads the same source and side files and writes the same receipt; only the map differs.

## Run them

Needs the private runner in `$DEEP_PRIVATE_RUNNER`, else `~/.deepbuild/private-runner` (outside the repo, never copied in), holding `gltf-decode@1.0.0` and `fbx-convert@2020.3.7`, and `cwebp`:

```sh
npm ci
scripts/lease npm run build --workspaces
scripts/lease cargo build --locked -p deep-hook -p deep-evidence
NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/1986-redraft-planted --no-file-parallelism --testTimeout=3600000
node node_modules/typescript/bin/tsc -p tests/acceptance/1986-redraft-planted/tsconfig.json
```

`lane.json` runs the folder alone: each file starts a real hub, installs asset-tools and the planted runner's plug-in, and starts the private runner. Every folder is under `/tmp/dh1986p-*` and removed after the file; every process it starts is stopped by its PID; the planted runner is a server of the test process on 127.0.0.1. Nothing leaves the machine and no model is called.
