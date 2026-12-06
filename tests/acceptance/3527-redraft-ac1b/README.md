# Acceptance test for #3527, criterion 1 (`#3527.03722d52`), redraft b

A blind redraft of criterion 1: "A fixture `.glb` of two nodes that list each other as children, read by `rig`, is
refused at `params/sha256` inside the test's deadline. On the merge base the call does not return, and the test fails
at its deadline, naming the call". It was written from issue #3527, the design sections
`node scripts/design-section.mjs --issue 3527` prints (Instance `instance@1`: logic columns; Asset: meshes; Liveness
and recovery), the Dogfooding section of `docs/technical-design.md`, AGENTS.md and base `16ebe63b5`. No
implementation, branch, PR or later commit was seen. The implementing agent doesn't edit these files; a dispute goes
to a blind redraft of this job (design: Dogfooding).

What was read at the base: `crates/deep-canvas-scene3d/src/gltf.rs` (`bad`, `split`, `local`, `listed`, `rig`),
`crates/deep-canvas-scene3d/Cargo.toml`, `scripts/proof-change.mjs` (`criterionId`), `scripts/proof-runs.mjs`
(`twinOverlay`), and the suites `tests/acceptance/4389/` and `1997-redraft-ac4-b/` for the house form.

## Criterion to test

The criterion's ID is `#3527.` and the first 8 hex digits of the SHA-256 of its `- [ ]` text, trimmed, white space
collapsed, as `criterionId` works it out. Each failure message starts with it.

| Criterion | File, test | Surface | Checks |
|---|---|---|---|
| 1 `#3527.03722d52` | `two_node_loop.rs`, `rig_refuses_a_glb_whose_two_nodes_list_each_other_as_children_at_params_sha256_inside_its_deadline` | `deep_canvas_scene3d::gltf::rig(bytes, 0)` on a spawned thread, read with `recv_timeout(5 s)` | A GLB (JSON chunk only, scene 0's root node 0) whose nodes `a` and `b` list each other as children is refused with a fault starting `params/sha256`. If the call doesn't return in 5 s, the test fails naming it: `gltf::rig on the two-node loop a -> b -> a, scene 0, did not return within 5 s`. First, the same two nodes as a tree (`a` lists `b`, `b` lists nothing) must read as a rig of 2 nodes inside the same deadline, so a reader that refuses every file doesn't pass |

## Readings chosen

- **The fixture.** Built in the test as GLB bytes, about 150 bytes, with no binary chunk: `rig` reads only nodes and
  scenes. The issue names no fixture file, so none is kept on disk.
- **The deadline.** 5 s, "a few seconds": `rig` on two nodes returns in microseconds. A thread that never returns is
  left running; the test binary exits when its tests end.
- **"Refused at `params/sha256`".** The fault starts with `params/sha256`. Its wording past that (the Scope's "says a
  node is reached twice") is not read: the criterion doesn't name it.

## Twin

`twins/rig-forgets-taken-nodes/lines.json` finds only the line `pub fn rig(bytes: &[u8], scene: usize) -> Result<Rig, Fault> {`
in `crates/deep-canvas-scene3d/src/gltf.rs` and puts a whole planted `pub fn rig` in its place, followed by
`#[allow(dead_code)]` and `fn rig_unplanted(…) {`, so whatever body the change gave `rig` stays in the file unused.
The planted `rig` walks the scene with a stack, as the issue describes main at `5a81b58de`: it never remembers a node
it has taken, and its only stop is the name map past 4,096 entries, which two names never reach. It uses only `split`,
`local`, `bad`, `Rig`, `Fault`, `BTreeMap` and `Value`, which the base has. On the loop the call never returns, so
the test fails at its deadline naming the call (`BASE-FAILURE.txt`). If the `find` line no longer matches, the twin
reads as stale, never as a pass. `twins.json` maps `#3527.03722d52` to it. Laid over the base's file it builds with
no warnings and passes `rustfmt --check`.

## At base

The test passes at base: base `rig` already keeps a set of reached nodes (`listed`) and refuses node 0 reached a second
time with `params/sha256: node_two_parents: node 0 is reached twice`. So the twin is the proof that the test fails on a
reader that loops. Both runs are in `BASE-FAILURE.txt`.

## Running

`crates/deep-canvas-scene3d/Cargo.toml` holds the entry, under a comment naming "Issue #3527 redraft b":

```toml
[[test]]
name = "acceptance_3527_redraft_ac1b_two_node_loop"
path = "../../tests/acceptance/3527-redraft-ac1b/two_node_loop.rs"
```

```sh
cargo test -p deep-canvas-scene3d --test acceptance_3527_redraft_ac1b_two_node_loop
```

It uses only `deep-canvas-scene3d` and `serde_json`, which the crate already depends on.
