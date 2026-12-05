# Acceptance test for #3527, criterion 6 (`#3527.8bb95c4d`), blind redraft

A blind redraft of the criterion "Every `.glb` fixture on main gives the rig, the meshes and the import it gives on the
merge base, compared by hash". It was written from issue #3527, the design sections
`node scripts/design-section.mjs --issue 3527` prints (Instance `instance@1`: logic columns; Asset: meshes; Liveness
and recovery), the Dogfooding section of `docs/technical-design.md`, AGENTS.md and base `16ebe63b5`. No
implementation, branch, PR or earlier draft was seen. The implementing agent doesn't edit these files (AGENTS.md,
Proof). A dispute goes to a blind redraft of this job (design: Dogfooding).

What was read at the base: `crates/deep-canvas-scene3d/src/gltf.rs` (`split`, `node_of`, `mesh`, `world`, `local`,
`listed`, `rig`, `import`, `primitive`, the `Imported`, `Node` and `Primitive` structs), `geom.rs` (`Mesh`), the
crate's `Cargo.toml`, `scripts/proof-change.mjs` (`criterionId`), `scripts/proof-runs.mjs` (`twinOverlay`), the node
lists of every tracked `.glb`, and `tests/acceptance/4389/` and `1997-redraft-ac4-b/` for the house form.

## Criteria to tests

The criterion's ID is `#3527.<first 8 hex digits of the SHA-256 of its "- [ ]" text, trimmed, white space
collapsed>`, as `criterionId` in `scripts/proof-change.mjs` works it out. The test's failure message starts with it.

| Criterion | File, test | Surface | Checks |
|---|---|---|---|
| 6 `#3527.8bb95c4d` | `glb_fixture_hashes.rs`, `every_glb_fixture_gives_the_merge_bases_rig_meshes_and_import_by_hash` | `gltf::rig(bytes, 0)`, `gltf::mesh(bytes, &<node index>)` for every node, `gltf::import(bytes, "fixture", 0, &\|_\| None)` | For each of the 8 files `git ls-files '*.glb'` lists at the base, three SHA-256 hashes equal the ones pinned in the file, read at the base. A failure names the fixture, the call, its hash and the base's |

The 8 fixtures: `packages/jobs/asset-tools/fixtures/{block,l-shape,slot,small,walker}.glb` and
`tests/acceptance/1729/fixtures/{Box,BoxTextured,Duck}.glb`.

## Readings chosen

- **"Every `.glb` fixture on main"** is the list `git ls-files '*.glb'` gives at the base, pinned in the test. A
  fixture the change adds has no merge-base reading to compare with.
- **The hashes.** Each is SHA-256 over a byte stream in which every list and string carries its length first, and
  every number its f64 bits:
  - the rig: each entry in name order, its name, its parent's name (`<root>` for none) and its local matrix;
  - the meshes: for each node index in the file's `nodes`, the node's `Mesh` (positions, normals, uv0, uv1,
    tangents, indices, faces, parts), or `refused` and the fault where `mesh` refuses it (a node with no mesh);
  - the import: each node (index, name, world matrix, each primitive's `Mesh` and material), each light (world
    matrix, JSON), each material (name and params as JSON text), each image (hash, length), `dropped` and
    `dropped_primitives`.
  A call that refuses the file hashes `refused` and its fault, so a refusal is compared too.
- **What the fixtures hold.** `small.glb` and `walker.glb` are 15-node joint trees three levels deep with no mesh on
  any node, so their import is empty and their meshes are all refusals; they bear the rig's weight. Box, BoxTextured
  and Duck are a parent matrix over a mesh node. block, l-shape and slot are one mesh node each.

## Twin

`twins/parent-is-the-node-taken-before/lines.json` edits `crates/deep-canvas-scene3d/src/gltf.rs`: `rig`'s walk
records as each node's parent the node it took just before (`came_from`), not the node that lists it. A walk that
remembers only where it came from is a plausible wrong rewrite of `rig`'s loop for this issue. On a chain it reads
the same; on a node with two or more children it reads wrong, since the stack's next pop after a finished branch is a
sibling's child. `twins.json` maps `#3527.8bb95c4d` to it. Its `find` is `rig`'s
`    while let Some((i, parent)) = stack.pop() {`, which matches the base at exactly one place (`import`'s loop pops a
triple).

Laid over the base, the test fails naming `small.glb`, `walker.glb` and `Duck.glb` (whose root lists two children),
each for `gltf::rig` (`BASE-FAILURE.txt`).

**When its lines no longer match** the change's `gltf.rs` at exactly one place, the wrong program stays what this
says: `rig` recording the node taken before as each node's parent. Make that change in the change's own `rig`, in
the same form and at the same path. The test stays as it is.

## At base

At `16ebe63b5` the test passes: the hashes were read there. The base is not a wrong program for this criterion
(it is the reference), so the twin is the only proof that the test fails first.

## Running

`crates/deep-canvas-scene3d/Cargo.toml` holds its `[[test]]` entry, `acceptance_3527_redraft_ac6_glb_fixture_hashes`,
under the comment "Issue #3527 redraft".

```sh
cargo test -p deep-canvas-scene3d --test acceptance_3527_redraft_ac6_glb_fixture_hashes
```

It uses only crates the package already depends on (`deep-canvas`, `deep-canvas-scene3d`, `serde_json`).
