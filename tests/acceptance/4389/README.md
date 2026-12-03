# Acceptance tests for #4389: glTF mesh loading refuses non-finite attributes, node transforms that reach non-finite numbers, and non-unsigned indices

Written from issue #4389 (its opening paragraph, Scope, four acceptance criteria and Proof line), the two design
sections it links (canvas primitives: Asset job: imports; Check input: loop kinds: shading defects, printed by
`node scripts/design-section.mjs --issue 4389`) and base commit `f21ed9e08` (origin/main), by a job that never saw an
implementation. The implementing agent doesn't edit these files (AGENTS.md, Proof). A dispute goes to a blind redraft
of this job (design: Dogfooding).

What was read at the base: `crates/deep-canvas-scene3d/src/gltf.rs` (whole: `split`, `numbers_in`, `accessor_rows`,
`mesh`, `primitives`, `world`, `at_bind_pose`, `local`, `rig`, `import`, `primitive`), `gltf/topology.rs`, `geom.rs`
(`Mesh`, `unit`), the crate's `Cargo.toml` (serde_json with `float_roundtrip`), serde_json 1.0.154's `de.rs` (how an
out-of-range number parses), `scripts/proof-runs.mjs` (`twinsOf`, `twinOverlay`), `scripts/proof-change.mjs`
(`criterionId`), `scripts/twins-lint.mjs`, and the suites `tests/acceptance/2142/`, `1994/`, `2044/`, `1729/` and
`1997-redraft-ac4-b/` for the house form. No branch, PR or commit after the base was read.

## Criteria to tests

