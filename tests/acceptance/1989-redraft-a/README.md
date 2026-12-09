# Blind redraft A of #1989: the planted baker that writes linear values into the sRGB base color map

Written blind by a job that saw only issue #1989, its design, the owner's surface brief and the base commit (`1801b0ff3a`). The first draft, `tests/acceptance/1989/`, and `docs/evidence/1989/` were not read. The first draft's planted tool declared its params as `{type: 'object'}`, which since #1985 takes every one of convert's qualification fixtures, so a baker that only bakes MaterialX was refused at install. This redraft's planted tool takes only `from: 'mtlx'`, so it runs only convert's mtlx fixture at install. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to another blind redraft (design: Dogfooding).

This folder covers one sentence of AC1. Its other sentences (the fixture converted with its colors checked, the mesh without uv0) are not tested here.

## What was read

- Issue #1989 (`gh issue view 1989`). The ID is the first 8 hex characters of the SHA-256 of the checkbox's text (trimmed, whitespace collapsed, `- [ ] ` / `- [x] ` dropped).
- `AGENTS.md`, its Proof section above all.
- The design: `docs/canvas-primitives.md` "Asset job" (the MaterialX `convert` line: base color and emission sRGB, every other map linear, as the encode job does; subsurface to `dropped`) and the as-built notes for #1916, #1984 and #1985. `node scripts/design-section.mjs --issue 1989` printed no section: the issue is closed.
- The owner's surface brief.
- At the base, for surfaces only: `packages/extension-host/src/jobs.ts` (`qualify`) and `job-kinds.ts` (`takes`), `packages/jobs/asset-tools/index.ts` (`CONVERT`, `CONVERT_FIXTURES`), `tests/acceptance/1984/` (a planted runner tool on its own HTTP server and plug-in), `tests/acceptance/1984-redraft-a/` (the hub world, `deep install`, files seeded with a license).

## Criteria and files

| AC | ID | Sentence | File | Test |
|---|---|---|---|---|
| AC1 | `#1989.ef22b55a` | "a planted baker that writes the linear values into the sRGB base color map reads red back as 0.604 and fails, naming the map" | `ac1-planted-baker.test.ts` | the planted baker, its params `{from: {enum: ['mtlx']}}`, joins `convert` at `deep install`; a MaterialX standard surface of base color (0.8, 0.2, 0.1), metalness 1, specular roughness 0.3 and subsurface 0.5 converts onto a UV sphere on it; the plant's .glb passes the Khronos validator and its base color map's red code 204, read as sRGB, is 0.604; the convert answers `failed`, its text names the base color map, it answers no mesh, and the evidence store holds no copy of the plant's .glb |

| File | Holds |
|---|---|
| `helpers.ts` | the world (a real hub in a temp home, `deep mcp`, `deep install` of asset-tools), your files seeded in the evidence store with a license, the plant's HTTP server on 127.0.0.1, its plug-in, `deep_job` convert runs, and the Khronos glTF Validator, fetched from npm on first use |
| `glb.ts` | a .glb reader and writer, the UV sphere, a one-color PNG writer and reader, and the sRGB decode |
| `plant.ts` | the planted baker: reads the base color, metalness and roughness from the .mtlx, writes a base color PNG holding the linear values as codes (204, 51, 26) and a linear metallic-roughness PNG (roughness in G, metalness in B), puts both on every primitive of the `onto` .glb in its uv0, and lists `subsurface` in its receipt's `dropped` |
| `ac1-planted-baker.test.ts` | the test above |

## Run it

```sh
npm ci
scripts/lease npm run build --workspaces
scripts/lease cargo build --locked -p deep-hook -p deep-evidence
NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/1989-redraft-a --testTimeout=3600000
node node_modules/typescript/bin/tsc -p tests/acceptance/1989-redraft-a/tsconfig.json
```

`lane.json` runs the folder alone: its file starts a real hub. Its folders are under `/tmp/dh1989a-*` and removed after the file; every process it starts (the hub, `deep mcp`, the installs) is stopped by its PID, and the plant's server is closed. The only call that leaves the machine is the validator's first fetch: `gltf-validator` 2.0.0-dev.3.10 from the npm registry, checked against its pinned sha512 and kept in `~/.cache/deepbuild-acceptance/`. No model is called.

## Choices where the brief left room

1. **The plant's params schema** is `{type: 'object', properties: {from: {enum: ['mtlx']}}, required: ['from']}`, so convert's fixtures of other formats don't run on it, and its tool is `planted-linear-baker@1.0.0` at `run {url}` on its own server, with no `needs`.
2. **The plant reads its values from the .mtlx**, so it answers convert's mtlx qualification fixture with a valid .glb and receipt of that fixture's own material, and the job with codes (204, 51, 26).
3. **"Reads red back as 0.604"** is read from the plant's own .glb: the first pixel of the image its first primitive's `baseColorTexture` names, its red code decoded with the sRGB transfer function, within 0.0005 of 0.604. The failure's text isn't required to carry the number.
4. **"Fails"**: the job answers `failed`, by whatever check finds it; the check's name isn't fixed.
5. **"Naming the map"**: the failed answer's text holds `base color`, `base_color` or `baseColor`.
6. **"Keeps no mesh"**: no `mesh` in the answer's outputs and no copy of the plant's .glb in the evidence store.
7. **`size` is 64** pixels, so each map is small; the sphere has 24 segments and 12 rings, uv0 from (segment, ring), with no degenerate triangle at the poles.
