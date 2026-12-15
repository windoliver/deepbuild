# Acceptance tests for #1995: the glTF import lists every pointer it reads, refuses 8 influences and KTX2 maps it can't read by their header, keeps or lists a 16-bit map, sweeps the Khronos sample set, and the export lists what it writes

## What was read

- The issue, #1995, as its body stood when this job started: five criteria and the closing note on the point primitive
  with two normals.
- `node scripts/design-section.mjs --issue 1995`, `docs/technical-design.md`, `docs/parallel-proof.md` and
  `AGENTS.md`.
- The base tree at `85e6785c48daf0fc80401d25092198d7536a6842`, read for names and shapes only:
  `crates/deep-canvas-scene3d/src/gltf.rs` and `gltf/probe.rs`, `crates/deep-codecs/src/maps.rs`,
  `crates/deep-gpu-layer/src/{main,calls,mesh_probe}.rs`, `crates/deep-show/src/export/gltf.rs`,
  `packages/jobs/asset-tools/index.ts` and `check/outside.mjs`, `scripts/fetch-lock.mjs` and `scripts/fetch-lock.json`,
  `scripts/proof-runs.mjs`, the ratchets and lints, and the suites of #423, #434, #435, #1938 and #1994 for their
  house form, their KTX2 writer, their probe and export calls.
- **Not read.** No pull request, no other branch or worktree, no commit after the base. The Oracle page
  (DeepBuildAI/deepbuild) can't be reached from this job, so there is no `1995-oracle/` suite.

## What the base already does, which these tests don't credit

- The probe reads a glTF in a decode worker of its own and answers each file with an admitted entry (`importer`,
  `meshes`, `materials`, `skins`, `animations`, `kept`, `dropped`, `probe.mesh`) or a refusal (`code`, `path`, `what`).
  #1994 is in the base: it lists primitives it leaves out in `dropped` and refuses a node with two parents. No entry
  has `contents`, and the plug-in registers no `asset.inventory`.
- The probe counts a vertex's influences across every `WEIGHTS_n` and refuses no count.
- `deep_codecs::maps::ready` refuses a KTX2 with layers or faces as "a KTX2 map with layers, faces or frames", naming
  no field and no value; a KTX2 with depth, or of a block format other than UASTC or ASTC, is refused by the transcoder
  as one it can't read. A 16-bit PNG is read through `image` and narrowed to 8 bits, with no word of it.
