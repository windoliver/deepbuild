# Blind acceptance tests for #436, part "print-redraft": the `print` profile's 3MF and STL (AC17)

Written blind by a job that saw only issue #436, the design sections it links and the base commit `874ba19346` (main
`688ae8c4f2` with #141's import lane merged in). No implementation of #436 and no other part of this suite was read.
The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job
(design: Dogfooding). Other parts of #436's suite sit beside this folder; this one covers AC17 only.

## What was read

- Issue #436 (`gh issue view 436`): scope (the `print` profile line, and the amended line on each output's receipt
  stating its up axis and unit), fields and criteria.
- `node scripts/design-section.mjs --issue 436`: Device gate, capture and export; Decided; Engine export profile; Engine
  export profile: OMI physics. In `docs/canvas-primitives.md` also "Export: glTF" (`outputs: {name → {profile, file,
  format, textures, compress}}`, the receipt) and "Check input: asset kinds".
- `AGENTS.md`, its Proof section above all.
- For surfaces only: `tests/acceptance/434/export/` (the export scenario and its receipt), `tests/acceptance/1938/helpers.ts`
  (the `deep-show` build and `run`), `tests/acceptance/435/import/fixtures.ts` (`GlbWriter`), `tests/acceptance/1988/README.md`
  and `tests/acceptance/1990/helpers.ts` (BLOCKED without the private runner), `crates/deep-show/src/export/gltf.rs` (the
  base's `gltf` fields, `outputs` and `PLANTS`), `crates/deep-show/src/export/run.rs` (an export's `refused` and `failed`
  replies), `packages/jobs/asset-tools/check/formats.mjs`, and the private runner's `README.md` and `boolean/requirements.txt`.

## Criterion and tests

The ID is the first 8 hex characters of the SHA-256 of the checkbox's text (trimmed, white space collapsed), as
`scripts/proof-change.mjs` computes it.

| AC | ID | File | Tests (twin marked) |
|---|---|---|---|
| AC17 | `#436.3453caac` | `ac17-print.test.ts` | **1.** A 20 mm calibration cube (`mark.box@1`, size 0.02 m a side) exports with outputs `print_3mf` and `print_stl` of profile `print`: `cube.3mf` read by the pinned 3MF reader (below) gives 0 errors, unit `millimeter`, and its build's triangles span 20.000 mm within 0.001 mm on x, y and z with a volume of 8,000 mm³ within 1e-6 relative; `cube.stl` is a binary STL whose triangles read back the same, and `receipt.outputs.print_stl` names its SHA-256 and states its unit as `mm`. **2.** A 20 mm tray (a mesh asset: the cube with its top face left out, 8 shared corners, 10 triangles, 4 open edges) exported once with only the 3MF output and once with only the STL output: each reply is `refused`, names `open_edges: 4`, and leaves no file. **Twin `print_in_metres`:** the cube exported once with each output, the print writer writing metres where it should write millimetres: each reply is `failed`, names its file (`cube.3mf`, `cube.stl`), and the file isn't delivered |

`twins.json` lists the twin.

## The pinned 3MF reader

The base holds no 3MF validator of its own: the private runner's `3mf-convert@1.0.0` is our own converter to .glb, not a
validator, and `formats.mjs` reads bounds only. This suite pins **lib3mf 2.4.1**, the 3MF Consortium's reference
reader (BSD-2-Clause), as the private runner already holds it:

- The library is `lib3mf.2.4.1.0.dylib` under `$DEEP_PRIVATE_RUNNER/boolean/venv/lib/*/site-packages/pymeshlab/Frameworks/`
  (else `~/.deepbuild/private-runner/...`), shipped inside the pymeshlab 2025.7.post1 wheel that the runner's
  `boolean/requirements.txt` pins by its SHA-256. The test pins the library itself by its own SHA-256,
  `c9bf84d02635f6e3e13786bf83da6785a2ec0b0f1b812d37b0cb89cdf69719c5`.
