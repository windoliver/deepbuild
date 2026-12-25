# Blind redraft a of #289's fourth criterion: a proxy band on an item that bends is refused

Written blind by a job that saw only issue #289, the design sections it links and base commit `a25c0f3dad`, and no
implementation, other branch, worktree, stash or pull request. The implementing agent doesn't edit these files
(AGENTS.md, Proof); a dispute goes to another blind redraft (design: Dogfooding).

`#289.a74354c1`: "A proxy band on a skinned item and one on a morphed item are each refused at check, naming the item; a
planted check that admits one draws a posed proxy that doesn't bend and fails, naming the item".

## What was read

- Issue #289 and `node scripts/design-section.mjs --issue 289`: Asset job; Asset job: skin-aware simplify; Level of
  detail: levels by error; Level of detail: proxies.
- For call shapes only: `tests/acceptance/438/`, `425/`, `526/gpu/`, `528/bounds/`, `1636/` and `1938/`; `GlbWriter` and
  `axisAngle` are imported from `1988/glb.ts`, as 526's suites do.
- The coordinator's names for this work's surfaces (Assumed surfaces 1 to 3).

## Run it

    node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/289-redraft-ac4a

It builds the debug `deep-gpu` (of `deep-gpu-layer`) and `deep-show` through `scripts/lease` and needs macOS's Metal
device; elsewhere it is INCONCLUSIVE, never a pass.

## The tests

| Test | Passes when | Fails on |
|---|---|---|
| Refusals | without a band `deep_show` presents and `view3d` draws the arm and the fin, each with another picture straight than bent; with a proxy band `view3d` answers a `reason` that holds `items/<id>/lod` and no frames, and `deep_show` answers `refused` with an error whose `path` starts `items/<id>/lod` | the base, which admits the band; a refusal of only one of the two items, by only one reader, or at another item |
| Twin `admits_posed_proxy` | the same item without the band draws two pictures, the planted program's proxy draws one, and both judges of the first test fail on it, naming the item | a plant that still refuses, still bends, or draws something other than the proxy |

## Fixtures

`bending.ts` makes one bar, 1 m tall, 12 sides by 16 rings, in two binary glTF files. The `arm` is skinned to two bones
and its clip turns the upper one by 80°. The `fin` has no skin and one morph target that holds the same bend, and its
clip raises the target's weight from 0 to 1. Both are straight at 0 s (frame 0) and bent at 0.5 s (frame 16 at 32 fps).
The band is `{below_px: 4096, show: proxy, params: {ratio: 0.5, error: 0.05}}`, far above the bar's size on a 320 × 240
picture, so the proxy alone draws. `node` names the mesh's node: at the base a still copy of the bar draws its proxy when
`node` is a name or an index, and has no lod at all when it is `{scene: 0}`.

## Assumed surfaces

1. `view3d` (of `deep-gpu run`) refuses the band with a reply whose `reason` holds `items/<id>/lod`; it has no `frames`.
2. `deep_show` (of `deep-show run`) refuses it with `outcome: refused` and, among its `issues`, one of `severity: error`
   whose `path` starts `items/<id>/lod`. The outcome and the severity are what the base answers for a field out of range.
3. `deep-gpu run --planted admits_posed_proxy` admits the band and draws the static proxy.
4. Under the plant a frame's `lod` report has the item's row with `bands: ["proxy"]`, as the base reports for a still
   item, so an empty or frozen picture can't stand for the proxy.

## Readings

- **"Refused at check"** is read as refused by both readers of the document, before anything is drawn.
- **"Doesn't bend"** is read as one `pixel_hash` for the straight and the bent frame. Which pose the proxy keeps is not
  judged.

## Not covered

Which other bands a skinned or morphed item takes, an item that is both skinned and morphed, `node: {scene: 0}`, and a
collection proxy whose members bend.
