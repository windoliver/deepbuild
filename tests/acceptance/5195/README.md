# Acceptance tests for #5195: compress keeps the mesh's vertex attributes

Written first and blind, at base commit `e612e94c46` (main), from issue #5195, the design's Asset job section and its as-built notes (as `node scripts/design-section.mjs --issue 1914` would print them; at this base the script answers BLOCKED for a closed issue, so the section was read in `docs/canvas-primitives.md`, `#### Asset job` and `##### Asset job as built`) and the owner's surface brief, before any implementation. The implementing agent does not edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- Issue #5195: its problem (gltfpack runs with `-kn -km -ke` and without `-kv`, so a mesh with no material loses every attribute) and its two criteria.
- The Asset job section: `compress {mesh: none | meshopt | draco, quantize: bool}` and #1914's as-built note (`compress` on `gltfpack@1.3.0`, `EXT_meshopt_compression`, `quantize` adding `KHR_mesh_quantization`, `compress.mesh` in `engine/check`).
- For surfaces only: `docs/evidence/437/record.test.ts` (the chest's chain on a real hub), `tests/acceptance/1916/helpers.ts` (the world, `runJob`, `stored`, `writeInput`, `registeredTools`, `writePlugin`, `install`, `toolsOf`), `tests/acceptance/1914/fixtures.ts` (`chestGlb`), `tests/acceptance/1914/helpers.ts` and `plant/` (a planted tool as its own plug-in behind a wrapper entry; a failed check read as `{status: failed, check, reason}`), and `packages/jobs/engine` (`index.ts`, `gltfpack/run.mjs`, `check/mesh.mjs`).

## Criteria and tests

| AC | ID | File | Tests |
|---|---|---|---|
| AC1 | `#5195.256fc70d` | `ac1-attributes.test.ts` | `AC1 #5195.256fc70d compress with quantize false keeps NORMAL, TANGENT, TEXCOORD_0 and TEXCOORD_1 bit for bit on every output vertex`; `AC1 #5195.256fc70d compress with quantize true keeps NORMAL, TANGENT, TEXCOORD_0 and TEXCOORD_1 within the quantization step on every output vertex`; twin: `AC1 #5195.256fc70d planted twin: a compressed chest one ulp off in one uv1 value keeps every attribute and the bit-for-bit measure names TEXCOORD_1 alone` |
| AC2 | `#5195.aafe6f16` | `ac2-planted-drop.test.ts` | `AC2 #5195.aafe6f16 compress.mesh fails the planted drops-uv1 compress tool on the chest's tangents mesh, naming TEXCOORD_1`; twin: `AC2 #5195.aafe6f16 planted twin: the same wrapper dropping nothing passes compress.mesh and stores a mesh whose every primitive holds TEXCOORD_1` |

IDs are the first 8 hex characters of the SHA-256 of each checkbox's text, trimmed, whitespace collapsed, `- [ ] ` dropped.

- **The chest's tangents mesh** (both files): `chestGlb()` unwrapped by `unwrap` on `xatlas@1.0.0` with `{uv: uv1, texel_density: 256, resolution: 1024, padding: 32}`, then `tangents` on `mikktspace@1.0.0` with `{uv: uv1}`, by hash from the store, in a hub with the unwrap and engine plug-ins (1916's `worldWith`). AC1 holds its attributes to exactly `NORMAL, TANGENT, TEXCOORD_0, TEXCOORD_1` first, so a mesh missing one can't pass by having less to keep.
- **compress** runs on `gltfpack@1.3.0` with `{quantize: false}` and `{quantize: true}`, `mesh` left to its default (`meshopt`), the input by hash; the job must be `done` and its stored `mesh` is read.
- **Bit for bit** (`meshes.ts`, `bitForBit`): every output primitive carries each of `NORMAL`, `TANGENT` and `TEXCOORD_n` the input has; for each attribute, every output vertex's value, as 32-bit floats, is bit for bit some input vertex's; every output vertex's four values together are some input vertex's; and every input vertex's four values together are on some output vertex. Vertices are matched by value, never by order, since gltfpack reorders and merges them.
- **Within the quantization step** (`withinStep`): the same three readings, each component within its own step of the input's value: a normalized integer's one code (1/127, 1/255, 1/32767, 1/65535), an `EXPONENTIAL`-filtered float's 2^e from its own exponent byte, and 0 for any other float.
- **AC1's twin** is a wrong program's output made with the real tool: the chest's tangents mesh with its first `TEXCOORD_1` value one ulp up, given by path, compressed with `{quantize: false}`; against the unchanged mesh, the output must carry every attribute and the measure must name `TEXCOORD_1` and no other attribute.
- **AC2's plant** is `drops-uv1@1.0.0`, the suite's own compress tool: a copy of gltfpack's tool folder behind the entry `deep-5195-plant.mjs` (`plant/wrap.mjs.fixture`), which runs gltfpack's own entry and deletes `TEXCOORD_1` from every primitive of the .glb it wrote, installed as the plug-in `test/drops-uv1` through 1916's `writePlugin` and `install`. The run must be `failed` with `check` `compress.mesh` and a `reason` containing `TEXCOORD_1`. Its twin `keeps-all@1.0.0` is the same wrapper deleting nothing: `done`, and every primitive of its stored mesh holds `TEXCOORD_1`.

## Run them

```sh
npm ci --offline --ignore-scripts --no-audit --no-fund
scripts/lease npm run build --workspaces
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo build --locked -q -p deep-hook -p deep-evidence
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/5195 --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/5195/tsconfig.json
```

- **Lane** (`lane.json`): alone, both files slow, nothing timed.
- **Safety:** each file's hub lives under `/tmp/dh1916-*` with its own `HOME`, without the caller's `DEEP_*`, `GIT_*` or `XDG_*`, and is removed after the file; every process is stopped by its PID; nothing leaves 127.0.0.1 and nothing is fetched.

## Surfaces invented beyond the brief (mine)

- **The meshopt reader** (`meshes.ts`): the `EXT_meshopt_compression` vertex codec (version 0, `ATTRIBUTES` mode) and its `OCTAHEDRAL` and `EXPONENTIAL` filters, written from the extension's specification rather than fetched, so the suite downloads nothing. It throws on any other mode, filter or codec version, so an output it can't read fails rather than passes. At the base it was checked against a scratch copy of gltfpack's tool with `-kv` added (never in the tree): all four attributes of the meshopt-compressed chest decode bit for bit under `{quantize: false}`, and within their steps under `{quantize: true}` with `-vtf`, with and without `-cc` (`OCTAHEDRAL` and `EXPONENTIAL` filters) (BASE-FAILURE.txt).
- **Integers that aren't normalized** under `quantize: true`: a `NORMAL`, `TANGENT` or `TEXCOORD_n` stored as non-normalized integers is reported as such, never measured. On a mesh with no material no texture transform dequantizes it, so it reads as whole numbers, and a step of 1 would pass a uv1 set to 0 everywhere.
- **The step of a plain float** under `quantize: true` is 0: a float written without the `EXPONENTIAL` filter carries no step, so it must equal the input's value.
- **The plant's names and files:** `drops-uv1@1.0.0` and `keeps-all@1.0.0`, the plug-ins `test/drops-uv1` and `test/keeps-all`, the entry `deep-5195-plant.mjs` and its plan `deep-5195-plan.json` (`{entry, plant}`) inside the copied tool folder.
- **AC1's twin** nudges the input rather than the plant's output, so it reads the real tool's stored mesh whether or not `compress.mesh` compares values.
