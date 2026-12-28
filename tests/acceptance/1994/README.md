# Acceptance tests for #1994: glTF import reads strips, fans and sparse accessors, keeps a sampler's nearest filter, lists lines and points it leaves out, and refuses a node with two parents

Written first, from issue #1994 (its opening paragraph, "Runs on" line, Scope, Fields, six acceptance criteria, Proof
and Oracle lines, and the tracker review in its one comment), the three design sections it links, its Oracle page and
the base commit `6dd1099cf` (main; its last merge is #4099), by a job that never saw an implementation. The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design:
Dogfooding). The upstream cases the Oracle page links are in `tests/acceptance/1994-oracle/`.

## What was read

- **The issue**, #1994, and its comment of Nov 9, with the issues it names for the words it cites: #123 and #310 (the
  epic and its parent), #433, #434 and #435 (the epic's other parts), #2044 (closed, in the base) and #136.
- **The design**, `docs/canvas-primitives.md`: the three sections the issue links, Asset: meshes; Material: texture
  maps; and What holds a document to its rules, with Check input and Check input: asset kinds under it.
  `docs/technical-design.md`: Wrong programs. `docs/parallel-proof.md`, sections 5 and 7. AGENTS.md, and GLOSSARY.md's
  opening sections. The camera, the look and the `mesh.asset@1` item were taken from the base's suites as they write
  them, not from their design sections.
- **The base, for names, shapes and conventions**: `crates/deep-canvas-scene3d/src/gltf.rs` (whole), `geom.rs`
  (`Mesh`, `unit`, `tri`), `light.rs` (`map_slot`), `look.rs` (`filter_taps`), `scene/scattered.rs` (`asset_mesh`,
  `asset_scene`) and `builders.rs` (`coded`); `crates/deep-gpu-layer/src/main.rs` (`run`, `--backend noop`,
  `--planted`, `refused`), `serve.rs`, `textures.rs` (`imports`, `listed`) and `view3d.rs` (where `imports` and
  `receipt` join the reply); `crates/deep-scene3d-render/src/maps.rs` (its opening lines); `scripts/proof-runs.mjs`
  (`twinsOf`, `twinOverlay`, `atAssertion`, `prepareRuns`), `scripts/proof-guard.mjs` (`laneFileProblem`),
  `scripts/twins-lint.mjs`, `scripts/wait-ratchet.mjs`, `scripts/alone-lint.mjs`; and the suites
  `tests/acceptance/2044/`, `423/`, `428/`, `1634/`, `2215/`, `3257/`, `3931/` and `2014-oracle/` for the house form.

No pull request, branch, other worktree or commit after the base was read, and nothing outside the checkout and the
job's inputs.

## What the base already does, which these tests don't credit