- The lock (`scripts/fetch-lock.json`, #1824) pins no file of the Khronos sample set, and there is no expectation
  table.
- The glTF export writes instancers through `EXT_mesh_gpu_instancing`, and its receipt has no `contents`.

So every test here fails on the merge base at its first assertion on what #1995 adds. No base run was made by this
job; see "The base run".

## Run them

```sh
npm ci
node --test --test-concurrency=1 tests/acceptance/1995/ac1-inventory.test.mjs   # criterion 1, and the closing note
node --test --test-concurrency=1 tests/acceptance/1995/ac2-influences.test.mjs  # criterion 2
node --test --test-concurrency=1 tests/acceptance/1995/ac3-maps.test.mjs        # criterion 3
DEEP_FETCH_NETWORK=1 node scripts/fetch-lock.mjs fetch                           # once, fills ~/.deepbuild/fetched
node --test --test-concurrency=1 tests/acceptance/1995/ac4-samples.test.mjs     # criterion 4
node --test --test-concurrency=1 tests/acceptance/1995/ac5-export.test.mjs      # criterion 5
```

Node 24, the pinned Rust toolchain (`cargo` and `rustc` on `PATH`, or cargo in `~/.cargo/bin`), and `npm ci` (ac1
loads `packages/jobs/asset-tools/index.ts` under Node's type stripping; ac4 loads `gltf-validator` 2.0.0-dev.3.10
from `node_modules`). No GPU: the probe runs on `--backend noop`, the export draws nothing. Builds, each made once a
file when a test first needs it, copied out of the target folder:

| Build | Command | Files |
|---|---|---|
| `deep-gpu` | `cargo build --locked --bin deep-gpu` | ac1 to ac4 |
| the reader | `cargo build --locked -p deep-canvas-scene3d --message-format=json`, then `rustc --edition 2021 … --extern deep_canvas_scene3d=<rlib> reader.rs` | ac1 |
| the maps reader | `cargo build --locked -p deep-codecs --message-format=json`, then `rustc … --extern deep_codecs=<rlib> maps-reader.rs` | ac3 |
| `deep-show` | `cargo build --locked --bin deep-show --no-default-features --features full` | ac5 |

**Network.** Only ac4 needs it, and only for the first fetch. The test fetches nothing itself: it hands the lock's
own URLs to `node scripts/fetch-lock.mjs fetch <url>…`, which fetches only what the lock pins, checks each file's
SHA-256, and reaches the network only with `DEEP_FETCH_NETWORK=1`. With a cold cache and no network the test throws one
`BLOCKED:` naming the count of missing files and one line `Unblock: … DEEP_FETCH_NETWORK=1 node scripts/fetch-lock.mjs
fetch`; it never passes and never fails then. A file the fetcher reports at another hash is an assertion failure.

**Nothing unrun passes.** A cargo, rustc or fetch that can't run or is stopped at its bound is `INCONCLUSIVE:`; a
build that fails, a reader that doesn't link, a missing validator, a cold cache, a judge that fails the answer it
must pass, and a kinds list too short to hold every kind are `BLOCKED:`. Each is thrown before the assertion it
would decide. A binary that dies by a signal mid-run is a crash and so an assertion failure, not `INCONCLUSIVE`.

**Lane needs.** `lane.json`: alone, reason `binary and shared` (every file builds with cargo into the checkout's
`target/`, two link readers against rlibs there, ac4 fills `~/.deepbuild/fetched`), and `slow` for ac4 (the whole
sample set through the probe and the validator) and ac5 (a document of every kind). Nothing is timed. Each file has
its own cap (`TEST_MS`, 90 minutes a test; spawned tools have their own 10 to 90 minute bounds).

## The surface under test

**Existing, unchanged.** `deep-gpu run --backend noop` with `{call: "probe", files: {<sha256>: <path>}}`; the probe
entry's `code`, `path`, `what`, `errors`, `probe.mesh` and `worker.pid`; `gltf::import(bytes, sha, scene, read)` and
its `Imported.nodes[].primitives[].mesh.normals`; `deep_codecs::maps::ready(data, Role::Data, None, Blocks::None,
false)` and its `Ready{format, size, data}`; the asset-tools plug-in's default export and `registerCheck`, and the
verdict shape `{outcome, readings, failures[].message}`; `scripts/fetch-lock.mjs fetch <url>…`, its BLOCKED and
Unblock lines and its cache `~/.deepbuild/fetched/<path>`; `deep-show run` with `kinds`, `deep show` and `export`
(`video.codec: "gltf"`, `gltf.clips`, `gltf.keep`) and the export reply's `receipt`.

**New, named by the issue.** The import receipt's `contents`; the check `asset.inventory`; the expectation table; the
lock rows for the sample set; the export receipt's `contents`.

**New, this job's choices** (marked *mine*; an implementer who picks otherwise disputes them through the blind
redraft, never by editing a test):

