# #4235 criterion 6, bytes part: a world with no acceleration output bakes the merge base's bytes

A blind redraft of one part of criterion 6 of issue #4235: "A world with no such output gives bake bytes equal to
the merge base's". "Such output" is one reading `acceleration` or `acceleration_size`. The criterion's other parts
(the check's refusals, a seek to 2 s) are not covered here.

## What this job read

Only the issue text, and the base checkout at 0590d3c01b19b5c1234f5aa3fb9c933498ec9903:

- docs/technical-design.md, "The physics module", in particular "Bake and golden": a bake is keyed by the document,
  the input track, and the backend's version and features; a golden records hashes on one machine and checks them
  on another.
- `crates/deep-physics-rapier/src/runner.rs`: `Run::new`, `Run::answer` (`call: bake`), `Run::key`, `Run::record`,
  `keep` (the store writes `<store>/<key>.json`, the record's `to_string()`).
- `crates/deep-canvas-physics/src/bake.rs`: `bake::key` and `Build`.
- `crates/deep-physics-rapier/build.rs` and `src/lib.rs` `build()`: what of the machine enters the key.
- `crates/deep-canvas-physics/src/doc/reads.rs`, `crates/deep-physics-rapier/src/channels.rs`' test and
  `tests/acceptance/2248/README.md`: how a world writes `velocity`, `speed` and `sample`.
- `rust-toolchain.toml` (channel 1.99.1).

## Surface

`deep_physics_rapier::runner::Run::new(None)` and `Run::answer` with
`{"call": "bake", "world": World, "steps": 240, "frame_rate": "60/1", "store": <dir>}` (base). The reply's `key`
names the record; the bytes compared are the whole file `<store>/<key>.json`, by sha256. `deep_physics_rapier::build()`
(base, public) names the machine. Nothing new is asked of the implementer.

## The world

A `physics.world@1` at 120 Hz, 4 substeps, gravity (0, −9.81, 0), seed 4235: one dynamic 1 kg ball, a sphere of
radius 0.1 m at y = 30 m with nothing under it, so it falls freely through the 2 s baked. Its outputs:
`fall` reads `velocity` (every frame) and `pace` reads `speed` with `sample: 12`. No output reads `acceleration`
or `acceleration_size` (the test asserts so).

In `bytes.rs`, `free_fall()` builds this world, and `machine()` gives the name a machine's value is recorded under
(below). The file holds no comments, as the comment lint requires of files under tests/acceptance/; this README
is where its notes are.

## Fixture design, and why

The record a store keeps holds its bake key (`"key": …`), and `bake::key` hashes, besides the documents, the
backend's and pinned crates' versions and features, the vendored crates' source digests, the **target triple** and
**rustc -V** (build.rs). So one sha256 can't be right on every machine the "Runs on:" line names (any machine the
reference backend builds on: at least macOS on aarch64 and Linux): an aarch64-apple-darwin record and an
aarch64-unknown-linux-gnu record differ in their key bytes alone.

`merge-base-bytes.json` therefore holds one value per machine, under the name `"<target> | <rustc -V>"` read from
`deep_physics_rapier::build()`, which is exactly what the key binds of the machine. The comparison is not weakened:
the whole record's bytes are hashed and compared, key included. Everything else the key binds (the world, track,
frame rate, steps, backend pins, features and vendored sources) is the same at the merge base and the change on
one machine unless the change moves it, and then the bytes differ and the test fails, as it should. A machine whose
name has no value fails with a message naming it and the sha256 it got; it never passes.

## Recording a value for another machine

On that machine, check out the merge base 0590d3c01b19b5c1234f5aa3fb9c933498ec9903 with this folder and the wiring
file `crates/deep-physics-rapier/tests/acceptance_4235_redraft4.rs` added, run the command below, and add the
printed `fixture machine` → `bake record sha256` to `machines` in `merge-base-bytes.json`. Its first run there fails
("no merge-base value is recorded"); run it again after recording and it passes. Record only at the merge base,
never from the change.

## Run

```sh
PATH=$HOME/.cargo/bin:/usr/bin:/bin:/usr/sbin \
  cargo test --locked -p deep-physics-rapier --test acceptance_4235_redraft4 -- --nocapture --test-threads 1
```

Wired by `crates/deep-physics-rapier/tests/acceptance_4235_redraft4.rs` (the crate auto-discovers `tests/`).
`BASE-RUN.txt` is the passing run at the base on the machine it names.
