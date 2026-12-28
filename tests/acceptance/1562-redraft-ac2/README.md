# Blind redraft of #1562 AC2: render-back needs a named look

Criterion `#1562.87a6b61d`: in one `deep-show` process, a render-back of document B at t = 2 s gives the same pixel
hash whether or not document A, with the same item IDs at other places, was rendered back first; the planted
`render_back_keeps_first_ranks` fails, naming the item.

Written blind at base `01c5af53e` from issue #1562, AGENTS.md, the original suite (`b42e5ad1f:tests/acceptance/1562/`)
and the base's code; no implementation was read. It replaces only `tests/acceptance/1562/render-back.test.ts`; the
original suite's other files are unchanged.

## What changed and why

Run i1562c failed every original render-back test at base and head alike with `ref_unresolved` at
`items/a_mover/params/paint/fill/role`: the documents paint with roles `post`, `block` and `crate`, which only the
suite's look defines, and the original handed that look only to `view3d`. At base, `render_back` draws a stored 3D
document in the look the document names (`crates/deep-show/src/scene3d/look.rs`, `look3`: `look.asset` resolved
through `assets.<id>.sha256` in the evidence store), or in the session's roles when it names none.

Here each stored document names the look: `look: { asset: "scene-1562@1" }` and `assets["scene-1562"]` holding the
SHA-256 of `fixtures/look.json` (the original's copy of #449's look, `basis: physical`, unchanged), whose bytes every
test seeds into its own evidence store, as `tests/acceptance/1719/` does. The scene, the IDs, the times, the planted
name and the expected values are the original's.

Two smaller changes: the planted twin names an item by its differing pixels inside its box from either reply's
`visible` table (the original read only B-alone's, where a thin box drawn under its base may be absent); and the guard
now also checks that A and B at 2 s are presented, carry no `snapshot_blank` notice, draw more than two colors and list
`a_mover` and `b_base` as visible, besides differing.

## Tests (`render-back.test.ts`)

| Test | Asserts |
|---|---|
| B after A | B at 2 s alone and after A at 0 s, in one process, have one pixel hash |
| B after B at 0 s | the same after B at 0 s |
| planted twin | `"planted": "render_back_keeps_first_ranks"` fails after A, naming `c_slab` with a pixel count over 0 |
| guard | A and B at 2 s render back drawn in the named look, and differ |

`twins.json` maps the criterion to the planted name. At base the twin fails at deep-show refusing the unknown planted
name; the guard and the two equality tests are expected to draw.

## Run

```sh
npm ci
NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  npx vitest run --root tests/acceptance/1562-redraft-ac2 --testTimeout=3600000 --no-file-parallelism
npx tsc -p tests/acceptance/1562-redraft-ac2/tsconfig.json
```

It builds `deep-show` once (`cargo build --locked --bin deep-show`) and needs a GPU wgpu can draw on; a reply naming
`unsupported_platform`, `gpu_unavailable`, `no_device` or `no_gpu` fails `INCONCLUSIVE:`, no cargo fails `BLOCKED:`.