| Surface | Choice |
|---|---|
| Where the import receipt's `contents` lives *(mine)* | On each probe entry, admitted or refused: `entry.contents` |
| Import `contents` row *(mine)* | `{path, kind, state, why}`; `path` a JSON pointer, `state` one of `kept`, `dropped`, `refused`, `why` a string (non-empty for `dropped` and `refused`). Kinds are free; the tests read none |
| Pointers a file holds *(mine, `pointersOf` in `fixtures.mjs`)* | `/scenes/i`, `/nodes/i`, `/materials/i`, `/textures/i`, `/images/i`, `/skins/i`, `/cameras/i`, `/meshes/m/primitives/p` and its `/attributes/NAME`, `/animations/a/channels/c`, `/extensions/KHR_lights_punctual/lights/i`, and `<object>/extensions/NAME` on any of these and on the root. The check may count more; the test asks each of these to have exactly one row |
| `asset.inventory` *(mine)* | Registered by `packages/jobs/asset-tools`; spec `{kind: "asset.inventory", job: {params: {}, inputs: {file: <base64 glb>}}, outputs: {report: <base64 JSON of the probe entry>}}`; verdict `readings: {pointers, rows}`; a failure's message names each pointer without one row |
| The 8-influence refusal *(mine)* | A refusal entry whose `what` or `path` names `JOINTS_1` or `WEIGHTS_1` and whose `what` holds the number `8` standing alone |
| The KTX2 refusal *(mine)* | A refusal whose `what` or `path` names the header field then its value: `layerCount 4`, `faceCount 6`, `pixelDepth 2`, `vkFormat 145` (`field`, up to 3 marks, optional `is`/`of`/`=`/`at`/`was`, the value, no digit after) |
| The 16-bit map *(mine)* | Either `maps::ready` returns more than 256 distinct first-channel values for the ramp, or the import's `contents` has `/images/0` `dropped` with a `why` reading `16 … 8` |
| Expectation table *(mine)* | `scripts/gltf-samples.json`: `{commit: <40 hex>, folders: {"<Model>/<variant>": {state: "imported" \| "converted_in" \| "refused", code?}}}`; `code` required for `refused` and `converted_in` |
| `converted_in` *(mine)* | The probe refuses the file with `extension_required`, the route #1995's design gives a file a convert-in job reads |
| Lock rows for the sample set *(mine)* | In `scripts/fetch-lock.json`, `path` `gltf-samples/<commit>/<path in the repo>`, `url` `https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/<commit>/<path in the repo>`, one for `Models/model-index.json` and one for each file every folder needs |
| The folder list *(mine)* | `Models/model-index.json` at the pinned commit: each model's `name` × each key of its `variants`; the folder's file is `Models/<name>/<variant>/<variants[variant]>` |
| Export `contents` row *(mine)* | On the export reply's `receipt`: `{path, kind, state, why}`, `kind` `item` (path the item ID), `clip` (path the clip name) or `attribute` (path `<item>/<attr>` for each key of an item's `params.attrs`); `state` `written` or `listed`, `listed` needs a `why` |
| Items for kinds with no fixture item *(mine, Redraft)* | `instance@1`: the `swarm` instancer. `mark.bar@1` (role `accent`), `mesh.logic@1`, `mesh.ribbon@1`: the suite's own items, fed by one `logic@1` item `brain` (a 98-byte WebAssembly program the test writes, exporting `memory` of one page, `reads_at` 0, `writes_at` 4096, `init(i64)` and an empty `step(i64)`, stored in the evidence store and declared in `assets` as `brain_program`); a logic-fed instancer `units`; a box `post`. The document requires `logic ^1` and its transport gains `frame_rate: [60, 1]` and a `seed` |
| The written tint *(mine)* | The instancing node's `EXT_mesh_gpu_instancing.attributes` holds a name matching `/TINT/i` (for example `_TINT`) |

## Criteria to tests

