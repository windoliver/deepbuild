# Spike #4242: the probe behind the readings

The readings and what they show are in [`docs/spikes/4242/README.md`](../../docs/spikes/4242/README.md). This
folder holds the program that took them. Run it from the repository's root:

```sh
scripts/lease cargo build --release --manifest-path spikes/4242/Cargo.toml
node scripts/throttle.mjs test --wait 60 -- spikes/4242/target/release/spike-4242 all --worlds docs/spikes/4242/worlds > docs/spikes/4242/raw/probe.json
node scripts/throttle.mjs test --wait 60 -- spikes/4242/target/release/spike-4242 sweep > docs/spikes/4242/raw/rope-sweep.json
node spikes/4242/record.mjs <the main commit the readings ran on>
```

`spike-4242 <part>` writes the worlds to `--worlds` and prints one JSON reply. `part` is one of:

- `pulley`, `gear`, `seek` or `time`, one part each;
- `all`, all four;
- `sweep`, the rope's 126 settings.

The flags `--kg`, `--side`, `--arc`, `--zeta` and `--hz` set the rope.

- **`src/fixture.rs`: the fixture and its readings.**
  - Weights m1 and m2 = 1 kg, spheres of 0.05 m held at their centres, hang 1 m below ground points 2 m up and
    0.5 m apart. They are released at rest at 2:1, 5:1 and 20:1, for 60 steps at 120 Hz and 4 substeps.
  - The gear pair is two discs on hinges joined at -0.5, the first turned by a velocity motor capped at 1 N·m.
  - The readings are the heavy weight's acceleration from a least-squares parabola, the string's stretch against
    its start, and the energy drift as a share of the heavy weight's fall. They are read over the whole run and
    over the steps before either weight touches the peg.
- **`src/worlds.rs`: every way's `physics.world@1` document.**
  - The rope way's is a `soft@1` rope pinned to both weights.
  - The force way's is a `pulley` joint, and the coupling way's the same joint marked `articulated`.
  - The gear pair's is two hinges and a `gear` joint.
  - Today's check refuses all but the rope's in dynamic mode, which is why the force and coupling ways step
    Rapier's own world.
- **`src/rope.rs`: way 1, through the wrapper.** The rope's world is checked by `deep_canvas_physics::check` and
  stepped by `deep_physics_rapier::Rapier`. Its seek is the runner's own: a `bake` kept in a store, then `seek` to
  step 30.
- **`src/engine.rs`: ways 2 and 3 on the engine the wrapper links.** That is Rapier 0.36.1 from `vendor/rapier3d`,
  with the integration parameters the wrapper sets. Each reads its masses, poses, shapes, ground points and ratio
  from its world document.
  - Way 2 adds its own force or torque before each step, worked out from the state the last step left.
  - Way 3 puts both bodies in one articulation and couples their coordinates with the engine's
    `MultibodyDofCoupling`.
  - Their seek encodes the engine's world at step 16, decodes it into a fresh one and steps to 30.
- **`record.mjs`: the record and the report's tables.** It writes `docs/spikes/4242/record.json` from
  `raw/probe.json` and the machine's `sysctl`, and prints the report's tables, each value worked from the record's
  samples.