Each criterion's ID is `#4389.<first 8 hex digits of the SHA-256 of its "- [ ]" text, trimmed, white space
collapsed>`, as `criterionId` in `scripts/proof-change.mjs` works it out. Each test's failure message starts with
its criterion's ID.

| Criterion | File, test | Surface | Checks |
|---|---|---|---|
| 1 `#4389.a184db72` | `finite.rs`, `nan_or_infinity_in_position_normal_texcoord_or_tangent_is_refused_naming_its_accessor` | `gltf::mesh(bytes, &0)` | A .glb triangle with POSITION (accessor 0), NORMAL (1), TEXCOORD_0 (2), TANGENT (3), all f32, and u16 indices (4). The clean file loads with 3 of each and no non-finite number. Then, for each attribute in turn, the last number of row 2 is set to NaN or +Infinity: each of the 8 files is refused, the fault naming `accessor <k>` |
| 1, sparse | `finite.rs`, `nan_or_infinity_in_a_sparse_override_is_refused_naming_its_accessor` | the same | Each attribute's buffer view is clean, and a sparse block of one u8 index (2) holds the poisoned row: each of the 8 files is refused naming that accessor |
| 2 `#4389.09583b18` | `indices.rs`, `float_or_short_primitive_indices_are_refused_by_mesh_naming_the_accessor` | `gltf::mesh` | A triangle with u16 (5123) indices loads. With the indices accessor (1) at componentType 5126 (FLOAT, 0.0, 1.0, 2.0) and at 5122 (SHORT, 0, 1, 2), each is refused, the fault naming `accessor 1` |
| 2, the other reader | `indices.rs`, `float_or_short_primitive_indices_are_refused_by_primitives_naming_the_accessor` | `gltf::primitives` | The same three files, as the Scope names `gltf::primitives` beside `mesh` |
| 3 `#4389.1f56e526` | `transforms.rs`, `a_node_transform_reaching_nan_or_infinity_is_refused_by_import_naming_the_node` | `gltf::import(bytes, "fixture", 0, &\|_\| None)` | Node 0 lists node 1, which has the mesh. At translation `[1, 2, 3]` the file imports with finite world matrices. At rotation `[1e200, 0, 0, 1]` (the matrix reaches −Infinity) and that rotation at scale `[1, 0, 1]` (it reaches NaN), each file is refused, the fault naming `node 1` |
| 3, the other reader | `transforms.rs`, `a_node_transform_reaching_nan_or_infinity_is_refused_by_rig_naming_the_node` | `gltf::rig(bytes, 0)` | The same three files: the clean one rigs 2 nodes, and the other two are refused naming `node 1` |
| 4 `#4389.44878a96`, the planted readers | every test above | | the twins below |
| 4, identical hashes | `hashes.rs`, `the_khronos_sample_glbs_load_to_the_merge_bases_mesh_hashes` | `gltf::mesh` | `tests/acceptance/1729/fixtures/Box.glb` node 1, `BoxTextured.glb` node 1 and `Duck.glb` node 2 (the Khronos samples, each a node with a mesh under a parent's matrix) load to the hashes pinned in the file, read at the base |

A fault "names" an accessor or a node (`names` in `glb.rs`) when it holds the word (or its plural), then one to three
of the characters space, `/`, `#`, `:`, `=` and `"`, then exactly the index: `in accessor 1`, `accessors/1` and
`"node": 1` name them, and `accessor 12` doesn't name accessor 1. The row is not read, though the Scope names it.

## Readings where the issue leaves a choice (mine)

- **Criterion 3: a NaN can't be in a node's numbers.** JSON has no NaN or Infinity literal, and this crate's
  serde_json (`float_roundtrip`, no `arbitrary_precision`) refuses a number that overflows f64, such as `1e400`, with
  `NumberOutOfRange` (`f64_long_from_parts` and `parse_exponent_overflow` in its `de.rs`), so `split` refuses that
  file as `its JSON chunk` before any node is read. That was read in the source, not run. So every number `local()`
  reads is finite. What can be non-finite is the matrix `local()` makes from finite numbers: a rotation component of
  `1e200` squares to +Infinity, and times a zero scale gives NaN. I read "NaN in a node's translation, rotation,
  scale or matrix" as **the node's transform reaching NaN or Infinity**. A right change has to check the matrix that
  `local()` makes, or the product of the parent and child matrices, and not only the numbers it reads, because a
  check of only the numbers can't be reached. This is the reading most likely to be disputed.
- **Criterion 3's surfaces.** The Scope puts the check in `local()`, which is private. Its public callers are
  `import` (each node's world matrix) and `rig` (each node's local matrix), and both are tested. `primitives` also
  reads node transforms, through a skin's joints in `at_bind_pose`, but that path isn't tested.
- **Criterion 3 names node 1, the child**, the node whose own transform is non-finite, not its parent or the root.
- **Criterion 1's "+Infinity"** is f32 `+inf` in the binary chunk. −Infinity isn't tested, because the criterion
  names `+Infinity`. The sparse case uses one sparse block per attribute, and its index is u8.
- **Criterion 2: "refused naming the accessor"** is read as the index accessor (1), in `mesh` and `primitives` both.
  The SHORT file's values are 0, 1 and 2, which are valid as unsigned, so its refusal can only come from the
  componentType check.
- **"All existing glTF fixtures load with identical mesh hashes".** The base has no mesh hash for `gltf::mesh`. The
  hash here is SHA-256 over the f64 bits of the mesh's positions, normals, uv0, uv1 and tangents, then its indices,
  faces and parts, each list with its length first (`mesh_hash` in `hashes.rs`). The three committed Khronos .glb
  files stand for the existing fixtures. The crate's own glTF unit tests and the other suites are the existing
  suites the Proof line names, and they belong to the change's run, not to this folder.

## The wrong programs the criteria name

| Criterion | Wrong program | Which program it is | Where the suite holds it |
|---|---|---|---|
| 1 | loads NaN and +Infinity into the Mesh | **the merge base**, and the twin `lets-non-finite-through` | base run: all 16 files load |
| 2 | casts FLOAT and SHORT indices with `as u32` | **the merge base**, and the twin `lets-signed-or-float-indices-through` | base run: both load as `[0, 1, 2]` |
| 3 | imports and rigs a non-finite node matrix | **the merge base** | base run: 6 non-finite numbers in the world matrix, 2 in the local one |
| 4 | a `gltf.rs` that skips the `.is_finite()` check | the twin `lets-non-finite-through` | `finite.rs` |
| 4 | a `gltf.rs` that skips the unsigned-index componentType check | the twin `lets-signed-or-float-indices-through` | `indices.rs` |
| 4 | a change that alters what valid files load to | the twin `normals-left-unnormalized` | `hashes.rs`, which passes at the base |

## Twins (`twins.json`)

Each twin is its wrong lines in `twins/<twin>/lines.json` over `crates/deep-canvas-scene3d/src/gltf.rs`. A twin
replaces no test file and adds no comment.

| Twin | Its `find` line at the base | The wrong program |
|---|---|---|
| `lets-non-finite-through` | line 190, in `numbers_in`'s `rows`: `accessor_rows(at, view, &data, count, width, component, size, normalized).map_err(\|fault\| {` | `rows` calls a nested `unchecked`, a copy of the base's `accessor_rows` with no `.is_finite()` check, in place of `accessor_rows` (kept as `let _ = accessor_rows;` so nothing is unused). Every float, the sparse values included, reaches the Mesh as decoded |
| `lets-signed-or-float-indices-through` | line 87, the end of `split`: `Ok((json.ok_or_else(\|\| bad("no JSON chunk"))?, bin))` | Before any reader sees the document, each primitive's `indices` accessor of componentType 5120, 5122 or 5126 is decoded and cast `as u32` (the base's cast), then appended to the binary chunk as a new 5125 buffer view, and the accessor is replaced by one over that view. The componentType check sees UNSIGNED_INT and passes the file |
| `normals-left-unnormalized` | line 360, in `mesh`: `                .map(\|r\| unit([r[0], r[1], r[2]]))` | A file's own normals reach the Mesh without `unit`. Duck.glb's normals are not exactly unit length in f32, so its hash changes |