| Criterion | Test | Wrong program it fails on |
|---|---|---|
| AC1 `#1995.fc2cf2e5` | `ac1-inventory.test.mjs`, 12 tests, one a fixture: a camera, a light, a skin, an animation of 2 channels, a point primitive, `TEXCOORD_2`, `COLOR_1`, `JOINTS_1`, an unknown extension on a node, on a texture and on the root, a second scene. Each: `asset.inventory` passes with `pointers === rows`, at least this suite's count; each pointer has one row; what the import can't hold is `dropped` or `refused` with a reason; the check fails a receipt with one row taken out (naming it, difference 1) and one with `/scenes/0` twice | the merge base (no `contents`, no check); twin `skips-point-primitive` (the point primitive never reaches the receipt) |
| AC1, closing note `#1995.fc2cf2e5` | `ac1-inventory.test.mjs`, last test: the triangle's `NORMAL` row is `kept` and its 3 normals decode to the file's within 1e-6 (positive control); the point primitive and its `NORMAL` each have a row, and a kept point `NORMAL` must decode to `[1,0,0]`, `[0,1,0]` | the merge base; twin `first-normal-everywhere` (every vertex gets the first normal: rows balance, decoded values don't) |
| AC2 `#1995.2ab6313b` | `ac2-influences.test.mjs`: the 4-influence skin is admitted (control); the 8-influence skin is refused naming `JOINTS_1`/`WEIGHTS_1` and `8` | the merge base (admits it); twin `joints0-only` (reads `JOINTS_0` alone and admits) |
| AC3 `#1995.5744d410` | `ac3-maps.test.mjs`, first test: a plain UASTC KTX2 is admitted (control); `layerCount 4`, `faceCount 6`, `pixelDepth 2`, `vkFormat 145` each refused naming field and value | the merge base (names no field); twin `reads-first-layer` (zeroes `layerCount` and admits) |
| AC3 `#1995.5744d410` | `ac3-maps.test.mjs`, second test: the 256×256 16-bit grey ramp of 65,536 levels decodes to more than 256 distinct values, or `/images/0` is `dropped` with a `16 … 8` reason | the merge base (no `contents`); twin `narrows-silently` (narrows to 8 bits and leaves the row out) |
| AC4 `#1995.7959e971` | `ac4-samples.test.mjs`: the table pins a commit; every model and variant folder of the sample set has a row and no row names another (0 unlisted); the probe runs every file with 0 crashes; each folder ends in its row's state; no imported file has a validator error | the merge base (no table); twin `admits-required` (imports a file whose required extension it can't read, where the row says refused or converted in) |
| AC5 `#1995.9ac84644` | `ac5-export.test.mjs`: a document of one item of every scene kind `kinds` lists, a clip `spin` and an instancer `swarm` of 1,000 elements with a `tint` attribute exports; its receipt has one row for each item, the clip and `swarm/tint`, `swarm` and `swarm/tint` written; every instance attribute in the file has count 1,000 | the merge base (no `contents`); twins `writes-999-tints` and `drops-a-kind` (leaves `ball@1` items out without a row) |

Every test also runs its own judge on planted answers first (`judgePasses` / `judgeFails`): a judge that would pass the
wrong program the criterion names reads `BLOCKED:`, never a pass.

## Twins (`twins.json`)

Each is a `twins/<name>/lines.json` of `{path: [{find: [lines], wrong: [lines]}]}` against the base; every `find`
matched the base exactly once when written. If the change moves a line so a `find` no longer matches once, the twin is
stale: make the same one-place change in the change's file.

| Twin | Criterion | Where | What it does wrong |
|---|---|---|---|
| `skips-point-primitive` | AC1 | `gltf/probe.rs`, the `split` line of `probe` | removes mode-0 primitives from the document before anything reads it |
| `first-normal-everywhere` | AC1 | `gltf.rs`, `primitive`'s vertex loop | gives each vertex the primitive's first normal |
| `joints0-only` | AC2 | `gltf/probe.rs`, the `split` line | strips `JOINTS_n`/`WEIGHTS_n` for n > 0 |
| `reads-first-layer` | AC3 | `maps.rs`, `ready` | zeroes the KTX2 `layerCount` before transcoding |
| `narrows-silently` | AC3 | `maps.rs`, `ready`; `gltf/probe.rs`, `probe`'s `Ok(v)` | narrows a 16-bit PNG to 8 bits and removes `/images/` dropped rows from `contents` |
| `admits-required` | AC4 | `gltf/probe.rs`, the `admitted` line | admits every file whose required extension it can't read |
| `writes-999-tints` | AC5 | `export/gltf.rs`, after `write::gltf` | writes the `_TINT` accessor's count one short |
| `drops-a-kind` | AC5 | `export/gltf.rs`, before `placed_worlds` | exports the document without its `ball@1` items |

## The fixtures

All written by the tests in a temporary folder; nothing fetched is committed and no fixture holds personal data.
`fixtures.mjs` builds the 12 AC1 files on one triangle (POSITION and three different unit normals), the 4- and
8-influence skins, the KTX2 files (`helpers.mjs` `ktx2`, ported from #423's UASTC writer, with layers, faces, depth
or vkFormat 145 and a BC7 DFD), the 16-bit grey ramp (`png`, its rows `y * 256 + x`), and ac5's mesh asset and PNG in
the evidence store. The extension names `ACME_node_marker`, `ACME_texture_marker`, `ACME_root_marker` are made up and
not required.

## What is not asserted

