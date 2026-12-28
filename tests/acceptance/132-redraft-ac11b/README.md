# #132 criterion fd5ffd1b, blind redraft b

Written blind at base 9ed09eace for one criterion of #132 (Breakable bodies, pose motors and physics audits):

> `#132.fd5ffd1b`: A 300-piece wall draws its fracture asset's source mesh in one draw until the step of its first
> break, with the pixel hash of that mesh drawn alone, and its pieces from that step on; seeking to the steps just
> before and just after the break equals playing by pixel hash on one machine

## What was read

- Issue #132 (Scope, Fields, criteria, Proof) and its epic #310's link.
- The design sections `node scripts/design-section.mjs --issue 132` prints: Breakable, Breakable `breakable@1`,
  Breakable: stress loading, Checkpoint ring, Bake, Golden, World and Body.
- `AGENTS.md` (Proof).
- Code and tests at the base: `packages/jobs/asset-tools/mesh/run-fracture.mjs`, `fracture.mjs`, `serve.mjs`;
  `crates/deep-gpu-layer` (`view3d` frames and their `pixel_hash`, its `assets` argument, `physics.rs`);
  `crates/deep-canvas-scene3d` (`mesh.asset@1` drawn with its glTF file's own materials); the helpers of
  `tests/acceptance/524`, `522`, `1918`, `2009`, `1921`, `1381` and `444`.

## The surface

The brief's surface for this suite: a world document's `breakables.<id>` entry `{pieces: <asset ID>, load, ...}`; each
`deep-physics` and `deep-gpu` call names the evidence store with `evidence`; the asset's ID is the SHA-256 of the
fracture job's `fracture` JSON output, and its `pieces`, `fracture` and `source` outputs sit in the store at
`<2 hex>/<62 hex>` of their SHA-256; world `lab`'s breakable `wall` draws as item `lab.wall` with its asset's glTF
material, and each `view3d` frame reports `breakables["lab.wall"] = {drawn: 'source' | 'pieces', draws}`; a `bake`
reply's occurrence rows of kind `break` are its breaks.

## The fixture

- A 3 m × 2 m × 0.2 m wall as a GLB with one brick material, fractured by the real fracture job
  (`run-fracture.mjs`, Voronoi, 300 sites, seed 132) into 300 pieces, its three outputs written into a fresh store.
- World `lab`: no gravity, so the intact wall stays exactly where it was put until something touches it; a 40 kg
  steel ball 1.5 m behind it at 8 m/s, drawn by no item; the breakable `wall` under contact loading with bonds of 50 N.
- The scene draws only the wall, under one sun and no shadow, at 120 frames a second, so frame n is step n. A second scene draws the
  fracture asset's source mesh alone, as `mesh.asset@1` at the wall's place with its file's material.

## Criterion → test

| Criterion | Test |
|---|---|
| `#132.fd5ffd1b` | `source-then-pieces.test.ts`: the bake's first break row gives step K; played frames 0 to K − 1 report `{drawn: 'source', draws: 1}` and each has the pixel hash of the source mesh drawn alone; frames K and K + 1 report `drawn: 'pieces'`, and K + 1's pixels differ from the intact mesh's; steps K − 1, K and K + 1, each sought in a fresh `deep-gpu run` process, equal the played frames by pixel hash and by what they report drawn |

## How to run

```sh
PATH=~/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH node node_modules/vitest/vitest.mjs run --root tests/acceptance/132-redraft-ac11b
```

It builds `deep-physics` and `deep-gpu` with cargo into the checkout's own `target`, and draws on macOS's Metal
device; elsewhere it fails as INCONCLUSIVE. `BASE-FAILURE.txt` is the run at the base.