- `read_3mf.py` loads it with Python's `ctypes` under the venv's own Python (`python -I`) and calls its C ABI: a reader
  for `3mf` with strict mode on, `readfrombuffer`, then every reader warning; the model's unit; and each build item's
  object, components followed, placed by its build and component transforms. A read that fails counts as one error and
  each warning as one more, so "0 errors" is a strict read that succeeds with no warnings.
- With no private runner, no venv Python, no library or a library of another hash, test 1 ends with an error starting
  `BLOCKED:` naming what is missing and how to install it; never PASS. Tests 2 and the twin need no runner.
- The same library's WebAssembly build is on npm as `@3mfconsortium/lib3mf@2.4.1` (integrity
  `sha512-FyKS4+nd9Odqw9tBkfXnXGA3qQNorwAeJaoPa4kHkVNO4rsVpRna7rUbG7CSVDbyCuIjW1ZocL6zdhTQIXaO5Q==`); fetched by hash as
  #434's suite fetches the glTF validator, it would decide AC17 without the private runner. This job couldn't run a newly
  fetched package, so it pins the installed copy instead.

## Surfaces invented here

1. **The print outputs.** The glTF export call (`video: {codec: gltf}`, `range: {still: {t: 0}}`) keeps its `.glb` at
   `out` and takes `gltf: {outputs: {print_3mf: {profile: print, file, format: 3mf}, print_stl: {profile: print, file,
   format: stl}}}`, the design's `outputs: {name → {profile, file, format}}` with `3mf` and `stl` as formats.
2. **The STL's unit in its receipt.** `receipt.outputs.print_stl.unit` holds `mm`: as itself, or as a value inside it,
   such as the profile's assumed unit beside "not stated" (the amended scope line). Its `file` is the STL's SHA-256, as
   the base's `outputs` rows name theirs.
3. **The refusal.** An open part's export answers `outcome: refused` with its count under a key `open_edges`, anywhere
   in the reply, and writes nothing at the output's `file`.
4. **The twin.** `print_in_metres` is the scenario's `planted`, as #434's export twins are selected: the print writer
   writes the part's coordinates in metres unconverted (a 3MF still saying `millimeter`). The export's own check reads
   the file back and fails: `outcome: failed`, a string in the reply holding the file's name, and no file delivered.
5. **The fixtures.** The cube is a `mark.box@1`, 0.02 m a side, standing on the ground; the tray is a hand-written
   .glb in the evidence store placed by `mesh.asset@1` with a CC0 `assets` row, as #434's lid is.

## Readings

- "Every axis 20.000 mm": the extents of the read-back triangles along the file's x, y and z, in the file's millimetres
  (the 3MF's coordinates after its build transforms; the STL's as written).
- "A volume of 8,000 mm³": the signed volume of the read-back triangles (the divergence sum, outward winding positive),
  so a part turned inside out reads −8,000.
- "Binary STL": an 80-byte header, a 32-bit little-endian count and 50 bytes a triangle, the file's size exactly that.
- "Refused for both": two exports, one output each, so each format's refusal is seen apart.
- "Fails, naming the file": each format's own export with the twin fails naming its own file.

## Run them

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo build --locked --bin deep-show --no-default-features --features full
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/436/print-redraft --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/436/print-redraft/tsconfig.json
```

The file builds `deep-show` through `../../1938/helpers.ts` into the checkout's target folder, or `$CARGO_TARGET_DIR`,
which is why `lane.json` runs it alone. Nothing leaves the machine and no model is called.

At the base the suite got no test grant within 60 minutes, so none of the 3 tests has run there yet and none has passed
(`BASE-FAILURE.txt`, with what the base's code and the reader show on their own).

## Not tested here

The other criteria of #436; the 3MF's and STL's up axis; OBJ, PLY and Draco outputs; the `print` profile's row in
`deep_kinds`.
