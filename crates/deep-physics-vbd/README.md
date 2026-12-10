# deep-physics-vbd

## What it is for

The soft-body solver behind `soft@1` (#4379): vertex block descent over flat arrays of particles, one 3×3 Newton step a particle over inertia, its springs, a closed body's volume, the anchors and contacts its host hands in, and near pairs of particles, in a greedy graph colouring's fixed order. Every sum runs in index order with no fused multiply-add, so a step gives the same bits on arm64 and x86_64. A step returns the impulses its anchors and contacts take, so the host applies them to its rigid bodies, and the edges it tore. A checkpoint is the particle arrays copied flat (`src/flat.rs`).

## Where new code goes

- A new energy goes in `src/lib.rs`'s `relax`, beside the springs, volume, anchors and contacts.
- Pair search goes in `src/pairs.rs`; vector and 3×3 math in `src/math.rs`; the checkpoint layout in `src/flat.rs`.
- What a world document means, and Rapier's bodies, stay in `deep-physics-rapier`'s `src/soft.rs`.

## What it may import

Core layer. std only, so it builds for wasm32 and links into any backend. It never imports another workspace crate, the hub, the CLI or the app.

## Deviations

- A torn edge removes its spring and leaves its particles shared, so a tear splits the lattice's springs, not its particles.
- The features `test-hashmap-order` (std's randomly seeded order) and `test-fused-multiply-add` (fused on aarch64, as a fast-math build fuses where the target has the instruction) build the planted solvers a cross-machine golden must catch; a shipped build never enables them.
