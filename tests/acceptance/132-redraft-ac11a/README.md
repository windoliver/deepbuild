# #132 criterion `#132.fd5ffd1b`: the source mesh until the first break

> A 300-piece wall draws its fracture asset's source mesh in one draw until the step of its first break, with the pixel hash of that mesh drawn alone, and its pieces from that step on; seeking to the steps just before and just after the break equals playing by pixel hash on one machine

A blind draft, written from the issue, its design sections and the base commit `9ed09eace` alone.

## What was read

- Issue #132 (Scope, Fields, the criteria, Proof) and its epic #310 by reference.
- `node scripts/design-section.mjs --issue 132`: Breakable (technical design); A timeline as data over a pinned backend (Breakable `breakable@1`, Physics output, Checkpoint ring, Bake); Check input: loop kinds.
- `AGENTS.md`, Proof.
- At the base: `packages/jobs/asset-tools/mesh/run-fracture.mjs`, `fracture.mjs`, `serve.mjs`, `solid.mjs`; `crates/deep-gpu-layer/src/view3d.rs`, `view3d/parse.rs`, `view3d/history.rs`, `physics.rs`, `textures.rs`; `crates/deep-canvas-scene3d/src/gltf.rs`; the helpers of `tests/acceptance/524`, `522`, `1918`, `2009`, `1921`, `484`, `1297` and `444`.

## The surface

The suite's fixed names: a world document's `breakables.<id>` entry `{pieces: <asset ID>, load, ...}`; each `deep-physics` and `deep-gpu` call names the evidence store with `evidence: <store root>`; the asset ID is the SHA-256 of the fracture job's `fracture` JSON output, and its three outputs sit in the store at `<2 hex>/<62 hex>` of their SHA-256; world `lab`'s breakable `wall` draws as item `lab.wall` with its asset's glTF material, and each `view3d` frame reports `breakables["lab.wall"] = {drawn: "source" | "pieces", draws}`; a `deep-physics` `bake` reports break rows, and the first break's step is the first step with one.

## The fixture

A 6 × 3 × 0.3 m box wall, its one glTF material `stone`, fractured by the fracture job's own program (`run-fracture.mjs`, Voronoi, 300 sites, seed 132) into exactly 300 pieces. World `lab` has no gravity, so the intact wall never moves before it is struck; an undrawn 0.3 m iron ball starts 2 m behind it at 10 m/s, and the wall's bonds hold 1000 N each under contact loading. The scene runs 0.5 s at 120 frames a second, so frame n draws step n with no blend; a camera and a sun, `look-484-plain`, 320 × 180. The mesh drawn alone is the same scene with no world and the source glb as `mesh.asset@1` (node 0, no material of its own, so its glTF material).

## Criterion → test

`source-mesh-until-first-break.test.ts`:

1. The wall draws `{drawn: "source", draws: 1}` on every step before the bake's first break step and `pieces` from it on, playing frames 0 to 60, and every step before the break has the pixel hash of the source mesh drawn alone.
2. One `view3d` call seeks from frame 0 to the break's step and back to the step before it; each has the pixel hash playing gave it.

Both run in one `deep-gpu run` process, on one machine.

## How to run

```
PATH=~/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH sh scripts/lease node node_modules/vitest/vitest.mjs run --root tests/acceptance/132-redraft-ac11a
```

It needs macOS's Metal device for the frames. `BASE-FAILURE.txt` is the run at the base commit.