At `6dd1099cf` the import (`gltf::import`, and `gltf::mesh` beside it) reads triangle lists, indexed or not, from
accessors in buffer views, and what #2044 put there: an accessor whose rows don't fit its buffer view is refused,
naming the accessor, and a node reached twice is refused with the text `params/sha256: node_two_parents: node <n> is
reached twice`, by a set of the nodes reached, in `import` and in `rig`. A `mesh.asset@1` that names a file's scene
draws through that import, a refusal ends the `view3d` call with `{code: "out_of_range", reason:
"items/<id>/<the fault>"}`, the call's `imports` list each item's materials (each map as `{sha256, uv, transform,
wrap}`), textures and `dropped: [{material, input}]`, and its `receipt` lists `warnings: [{item, what}]` for one
other case (#2215).

It does none of what the criteria ask: a primitive whose `mode` isn't 4 is skipped with nothing listed; a sparse block
is never read; an accessor with no buffer view is refused as `a sparse accessor`; no sampler filter is read and every
map draws linear; and no refusal carries the code `mode_unread` or `node_two_parents`.

## Run them

```sh
node --test --test-concurrency=1 tests/acceptance/1994/ac1-strips-fans.test.mjs    # criterion 1
node --test --test-concurrency=1 tests/acceptance/1994/ac2-lines-points.test.mjs   # criterion 2
node --test --test-concurrency=1 tests/acceptance/1994/ac3-sparse.test.mjs         # criterion 3
node --test --test-concurrency=1 tests/acceptance/1994/ac4-compressed.test.mjs     # criterion 4
node --test --test-concurrency=1 tests/acceptance/1994/ac5-nearest.test.mjs        # criterion 5
node --test --test-concurrency=1 tests/acceptance/1994/ac6-two-parents.test.mjs    # criterion 6
```

Node 24 and the pinned Rust toolchain (`cargo` and `rustc` on `PATH`, or cargo in `~/.cargo/bin`). No
`node_modules`, no package build, no TypeScript. Every test but one draws nothing and runs on a machine with no GPU;
the second test of `ac5-nearest.test.mjs` draws the criterion's one frame on a Mac and reads `BLOCKED:` anywhere
else, naming what is missing.

The suite reaches the import two ways, each built once a file, when a test first needs it:

- **The reader** (`reader.rs`, the suite's one Rust file, test code and no target of any crate): it calls
  `gltf::import` on one file in a process of its own and prints what the import answered. `helpers.mjs` builds it as
  #2044's suite builds its reader, and for #2044's reasons (a target wired in a manifest isn't there on the merge
  base, and the canvas lint refuses one rooted outside its crate):

  ```sh
  CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 cargo build --locked -p deep-canvas-scene3d --message-format=json
  rustc --edition 2021 --crate-name acceptance_1994_reader -C debuginfo=0 -o <tmp>/reader \
    -L dependency=<target>/debug/deps --extern deep_canvas_scene3d=<its .rlib> tests/acceptance/1994/reader.rs
  ```

- **`deep-gpu run --backend noop`** (`cargo build --locked --bin deep-gpu`, the default features, copied out of the
  target folder): one `view3d` call a file, which draws nothing on that backend and answers with the item's import
  report, the frame's receipt, or the refusal. The frame of criterion 5 is the same binary without `--backend noop`.

| File | Reader | `deep-gpu` on noop | `deep-gpu` on the GPU |
|---|---|---|---|
| `ac1-strips-fans.test.mjs` | yes | | |
| `ac2-lines-points.test.mjs` | yes | yes | |
| `ac3-sparse.test.mjs` | yes | | |
| `ac4-compressed.test.mjs` | | yes | |
| `ac5-nearest.test.mjs` | | yes | yes, its second test |
| `ac6-two-parents.test.mjs` | yes | yes | |

So the suite adds no build the base's suites don't make: no cargo feature, no new target, no manifest entry.

**Lane needs.** `lane.json` puts the folder in the alone block, reason `shared: the GPU`: one test draws on the
Metal device, and every file starts cargo and reads `target/`. No file is timed or slow: criterion 6's second is a
bound the reader keeps on the import alone (below), not a reading of a busy machine.

**Nothing unrun passes.** A cargo or rustc that can't run or is stopped at its bound is `INCONCLUSIVE:`; a build that
fails, a fixture that doesn't say what its criterion says of it, a reader that never ran, a judge that fails the
answer it must pass, and a frame on a machine with no GPU are `BLOCKED:`. Each is an error that names it, thrown
before any assertion on the import, never a pass and never the criterion's failure.

## The surface under test

**Existing, unchanged.** `reader.rs` links these names of `deep_canvas_scene3d` and the tests send these fields, so
they stay as they are at the base:

| Surface | As the base has it |
|---|---|
| The import | `gltf::import(bytes, "fixture", 0, &\|_\| None)`: `Ok` of a value whose `nodes` each have `index` and `primitives`, each primitive a `mesh` with `positions: Vec<[f64; 3]>` and `indices: Vec<u32>`; or `Err` of a fault that prints with `{:?}` |
| The call | `deep-gpu run --backend noop`, one line `{"out": <folder>, "calls": [...]}` in and `{"ok": true, "replies": [...]}` out; the call `{"call": "view3d", "frames": 1, "capture": [0], "doc", "look", "size", "targets", "assets": {<sha256>: <path>}, "imports": true, "receipt": true}` |
| The document | one `camera@1` (orthographic, `view_width`) and one `mesh.asset@1` item, `asset`, with `params: {sha256, node: {scene: 0}}`: the file's whole scene, which the base holds to its file |
| The import report | `reply.imports[] = {item, sha256, materials: [{index, name, params}], textures, dropped}`; a material's `params.maps.base_color` is the map as the import made it |
| A refusal | the reply `{code, reason}`, or `{code: "refused", issues: [{code, ...}]}`, the two shapes `view3d` refuses in at the base |
| The receipt | `reply.receipt`, with `warnings: [{item, what}]` where the frame has any |
| The frame | `reply.frames[0].final`: the SHA-256 that names `<out>/<sha256>.png`, the frame's 8-bit target |

**New, the implementer provides them.** Where the issue and the design name a field or a code it is theirs, word for
word; where they are silent the choice is this job's, marked **mine**, the smallest one beside the base's own.

1. **Strips and fans** (`mode` 5 and 6), indexed or not, come back from `gltf::import` as triangles in the node's
   primitives: `indices` in threes over `positions`, winding kept. (The issue's; where they are read is the base's.)
2. **`dropped` entries for a line or point primitive**: `{primitive: "<mesh>/<index>", input: "mode/lines"}` and
   `{..., input: "mode/points"}`, the issue's Fields, in the item's `reply.imports[].dropped`, the list that holds the
   material entries at the base. **Mine:** that this list is "the probe's `dropped`"; it is the only `dropped` of an
   import the base has.
3. **The item's warning**: at least one entry of `reply.receipt.warnings` whose `item` is the item's ID (`asset`, or
   an ID that starts with `asset#`, as the base names a scene import's solids). **Mine:** the place, which is where
   the base's one warning on an item is; its `what` is free, and so is whether there is one warning or one a
   primitive.
4. **Refusal codes.** `mode_unread` and `node_two_parents` are the issue's. **Mine:** they are read as the refused
   call's code, `reply.code`, or the `code` of one of `reply.issues` where `reply.code` is `refused`. The design says
   an agent branches on the code and never on the message, so the code's name inside the text of an `out_of_range`
   refusal, which is what the base answers for a node reached twice, is not the code.
5. **Naming.** **Mine**, read as #2044's suite reads a name (`names` in `helpers.mjs`), over the refused reply's JSON
   text for a code, and over the fault's Debug text for the reader:
   - a **node** or an **accessor** by its index in the file: the word (or a name that starts with it, as `nodes`),
     then the index, with at most three characters between them that are neither letters nor digits and, at most,
     the words `at`, `index`, `number`, `no.` or `#`. `node 1 is reached twice`, `nodes/1`, `"node": 1` and
     `in accessor 2` name them; `node_two_parents` alone names no node;
   - a **primitive** by the issue's own name for one, `<mesh>/<index>`, standing alone (`primitive 0/0`,
     `"primitive": "0/0"`), or as `meshes/0/primitives/0`, or as the words `mesh 0` and `primitive 0`;
   - an **extension** by `KHR_draco_mesh_compression` or by `draco`, the base's own word for it
     (`gltf::Raw::Unread("draco")`), in any case.
6. **Sparse accessors.** A sparse block is read over its buffer view, or over zeros where the accessor has no buffer
   view; a sparse index at or past the accessor's `count` is refused by `gltf::import`, the fault naming the
   accessor. (The issue's; no code is named for it, so none is read.)
7. **A compressed primitive.** The `view3d` call is refused under any code with the refusal naming the extension, or
   it is answered with an entry of the item's `dropped` that names the extension; the reply's JSON text holds the
   words `sparse accessor` nowhere, in any case. **Mine:** "listed" is read as the item's `dropped`, the one list of
   what an import left out, and "a code that names the extension" as a refusal or an entry that names it, as the
   design's `extension_required` "naming it" does, since the criterion names no code.
8. **A map's filter.** `filter: "nearest"` on the map, the issue's field, read in
   `reply.imports[].materials[0].params.maps.base_color.filter`. **Mine:** the place, which is where the base reports
   a map's `uv`, `transform` and `wrap`. A map with another magnification filter says `filter: "linear"` or leaves
   the field out, since linear is the field's default.
9. **The frame.** The file with magFilter 9728 draws each texel of its 4 by 4 checker as one flat 64 by 64 px cell.
10. **The reader's bound.** None of the surface: `reader.rs` takes a number of milliseconds and gives the import
    that long from the call to its answer, so criterion 6's second is the import's alone.

Nothing else is new: no test names a new function, type, flag, feature or option, and no planted name is reached
through `--planted`.

## Criteria to tests

Each criterion's ID is `#1994.<first 8 hex digits of the SHA-256 of its "- [ ]" text, trimmed, white space
collapsed>`, as `scripts/proof-change.mjs` (`criterionId`) works it out. Each test's name starts with
`AC<n> #1994.<id>`, from a const string in its own file.

| Criterion | Test (file) | What it requires | The wrong program it fails on |
|---|---|---|---|
| AC1 `#1994.effb7a4f` | 1 in `ac1-strips-fans.test.mjs` | One .glb of six nodes, each with one mesh of one primitive: the unit quad (0, 0, 0), (1, 0, 0), (1, 1, 0), (0, 1, 0) as a list, a strip and a fan, with and without indices. Through the reader, each node's primitives hold 2 triangles, each triangle's face normal (from its corners, in the order its indices give them) is within 1e-6 of +Z on every axis, and the corners its triangles use are those four | The merge base, which skips the strip and the fan: 0 triangles for each of the four. The twin `strip-unturned` for the normal line |
| AC2 `#1994.9d376ac6`, first sentence | 1 in `ac2-lines-points.test.mjs` | One mesh of three primitives: a cube of 12 triangles, 4 line segments (8 vertices), 10 points. Through the reader, node 0's primitives hold 12 triangles. In the `view3d` reply, the item's `dropped` holds exactly 2 entries, `{primitive: "0/1", input: "mode/lines"}` and `{primitive: "0/2", input: "mode/points"}`, and the receipt holds a warning on the item | The merge base, which skips them without listing: 0 entries, no warning |
| AC2, second sentence | 1 in `ac2-lines-points.test.mjs` | A file whose one primitive is 4 line segments: the `view3d` call is refused with the code `mode_unread`, and the refusal names the primitive 0/0 | The merge base, which admits the file as an empty mesh |
| AC3 `#1994.858fa8cd`, first sentence | 1 in `ac3-sparse.test.mjs` | Accessor 2, POSITION: 100 rows in a buffer view and a sparse block of indices 3, 50, 99. Through the reader, node 0's one primitive holds 100 vertices in the file's order, 3, 50 and 99 at the sparse values and the other 97 at the buffer view's, each coordinate the same f32 bit for bit, and at least one triangle | The merge base, which ignores the sparse block: three vertices at their base values |
| AC3, second sentence | 1 in `ac3-sparse.test.mjs` | The same accessor with no `bufferView`: 97 vertices of zeros (either sign) and the three sparse values, bit for bit | The merge base, which refuses an accessor with no buffer view |
| AC3, third sentence | 1 in `ac3-sparse.test.mjs` | The first file with sparse indices 3, 50, 100: the import is refused, and the fault names accessor 2 | The merge base, which ignores the block and admits the file |
| AC4 `#1994.89f040c1` | 1 in `ac4-compressed.test.mjs` | A primitive with `KHR_draco_mesh_compression` whose two accessors have no buffer view and no sparse block: surface 7 | The merge base, which refuses it as `a sparse accessor` under `out_of_range` |
| AC5 `#1994.cf487e59`, the import | 1 in `ac5-nearest.test.mjs` | The checker file with magFilter 9728: the item's material 0 keeps its base color map with `filter: "nearest"`; no GPU | The merge base, which reads no filter |
| AC5, the frame | 1 in `ac5-nearest.test.mjs`, on the Mac | Both files drawn in one run at 256 by 256. The 9728 frame holds exactly 2 distinct colors, each of its 16 cells one color over its 64 by 64 px and no two cells that share a side the same color; the 9729 frame holds more than 2 | The merge base, which ignores the filter and draws more than 2 colors for the first file |
| AC6 `#1994.60040ca1`, first sentence | 1 in `ac6-two-parents.test.mjs` | Three files, every node with a mesh: node 0 lists `[1, 1]`; node 0 lists `[1, 2]` and nodes 1 and 2 each list `[3]`; node 0 lists `[1, 2]` and node 2 lists `[2]`. Each `view3d` call is refused with the code `node_two_parents`, the refusal naming node 1, node 3 and node 2 | The merge base, whose code is `out_of_range`. The twin `admits-listed-twice` for the first file |
| AC6, second sentence | 1 in `ac6-two-parents.test.mjs` | 40 nodes with no mesh, each but the last listing the next one twice: through the reader, the import answers a refusal within 1,000 ms of the call | The twin `walks-every-path`. The merge base passes this test (below) |

Every failure is node's `AssertionError` from `helpers.mjs`, so it is the framework's own failure under the test
paths (design: Failing on an assertion). A reader or a `deep-gpu` that panics or dies fails the test at an assertion
that says which and quotes what it said.

**Each judge fails its plants first.** Before a test asks the import anything, its judge is given answers the test
makes up from the fixture's own numbers: one a right import would give, which it must pass (else `BLOCKED:`), and
the wrong ones, which it must fail saying what the criterion says fails. Among them are a reader that answers
nothing, a reply with no `dropped` field, a mesh with no triangles and a frame of one color, so none of those passes
a file.

## The wrong programs the criteria name

| Criterion | The issue's planted import | Which program it is | Where the suite holds it |
|---|---|---|---|
| 1 | skips the strip and the fan, reads 0 triangles, fails the count | **the merge base** | the base run of AC1's test: 0 triangles for nodes 2 to 5 |
| 1 | converts a strip without turning every second triangle, normal −Z, fails the normal line | **the twin `strip-unturned`** | AC1's test: its judge fails the strip's second triangle taken as it comes, "is −Z, not within 1e-6 of +Z" |
| 2 | skips the lines and points without listing, 0 entries, fails the count | **the merge base** | the base run of AC2's first test: "dropped lists 0 entries, not exactly 2" |
| 2 | admits the lines-only file as an empty mesh, fails the refusal line | **the merge base** | the base run of AC2's second test: "is not refused" |
| 3 | ignores the sparse block, three vertices at their base values, fails the first line | **the merge base** | the base run of AC3's first test: vertices 3, 50 and 99 "its base value, not its sparse value" |
| 3 | refuses an accessor with no buffer view, fails the second | **the merge base** | the base run of AC3's second test: "is refused" |
| 4 | reports the compressed primitive as a sparse accessor, fails on the name | **the merge base** | the base run of AC4's test: the words are in the reply and the refusal doesn't name the extension |
| 5 | ignores the filter, more than 2 colors for the first file, fails the color count | **the merge base** | the base run of AC5's two tests: no `filter` on the map; the first frame's color count |
| 6 | walks every path, no answer within 1 s on the 40-node file, fails the time line | **the twin `walks-every-path`** | AC6's second test, laid over the change by the lanes: the reader answers `late` |
| 6 | admits the first file, draws node 1's mesh twice, fails the refusal line | **the twin `admits-listed-twice`** | AC6's first test: its judge fails a reply that admits the file, "is not refused" |

Where the merge base is the wrong program, the base run is its proof and no twin is laid.

## Twins (`twins.json`)

A twin is laid over the program being judged and built, and the same test files run on it unchanged
(`scripts/proof-runs.mjs`). Each is its wrong lines (`twins/<twin>/lines.json`) over
`crates/deep-canvas-scene3d/src/gltf.rs`; none holds a whole file, none replaces a file under the test paths, and
none adds a comment.

| Criterion | Twin | Its `find` lines at the base | The wrong program |
|---|---|---|---|
| `#1994.effb7a4f` | `strip-unturned` | line 1227, in `primitive`: `m.tri(t[0], t[1], t[2], 0);`, the one place a primitive's triangles are added to its mesh | Every second triangle of a primitive whose `mode` is 5 is added with its first two corners swapped. Over a right change, which hands that line a strip's triangles already turned, the swap puts each second one back as the strip gives it: the importer the criterion names, a normal of −Z |
| `#1994.60040ca1` | `walks-every-path` | lines 882 and 883, in `listed`: `.map(\|n\| match reached.insert(n) {` and `true => Ok(n as usize),` | A node already reached is listed again as if new, so no node is ever refused and the walk follows every path: 2^39 visits of the 40-node file's last node |
| `#1994.60040ca1` | `admits-listed-twice` | the same two lines | A node its parent lists more than once is listed each time; a node reached from two parents, or from itself, is still refused. The first file is admitted and node 1 comes back twice, its mesh drawn twice |

The `find` lines were chosen as lines of the base a right change has no reason to touch: the change converts a
strip before its triangles reach `m.tri`, and it gives a refusal its code where the fault is made, on the line after
the two `listed` lines, not on them. Each `find` matches the base's file at exactly one place.

**When the file a twin edits has changed beside the work.** The wrong program stays what the table says. If a twin's
`find` lines no longer match the change's `gltf.rs` at exactly one place, make the same one-place change in the
change's own file and replace the twin with it, in the same form, at the same path: for `strip-unturned`, where a
strip's triangles are made, every second one left as the strip gives it; for `walks-every-path`, the walk's memory of
the nodes it reached, taken out; for `admits-listed-twice`, that memory kept and a node listed twice by one parent
let through. The tests, the fixtures and `helpers.mjs` stay as they are.

Only `walks-every-path` is needed by the lanes as the base stands: every other test fails on the merge base at its
assertion, and the lanes lay no twin for such a test. No twin has been built or run by this job: laying one writes
outside this folder and compiles a workspace crate again. What was checked without a build: each `find` matches at
one place, and the base's file with each twin laid parses and is formatted as the base's is (`rustfmt --check`).

## The fixtures

Every fixture is a .glb the test writes from bytes when it runs (`Gltf` in `helpers.mjs`: a JSON chunk and one
binary chunk, every buffer view padded to 4 bytes, POSITION accessors with their `min` and `max`), into a temporary
folder the file removes when its tests are done. None is committed. Each test first holds its fixture to what its
criterion says of it (`holds`), and each states the one thing its criterion gives and is otherwise a small file with
nothing wrong in it.

| Fixture | What it is |
|---|---|
| The quad three ways | Six meshes, six nodes, one scene. Indexed forms store their vertices in an order the indices undo: the strip's vertices are stored A, B, C, D and drawn 0, 1, 3, 2; the fan's are stored C, A, D, B and drawn 1, 3, 0, 2 |
| Triangles, lines, points | One mesh: a cube of 8 vertices and 36 indices (`mode` 4), 8 vertices of 4 segments (`mode` 1), 10 vertices (`mode` 0); no material |
| Lines only | One mesh of one primitive, the 4 segments |
| The sparse accessor, three files | Accessor 0 NORMAL (100 rows of +Z, so no normal is made from a face of zeros), accessor 1 the indices (the triangle 3, 50, 99, then 0 to 98 in threes), accessor 2 POSITION: 100 rows of f32 that are not round numbers, and a sparse block of three rows with indices as unsigned shorts. One file with the buffer view, one without it, one with the buffer view and indices 3, 50, 100 |
| The compressed primitive | `extensionsUsed: ["KHR_draco_mesh_compression"]`, the extension on the primitive with a buffer view of 24 bytes no decoder reads, POSITION and indices accessors of count 3 with no buffer view. It doesn't list the extension in `extensionsRequired`, so the answer can only come from the primitive |
| The checker, two files | A quad from (−1, −1, 0) to (1, 1, 0) facing +Z with TEXCOORD_0, an unlit material (`KHR_materials_unlit`), a 4 by 4 PNG of two colors in the binary chunk, one sampler `{magFilter: 9728}` or `{magFilter: 9729}` |
| The node trees | Three files of 2, 4 and 3 nodes, every node with the one mesh of one triangle; and 40 nodes with no mesh |

## Readings where the issue and the design leave a choice

- **"The import".** `gltf::import`, the reader of a file's scene, which `mesh.asset@1` draws through when it names
  a scene and reports from in `imports`. The reply-level tests name a scene (`node: {scene: 0}`), the form the base
  holds to its file.
- **"Refused with `<code>`".** Surface 4. The base's answer to the first three files of criterion 6, `out_of_range`
  with the name in its text, is why the tracker review says the criterion "adds the code".
- **"With 2 triangles", "12 triangles".** Counted over the node's primitives as the import returns them, in threes
  of `indices`; how many primitives hold them is free.
- **"Every face normal within 1e-6 of +Z".** The normal of each imported triangle taken from its three corners in
  index order, each coordinate within 1e-6 of (0, 0, 1). The mesh's stored vertex normals are not read.
- **"The same four corner positions".** The set of positions the form's triangles use is the quad's four corners,
  exactly; they are 0 and 1.
- **"Each naming its primitive".** The entry's `primitive` is `"0/1"` for the lines and `"0/2"` for the points: mesh
  0, the primitive's index in it.
- **"Bit for bit in f32".** The import holds positions in f64; each is narrowed to f32 by the reader and compared
  with the file's 32 bits. A zero the criterion's second sentence asks for may have either sign.
- **"Imports those three at the sparse values and the other 97 unchanged".** By vertex index, so the import keeps
  the accessor's 100 rows in the file's order, as the base does.
- **"A mesh compression extension the import can't read, with accessors that have no buffer view".** The one glTF
  extension whose primitives have such accessors, `KHR_draco_mesh_compression`.
- **"Seen straight on", "fills a 256 by 256 frame".** An orthographic `camera@1` on the quad's axis, `view_width` 2
  for the quad's 2 m, a 256 by 256 frame.
- **"Exactly 2 distinct colors", and how the frame is read.** Every pixel of the `final` target, the frame's 8-bit
  PNG as `view3d` writes it, counted by its red, green and blue. The look is #421's acceptance look, which keeps a
  flat color flat: tone map `none` at the exposure whose scale is 1, no finish, no deband, no bloom, no ambient
  occlusion, no ground; the material is unlit and the quad covers every pixel, so no edge is resolved.
- **`filter_taps`.** The look sets `filter_taps: 1`. The tracker review notes the Scope doesn't say what a nearest
  map does with more taps, so the frame is drawn where no such rule is needed, and no test holds one.
- **The count of an accessor with no buffer view.** The tracker review notes the Scope states no limit. The fixtures'
  counts are 100 and 3, and no test holds a limit.
- **"Refused in under 1 s".** The reader gives `gltf::import` 1,000 ms from its call, on a thread of its own, and
  answers `late` if it has not returned; reading the file and starting the process are outside the second. Only that
  it is refused in time is read there; its code is the first sentence's.
- **"Naming the node".** The node the walk reaches a second time: 1, 3 and 2 in the three files.

## What is not asserted

- **Other ways in.** `gltf::mesh` (a `mesh.asset@1` that names one node and has no material), `primitives`,
  `uv_sets` and `rig`; a JSON glTF; the decode worker's probe, which the base doesn't have for a mesh.
- **The Fields line `filter: linear | nearest = linear` on a document's own `material@1` map**, and what a map with
  `filter: nearest` does with `filter_taps`: criterion 5 reads the import and one frame.
- **A limit on the `count` of an accessor with no buffer view**, and a refusal for one: the Scope states none.
- **The words of a warning, and the import receipt's `contents`.**
- **Line loops, line strips and other modes** in this folder; the Oracle folder holds the upstream models of them.
- **The shading check** (`geometry.shading`), which the issue's opening paragraph cites and no criterion reads.
- **The Proof line's run on the branch.** The base was run for this job; the run on the change is the change's.

## What the implementer adds outside this folder

Nothing. No manifest entry, dependency, feature, lane list, budget task or lock change; `lane.json` is in the
folder, and so is `tests/acceptance/1994-oracle/`'s.

## The base run

The job's caller built `deep-gpu` and the libraries of `deep-canvas-scene3d` and `deep-canvas-loop` at `6dd1099cf`
in the job's checkout, and the job ran every test file once there on 2026-11-30, through the machine's throttle:
`ac1-strips-fans.test.mjs` under a grant of its own, and the other five files of this folder with the Oracle
folder's two under a second grant, one file after another, since a grant took up to 43 minutes to come.
`BASE-FAILURE.txt` holds the commands, the times and each failure's lines.

| Test | On the merge base | Against its criterion |
|---|---|---|
| AC1 | fails: nodes 2 to 5 import with 0 triangles | as it says: the planted import that skips the strip and the fan |
| AC2, first sentence | fails: 12 triangles imported, `dropped` lists 0 entries, no warning on the item | as it says: "has 0 entries and fails the count" |
| AC2, second sentence | fails: the lines-only file is not refused | as it says: "admits the lines-only file as an empty mesh" |
| AC3, first sentence | fails: vertices 3, 50 and 99 at their base values | as it says |
| AC3, second sentence | fails: refused, `params/sha256: a sparse accessor` | as it says: "refuses an accessor with no buffer view" |
| AC3, third sentence | fails: the file is admitted | the criterion names no plant for it; the base is one |
| AC4 | fails: `{"code": "out_of_range", "reason": "items/asset/params/sha256: a sparse accessor"}` | as it says: "reports it as a sparse accessor" |
| AC5, the import | fails: the map has no `filter` | as it says: "ignores the filter" |
| AC5, the frame | fails, drawn on this Mac: 246 distinct colors in the 9728 frame; the 9729 frame holds more than 2 | as it says: "draws more than 2 colors for the first file" |
| AC6, first sentence | fails: each file is refused with the code `out_of_range`, its reason naming the node after `node_two_parents:` | the code is what the criterion adds; the refusals themselves are #2044's |
| AC6, second sentence | **passes**: refused inside the second | #2044 put the walk's memory in the base, so its wrong program is the twin `walks-every-path` |

Each failure is node's `AssertionError`, its innermost frame `none` in `helpers.mjs`. `reader.rs` built in each file
that uses it, `deep-gpu` answered every call, every fixture passed its test's check of what its criterion says of
it, and no test read `BLOCKED:` or `INCONCLUSIVE:`. The six files took about 26 s in all with every build fresh.

**What the base run doesn't show.**

- **The twins.** None was laid, built or run. AC6's second test has only been seen to pass; that it fails on
  `walks-every-path` is shown when the lanes lay that twin over the change. `strip-unturned` and
  `admits-listed-twice` are held by their tests' judges on planted answers and by nothing built.
- **A right import.** No run shows a test passing on a change. A throwaway guess at the change, written in the job's
  scratch folder as a script that answered for the reader and for `deep-gpu` (never in the checkout, and deleted),
  passed all sixteen tests of the two folders, and the same script answering as the base does failed the fifteen the
  base fails.
- **The frame off a Mac.** The `BLOCKED:` reading of AC5's second test on a machine with no GPU was not run.
- **A second run, and the lanes.** Each file ran once. No lane was run; the lint lane's scripts were, and name no
  file of this folder.