- Kinds of import `contents` rows: the tests read path, state and why only.
- Which code the 8-influence and KTX2 refusals use.
- ac5 skips kinds whose `kinds` row has no scene fixture document. A kind whose fixture holds no item is placed by
  this suite's own item for it (see Redraft); any other such kind reads `BLOCKED:` naming it.
- ac4 checks a folder's main file only, with its external buffers and images read beside it through the validator.

## What the implementer adds outside this folder

`scripts/gltf-samples.json` (the pinned commit and one row a folder) and the sample set's rows in
`scripts/fetch-lock.json`, both in the shapes above. Nothing else: no manifest entry, feature, dependency or lane list.

## Redraft

The base run (fresh clone at `9f19506864`, base plus this suite, Linux arm64, Node 24.22.0) ran the other four files
to failures at their assertions. `ac5-export.test.mjs` did not reach one: it read `BLOCKED: the document holds no
item of mark.bar@1, mesh.logic@1, mesh.ribbon@1, whose fixtures name no item (instance@1, mark.bar@1, mesh.logic@1,
mesh.ribbon@1)` at line 129. The `kinds` call gives those kinds an empty fixture: each needs other items (a logic
item, a logic-fed instancer, two anchors), so none can stand alone.

What changed, in `ac5-export.test.mjs` only: the document now places its own item for each of those kinds, built in
the shapes the base's own suites and unit tests give them (`mark.bar@1` anchored on a logic-fed `instance@1` with its
`fill` from a logic column; `mesh.logic@1` reading `positions`, `indices` and `counts` of a logic item with 1 chunk of
64 vertices and 192 indices; `mesh.ribbon@1` from `mover` to a box `post`), all fed by one `logic@1` item whose
program the test writes byte by byte (no assembler) and stores in the evidence store. `instance@1` is the `swarm`
instancer it always had. A kind with neither a fixture item nor an item of this suite's still reads `BLOCKED:`,
naming it. The criterion, the expected rows (now including `brain`, `units`, `post` and the three new items), the
1,000-count check, the judges and the twins are unchanged. The other four files are unchanged.

**Second redraft.** The first redraft's base run (`9e5d2e23ab`) reached presenting and was refused there, the only
issue `items/k44/params/role`, `out_of_range`, `scene3d.lights can't evaluate this`, `actual: null`. `k44` was the
suite's own `mark.bar@1`: `bars::read` resolves `role` through the session's look, and the shipped `clean` look
(`crates/deep-canvas-marks/looks/clean.json`) has no `health` role. The bar now names `accent`, a role of that look and
the other end of the kind's own sweep. The refusal came from `bars::read`, which `evaluate_compiled` reaches after the
item loop and after the instancers, the logic-fed `units` among them, so those stages had passed.

Checked against the base sources for the stages after it, item by item:
- **Look roles:** every role the kinds' fixtures name (`accent`, `ink`, `muted`) is in the `clean` look.
- **Insets:** `inset::evaluate` resolves `face` by the item before `#`. The inset fixture names `panel#screen`, and
  the remap renamed `panel` but left `panel#screen` alone. The remap now renames the ID before a `#` and keeps the
  anchor.
- **Other ID references:** no other fixture names an anchor. Building references (`wall`, `frame`, `floor`,
  `around`, `parent`) are plain IDs and are remapped.
- **Lights, volumes, probes, air:** checked the fill-light budget (no fixture sets `fill`), the volume and probe caps
  and profile gates (profile `scene`, no budget), the sky's shafts (none) and air.
- **Building rules:** walls copied from several fixtures lie on the fixture lines, away from the zone fixture's
  outline, so `zone.open` finds no wall along it and stays silent.
- **Placeholder hashes:** the only fixtures that use them are `mesh.asset@1` (node 0, which the suite's glb holds),
  `mesh.sequence@1` frames (the same glb) and `mark.image@1` (the suite's PNG).
- **The suite's logic program:** it writes zeros, so the logic mesh's `counts` are 0, within its caps.

What happens past presenting (the export itself) is the program's to do. A failure there is the test's assertion on
`outcome: exported`, not a setup fault.

## The base run

None was made: this job may not run cargo, the binaries or the suite. The claim that each test fails on the merge base
is read from the base's source, above, and is the proof lane's to confirm.
