# Acceptance test for #3527, criterion 1 (`#3527.03722d52`), blind redraft

A blind redraft of the criterion "A fixture `.glb` of two nodes that list each other as children, read by `rig`, is
refused at `params/sha256` inside the test's deadline. On the merge base the call does not return, and the test fails
at its deadline, naming the call". It was written from issue #3527, the design sections
`node scripts/design-section.mjs --issue 3527` prints (Instance `instance@1`: logic columns; Asset: meshes; Liveness
and recovery), the Dogfooding section of `docs/technical-design.md`, AGENTS.md and base `16ebe63b5`. No
implementation, branch, PR or earlier draft was seen. The implementing agent doesn't edit these files (AGENTS.md,
Proof). A dispute goes to a blind redraft of this job (design: Dogfooding).

What was read at the base: `crates/deep-canvas-scene3d/src/gltf.rs` (`bad`, `split`, `local`, `listed`, `rig`,
`import`, `world`), `geom.rs` (`Mesh`), the crate's `Cargo.toml`, `scripts/proof-change.mjs` (`criterionId`),
`scripts/proof-runs.mjs` (`twinOverlay`), and `tests/acceptance/4389/` and `1997-redraft-ac4-b/` for the house form.

## Criteria to tests

The criterion's ID is `#3527.<first 8 hex digits of the SHA-256 of its "- [ ]" text, trimmed, white space
collapsed>`, as `criterionId` in `scripts/proof-change.mjs` works it out. The test's failure message starts with it.

| Criterion | File, test | Surface | Checks |
|---|---|---|---|
| 1 `#3527.03722d52` | `two_node_loop.rs`, `rig_refuses_two_nodes_that_list_each_other_as_children_at_params_sha256_inside_its_deadline` | `deep_canvas_scene3d::gltf::rig(bytes, 0)`, on a spawned thread, waited on with `recv_timeout` for 5 s | A GLB built in memory: scene 0 lists node 0 (`first`), which lists node 1 (`second`). With `second` listing no children, `rig` reads `["first", "second"]` (the control: the fixture builder makes a file `rig` reads). With `second` listing node 0, `rig` returns an error that starts with `params/sha256:`. Past the deadline the test fails with `#3527.03722d52: gltf::rig(<the two-node loop>, 0) did not return within 5 s` |

## Readings chosen

- **"Refused at `params/sha256`"** is a fault (`gltf::Fault`) that starts with `params/sha256:`, the prefix `bad`
  gives every file-level refusal. The text after it is not read here: the Scope's "says a node is reached twice" is
  no part of this criterion.
- **The control.** `split` refuses a malformed GLB at `params/sha256` too, so a refusal alone could come from a bad
  fixture. The same file without the back edge must rig to both names first.
- **The deadline** is 5 s, far above the microseconds a two-node read takes, and short enough for the suite. On a
  timeout the reading thread is left spinning; the test binary ends it when it exits (`lane.json`: alone).
- **The fixture** is built in memory (a JSON chunk only, no binary chunk), so nothing is committed.

## Twin

`twins/rig-forgets-the-nodes-it-took/lines.json` edits `crates/deep-canvas-scene3d/src/gltf.rs`: `rig` checks each
node's children against a fresh, empty set (`&mut BTreeSet::new()`) in place of the set of nodes it has reached, so
nothing in its walk remembers a node it took. That is the program the issue describes: each pop pushes the other
node, `out` stays at two names, and its stop at 4,096 never fires. `twins.json` maps `#3527.03722d52` to it. Its
`find` is the two lines of `rig`'s children loop (`import`'s loop differs: it adds `.into_iter().rev()`), so it
matches the base at exactly one place.

**When its lines no longer match** the change's `gltf.rs` at exactly one place, the wrong program stays what this
says: `rig` with no memory of the nodes it took. Make that change in the change's own `rig`, in the same form and at
the same path. The test stays as it is.

## At base

At `16ebe63b5` the test **passes**: `rig` already threads one `reached` set through `listed`, which refuses a node
reached twice (`node_two_parents`) at `params/sha256`. So the base is not the wrong program the criterion names; the
issue was read on `5a81b58de`, before that walk. The twin stands in for it: laid over the base, the call does not
return and the test fails at its 5 s deadline, naming `gltf::rig`. Both runs are in `BASE-FAILURE.txt`.

## Running

`crates/deep-canvas-scene3d/Cargo.toml` holds its `[[test]]` entry, `acceptance_3527_redraft_ac1_two_node_loop`,
under the comment "Issue #3527 redraft".

```sh
cargo test -p deep-canvas-scene3d --test acceptance_3527_redraft_ac1_two_node_loop
```

It uses only crates the package already depends on (`deep-canvas-scene3d`, `serde_json`).