These `find` lines were chosen because a right change has no reason to touch them. The Scope puts the finite check
inside `accessor_rows` and the index check in `mesh`, `primitives` and the sparse read, after `split`. `mesh`'s
normal line stays as it is. Each `find` matches the base's file at exactly one place.

**When a twin's lines no longer match** the change's `gltf.rs` at exactly one place, the wrong program stays what
the table says. Make the same change in the change's own file and replace the twin with it, in the same form and at
the same path:

- for `lets-non-finite-through`, the float decoding that every accessor read goes through, with its finite check
  taken out;
- for `lets-signed-or-float-indices-through`, the indices accessor handed to the check as unsigned, with its values
  cast as the base casts them;
- for `normals-left-unnormalized`, `mesh`'s file normals left unnormalized.

The tests stay as they are.

All three twins were laid over the base in this job's worktree, built with no warning and run, and `gltf.rs` was then
restored (`BASE-FAILURE.txt`). `normals-left-unnormalized` fails `hashes.rs`, naming Duck.glb. The other two can only
be shown to fail over the change: at the base they fail as the base does, since the base has neither check. The base
file with each twin laid passes `rustfmt --check`.

## Run them

**The implementer adds these entries** to `crates/deep-canvas-scene3d/Cargo.toml`, since this job writes only here:

```toml
# Issue #4389: the acceptance tests, written blind in tests/acceptance/4389 (README there).
[[test]]
name = "acceptance_4389_finite"
path = "../../tests/acceptance/4389/finite.rs"

[[test]]
name = "acceptance_4389_indices"
path = "../../tests/acceptance/4389/indices.rs"

[[test]]
name = "acceptance_4389_transforms"
path = "../../tests/acceptance/4389/transforms.rs"

[[test]]
name = "acceptance_4389_hashes"
path = "../../tests/acceptance/4389/hashes.rs"
```

```sh
export PATH="$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH"
DEEP_LEASE_WAIT=90 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease \
  cargo test --locked -p deep-scene3d-render --no-fail-fast \
  --test acceptance_4389_finite --test acceptance_4389_indices \
  --test acceptance_4389_transforms --test acceptance_4389_hashes
```

`glb.rs` is no target. Each test file includes it as `mod glb;` to build its .glb fixtures in memory (a JSON chunk
and one binary chunk, each view padded to 4 bytes), so no fixture is committed. Nothing needs the GPU, a timing or
`--test-threads=1`. `lane.json` says the folder runs alone. It holds no vitest file.

## What is not asserted

- Scope items no criterion names: `normalized: false` on index accessors, a sparse block's own index componentType,
  non-finite `inverseBindMatrices`, TEXCOORD_1, `uv_sets`, `import`'s attribute reads, the lod index accessors, and
  the row in a non-finite fault.
- −Infinity, and the index types 5120 (BYTE) and 5121/5125 beyond the one u16 file that loads.
- A world matrix that reaches a non-finite number only through a parent × child product, and `primitives`' skin
  path.
- The crate's existing glTF suites and other fixtures, which belong to the change's run.

## The base run

`BASE-FAILURE.txt` holds the run at `f21ed9e08` on 2026-12-03. `finite.rs`, `indices.rs` and `transforms.rs` fail at
their assertions, as the criteria say the base does. `hashes.rs` passes. After that come the three twin runs.
