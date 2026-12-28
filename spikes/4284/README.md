# Spike #4284: the probe behind the readings

The readings and what they show are in [`docs/spikes/4284/README.md`](../../docs/spikes/4284/README.md). This
folder holds the programs that took them.

```sh
scripts/lease cargo build --release --manifest-path spikes/4284/Cargo.toml
scripts/lease cargo build --release --target wasm32-unknown-unknown --manifest-path spikes/4284/Cargo.toml -p spike-4284-fixed
scripts/lease cargo build --release --locked --bin deep-gpu
node scripts/throttle.mjs test --wait 60 -- node spikes/4284/measure.mjs machine throughput parts copies fixtures gpu_batches
node spikes/4284/record.mjs
```

On a second machine with a GPU, after building `deep-gpu` there, `node spikes/4284/measure.mjs second` writes
`raw/second.json`: the machine and the four fixtures' GPU rows read there, which `record.mjs` folds into the record.
Without a second machine, `SECOND_BLOCKED="<why>" node spikes/4284/record.mjs` records it as BLOCKED.

- `src/worlds.rs`: the three worlds as `physics.world@1` documents (the cart with its pole, the figure of 30
  capsules on ball joints on a floor, 800 boxes kept awake on a floor), and the kit's fixtures. Each copy starts a little
  apart from the next (the cart's speed, the figure's lean, one box's place), so copies hash apart.
- `src/batch.rs`: a batch of copies on any number of threads, five ways. `backend` loads the built world into
  Rapier's own `PhysicsWorld` and calls `step`. `wrapper` is the bake: `deep_physics_rapier::runner::Run::answer`
  with `call: "bake"`, whose `step_hashes` are the checkpoints. `wrapper_parts` runs the bake's step loop
  (`motor::step`, `occurrence::sorted`, `golden::step_hash`, the ring) with a clock around each part; its hashes
  equal the bake's. `replica` and `replica_parts` add a piece's logic played by `deep_logic::play::play`, as a
  replica plays it. `shared` builds every copy from one buffer, the planted batch.
- `src/logic.rs`: the one-item logic piece the replica way plays, a WebAssembly program that counts its steps.
- `fixed/`: the four kit fixtures in integer steps (1/64 µm, 120 steps a second) and float steps, for native and
  wasm32 builds from one source.
- `gpu.mjs`: the same four fixtures as stepped GPU state (#252), one operator each way, run through `deep-gpu`.
- `measure.mjs`: each section's readings, kept in `docs/spikes/4284/raw/`. `record.mjs` writes `record.json` from
  them and prints the report's tables.
