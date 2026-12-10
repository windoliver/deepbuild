# Acceptance tests for #3527: a .glb whose nodes loop is refused wherever its nodes are read

Written from issue #3527 (its opening, Scope, seven acceptance criteria and Proof line), the three design sections it
links (canvas primitives: Instance `instance@1`: logic columns; Asset: meshes; Liveness and recovery, printed by
`node scripts/design-section.mjs --issue 3527`) and base commit `16ebe63b5` (origin/main), by a job that never saw an
implementation. The implementing agent doesn't edit these files (AGENTS.md, Proof). A dispute goes to a blind redraft
of this job (design: Dogfooding).

What was read at the base: `crates/deep-canvas-scene3d/src/gltf.rs` (`bad`, `node_of`, `mesh`, `world`,
`at_bind_pose`, `primitives`, `code`, `listed`, `rig`, `import`), `slots.rs` (`parts`, `fed`, `rig_of`, `place`,
`reading`, its unit tests), `scene.rs` (`Refused`, `evaluate_with`, the prototype and instancer passes),
`scene/scattered.rs` (`asset_mesh`, `asset_scene`), `scene/tests.rs`, `deep-canvas/src/columns.rs` (array types),
`scripts/proof-change.mjs` (`criterionId`), `scripts/proof-runs.mjs` (`twinOverlay`), `scripts/comment-ratchet.mjs`,
and `tests/acceptance/4389/` for the house form. No branch, PR or commit after the base was read.

## Criteria to tests

Each criterion's ID is `#3527.<first 8 hex digits of the SHA-256 of its "- [ ]" text, trimmed, white space
collapsed>`, as `criterionId` in `scripts/proof-change.mjs` works it out. Each test's failure message starts with
its criterion's ID.

| Criterion | File, test | Surface | Checks |
|---|---|---|---|
| 1 `#3527.03722d52` | `rig.rs`, `two_nodes_that_list_each_other_are_refused_by_rig_at_params_sha256` | `gltf::rig(bytes, 0)` | Node 0 (`hull`, with the mesh, the scene's root) lists node 1 (`turret`), which lists node 0. Within a 5 s deadline the call is refused with a fault that starts `params/sha256` and says `reached twice` |
| 2 `#3527.3560efcd` | `rig.rs`, `a_self_loop_a_three_node_loop_and_a_node_under_two_parents_are_refused_by_rig` | `gltf::rig` | One node that lists itself; three nodes 0→1→2→0; node 2 under nodes 0 and 1. Each, in that order, is refused the same way within its own 5 s deadline; a timeout names the fixture |
| 3 `#3527.498febc0` | `document.rs`, `an_instancer_posing_a_part_of_a_looped_mesh_asset_is_refused_naming_the_prototypes_asset` | `scene::evaluate_with` | A fed `instance@1` (`units`, one live slot) of `mesh.asset@1` `tank` (`node: 0`) poses part `turret` from a logic array. On a tree file (`hull` → `turret`) the document draws `units#0…`; on the two-node loop it is refused (so nothing is drawn) at a path starting `items/tank/params/sha256`, within 5 s |
| 4 `#3527.ebdf23b5` | `rig.rs`, `five_thousand_nodes_sharing_one_name_are_refused_as_a_tree_past_4096_nodes` | `gltf::rig` | Node 0 lists nodes 1 to 4,999; all 5,000 are named `part`. Refused with a fault that starts `params/sha256` and holds `4,096`; taken, it fails naming the count of names it read |
| 5 `#3527.e05e447c` | `skin.rs`, `primitives_of_a_skinned_node_whose_two_joints_list_each_other_are_refused_at_params_sha256` | `gltf::primitives(bytes, "body")` | Node `body` has the mesh and skin 0, whose joints `hip` and `knee` list each other. Refused with a fault starting `params/sha256`; returning primitives fails naming node `body` |
| 6 `#3527.8bb95c4d` | `hashes.rs`, `every_glb_fixture_gives_the_merge_bases_rig_meshes_and_import` | `gltf::rig`, `gltf::mesh`, `gltf::import` | Every `.glb` tracked on the base (`git ls-files '*.glb'`: five under `packages/jobs/asset-tools/fixtures/`, three under `tests/acceptance/1729/fixtures/`) gives the rig, each node's mesh and the import whose hashes are pinned in the file, read at the base |
| 7 `#3527.83e4d297` | not covered | | See below |

