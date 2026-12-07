# Acceptance test for #4235, criterion 6 (part): a world with no acceleration output bakes the merge base's bytes

Written first, blind (fifth redraft), from issue #4235 as saved for this job, the design and base commit
`0590d3c01` (`0590d3c01b19b5c1234f5aa3fb9c933498ec9903`), by a job that never saw an implementation, a diff of one,
or any other worktree, branch or pull request. The implementing agent doesn't edit these files (AGENTS.md, Proof); a
dispute goes to a blind redraft of this job (design: Dogfooding).

It covers one part of criterion 6: "A world with no such output gives bake bytes equal to the merge base's", where
"such output" is one reading `acceleration` or `acceleration_size`. The criterion's refusals and its seek are not
here.

## What was read

- The issue (its Scope, criteria and its **Runs on:** line, "Any machine the reference backend builds on").
- `docs/technical-design.md`: The physics module, Bake and golden.
- At the base: `crates/deep-physics-rapier/src/runner.rs` (`Run::new`, `Run::answer`'s `bake` call, `bake`,
  `record`, `key`, `keep`, `stored`), `runner/dims.rs` (`build_of`), `src/lib.rs` (`build`),
  `crates/deep-physics-rapier/build.rs` (what the target triple, rustc, pins and carried vendor digests are),
  `crates/deep-canvas-physics/src/bake.rs` (`Build`, `key`), `doc.rs` (a body's fields),
  `crates/deep-physics-rapier/src/channels.rs`'s #2248 test and `tests/acceptance/2248/README.md` (a `speed`
  output with `sample`/`average`), `tests/acceptance/4401` (a Rust suite's wiring, README and `lane.json`),
  `rust-toolchain.toml` (rustc pinned to 1.99.1).

## The surface

`deep_physics_rapier::runner::Run::new(None)` answering `{"call": "bake", "world": …, "steps": 240,
"frame_rate": "60/1", "store": <dir>}`. The base keeps that bake's record as `<store>/<key>.json` (`keep`), the key
being the reply's `key`. The test reads that file's bytes whole and compares their sha256 with the merge base's.
`deep_physics_rapier::build()` (public) names the machine.

## The world

A 1 kg dynamic ball (sphere r 0.1 m) at 10 m, gravity (0, −9.81, 0), 120 Hz with 4 substeps, no floor, no damping,
sleep off. Its outputs are `fall` (`read: velocity`) and `pace` (`read: speed`, `sample: 12`, `average: 12`); none
reads `acceleration` or `acceleration_size`, which the test asserts first. Baked 240 steps at frame rate 60/1.

## The fixture, and why it is shaped so

`merge-base-bytes.json` holds `merge_base` (the commit) and `sha256`, a map from a **machine** to the sha256 of the
stored record's bytes the merge base bakes there. A machine is `"<target triple> <rustc -V>"`, read from
`deep_physics_rapier::build()`.

Why per machine: the stored record starts with the bake key, and the base's key (`bake::key`) binds the target
triple and rustc (build.rs), and its step hashes and checkpoints are Rapier's own float bytes, which the design trusts
across machines only through a golden. So one record's bytes are not the same on every machine the **Runs on:** line
names, and one recorded hash would fail a right program on any machine but the one that recorded it. Naming the
entry by triple and rustc keeps the comparison the whole record's bytes on each machine, unweakened. What else the key
binds (the world, rate, steps, Rapier and its pins, the vendored sources' digests) is not part of the name: a change
to any of them changes the bytes and fails here, as it should, since the criterion asks for the merge base's bytes.

A machine with no entry fails with `BLOCKED: no merge-base value recorded for machine …`, never a pass.

## Recording a value for another machine

On that machine, check out the merge base `0590d3c01`, add this folder and the wiring file
`crates/deep-physics-rapier/tests/acceptance_4235_redraft5.rs`, run the command below, and add the printed
`fixture entry:` as a key of `sha256` with the printed `bake record sha256:` as its value. Run it again at the merge
base to see it pass, then at the change.

## Run it

```sh
PATH=/usr/local/bin:$HOME/.cargo/bin:/usr/bin:/bin:/usr/sbin \
  rtk proxy cargo test --locked -p deep-physics-rapier --test acceptance_4235_redraft5 -- --nocapture --test-threads 1
```

The folder runs alone (`lane.json`: its own cargo test binary). `BASE-RUN.txt` is the run at the merge base on the
machine that recorded the first entry.