"Refused the same way" (criterion 2) is read as the Scope's wording for criterion 1: at `params/sha256`, saying a
node is reached twice (`reached twice` in the fault, as the base's `listed` words it for a node under two parents).

## Readings where the issue leaves a choice (mine)

- **The base is not the issue's base.** The issue was read at `5a81b58de`. At `16ebe63b5`, `rig` and `import` already
  walk with `listed`, which refuses a node reached twice with `params/sha256: node_two_parents: node <n> is reached
  twice` (#2044). So criteria 1 and 2 already pass at this base, and criterion 3's evaluation returns. What the base
  still lacks: `rig`'s stop counts names (criterion 4), `world` gives up after 1,024 parents and `primitives` answers
  (criterion 5), and `rig_of` drops `rig`'s fault with `.ok()`, so a looped prototype reads as a missing part,
  `ref_unresolved` at `items/units/params/parts/turret`, not naming the prototype's asset (criterion 3). The tests
  hold the criteria's values; the base's own failures are in `BASE-FAILURE.txt`.
- **Criterion 3's prototype names one node (`node: 0`).** With `node: {scene: 0}` the prototype is read by `import`,
  which refuses the loop at `items/tank/params/sha256` already, before any instancer reads it. With one node, `mesh`
  reads it with no walk, and only the part poses' `rig` meets the loop, the path the issue names (`rig_of` from
  `place`). "Naming the prototype's asset" is read as a path starting `items/tank/params/sha256`. The tree file
  control proves the document is one that draws.
- **Criterion 4's "refused as a tree past 4,096 nodes"** is read as a fault at `params/sha256` holding `4,096`.
- **Criterion 5 reads only the path**, as its text says; the fault's words are not read.
- **Criterion 6's hashes.** No reading gives a hash at the base, so each is SHA-256 of a text: the rig's `Debug`
  (a `BTreeMap` of name → parent, local matrix); one line per node of the file, `<n> <mesh hash>` or
  `<n> refused <fault>`, the mesh hash as `mesh_hash` in 4389's `hashes.rs` (positions, normals, uv0, uv1, tangents,
  indices, faces, parts); and the import's nodes (index, name, world matrix, each primitive's mesh hash and
  material), lights, materials, images (hash and length) and dropped lists. A refusal is hashed as its fault, so a
  file the base refuses must be refused the same way.
- **The deadline is 5 s** (`within` in `glb.rs`): the call runs on a spawned thread and a timeout fails naming the
  call and the fixture. A call that never returns keeps its thread spinning until the test binary exits.

## Criterion 7: not covered by this suite

"`rig` on the largest `.glb` fixture takes no longer, on the reference Mac in the local preflight, compared with the
merge base" is a budget. This job found no budget mechanism for a Rust integration test of this crate that compares
the change with the merge base, so no timed test is written here, and criterion 7 stays open for the preflight's own
budget lane or a hand run.

## The wrong programs the criteria name

| Criterion | Wrong program | Which program it is | Where the suite holds it |
|---|---|---|---|
| 1 | `rig` that never returns on a two-node loop | the issue's base; at `16ebe63b5` the base refuses it | `rig.rs` |
| 2 | a `rig` that remembers only the node it came from | the twin `rig-remembers-only-where-it-came-from` | `rig.rs`: it refuses the self-loop, then hangs on the three-node loop and fails at the deadline naming it |
| 3 | an evaluation that hangs, or reads the looped prototype as a missing part | **the merge base** (`ref_unresolved` at `items/units/params/parts/turret`) | `document.rs` |
| 4 | a walk that counts names | **the merge base**, and the twin `rig-counts-names` | `rig.rs`: it takes the file, a rig of 1 name |
| 5 | `world` that gives up after 1,024 parents | **the merge base** | `skin.rs`: it returns body's primitives |
| 6 | a change that alters what tree files read to | none planted | `hashes.rs`, which passes at the base |

## Twins (`twins.json`)

Each twin is its wrong lines in `twins/<twin>/lines.json` over `crates/deep-canvas-scene3d/src/gltf.rs`. Both find
the one line `pub fn rig(bytes: &[u8], scene: usize) -> Result<Rig, Fault> {` and replace it with a whole wrong
`rig`, followed by `#[allow(dead_code)]` and `fn rig_unplanted(bytes: &[u8], scene: usize) -> Result<Rig, Fault> {`,
so the change's own `rig` body stays in the file, unused, under another name. Only that signature line has to match.

| Twin | The wrong `rig` |
|---|---|
| `rig-remembers-only-where-it-came-from` | The base's walk with no `reached` set: each stack entry carries the node it came from, and a child is refused as reached twice only when it is that node or the node itself. Its stop is the base's, `out.len() > 4096`, which a loop of three names never passes |
| `rig-counts-names` | The base's `rig`, lines 999 to 1030, word for word: each node taken once by `listed`, its stop on `out.len()`, the count of names |

**When a twin's line no longer matches** the change's `gltf.rs` at exactly one place (the change renamed or
re-typed `rig`), make the same wrong `rig` in the change's own file and replace the twin with it, in the same form
and at the same path. The tests stay as they are.

Both twins were laid over the base in this job's worktree, built and run, and `gltf.rs` was then restored
(`BASE-FAILURE.txt`). `rig-remembers-only-where-it-came-from` passes the two-node loop and fails the second test
at its deadline, naming the three-node loop (its stop on names also takes the 5,000-name file). `rig-counts-names`
fails only the 5,000-name test, as the base does. Each base file with a twin laid passes `rustfmt --check`.

## Run them

The entries are in `crates/deep-canvas-scene3d/Cargo.toml` under "Issue #3527".

```sh
export PATH="$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH"
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 cargo test -p deep-canvas-scene3d --no-fail-fast \
  --test acceptance_3527_rig --test acceptance_3527_document \
  --test acceptance_3527_skin --test acceptance_3527_hashes
```

`glb.rs` is no target. Each test file but `hashes.rs` includes it as `mod glb;` to build its .glb fixtures in memory
(a JSON chunk with one triangle mesh, and one binary chunk), so no fixture is committed. Nothing needs the GPU or
`--test-threads=1`. `lane.json` says the folder runs alone. It holds no vitest file.

## What is not asserted

- `import` on a looped file and its depth-64 stop (Scope, no criterion), and `reading`'s path to `rig`.
- Two nodes sharing a name, and the probe (out of scope in the issue).
- Criterion 7, above.

## The base run

`BASE-FAILURE.txt` holds the run at `16ebe63b5` and the two twin runs.
