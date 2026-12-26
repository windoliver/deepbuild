# Acceptance test for #289's fourth criterion: a proxy band on an item that bends is refused (blind redraft b)

Written blind from issue #289, the design sections it links and base commit `a25c0f3dad`, by a job that saw no
implementation, other branch, worktree, stash or pull request. The implementing agent doesn't edit these files
(AGENTS.md, Proof); a dispute goes to another blind redraft.

## What was read

- The issue, and `docs/canvas-primitives.md`: Asset job: skin-aware simplify ("A proxy band on a skinned or morphed item
  is refused at check, naming the item, since a proxy is a posed static mesh") and Level of detail: proxies.
- For call shapes: the suites `438`, `425`, `1636`, `1938`, `526/gpu`, `526-redraft-b` and `528/bounds`, and the start of
  `crates/deep-canvas-scene3d/src/lod.rs` (how a band is read). The programs' runners, the builds through `scripts/lease`
  and the `.glb` writer are imported from `526/gpu`, `526-redraft-b` and `1988`.

## Run it

```sh
npm ci --ignore-scripts
node scripts/throttle.mjs test --wait 60 -- env NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/289-redraft-ac4b
node node_modules/typescript/bin/tsc -p tests/acceptance/289-redraft-ac4b/tsconfig.json
```

The run first builds `deep-gpu` (of `deep-gpu-layer`) and `deep-show` (of `deep-show`). Off macOS it fails with a message
starting `INCONCLUSIVE:`, never a pass.

## The fixtures

`fixtures.ts` writes one closed tube, 2 m long and 0.2 m in radius, 25 rings of 12 sides, in two .glb files:

- `skinned_arm`: two joints, the second at 1 m, weights blended over 0.4 m around it; its clip `bend` turns the second
  joint 0° at 0 s to 90° at 1 s and holds it to 2 s.
- `morphed_arm`: no skin, one morph target `bend` that carries the upper half to the same place; its clip `bend` moves
  the target's weight 0 to 1 over the same times.

Each is one `mesh.asset@1` item in its own scene, playing its clip. The band is `{below_px: 100000, show: proxy, params:
{ratio: 0.5}}`, far above the item's size, so an admitted band draws the proxy alone. At 32 fps frame 0 is straight and
frame 32 is bent.

## What it asserts

| ID | Test | Asserts |
|---|---|---|
| AC4 `#289.a74354c1` | the refusals | For each item: without the band `view3d` draws it, another frame bent than straight, and `deep_show` presents it; with the band `view3d` answers a `reason` that starts `items/<id>/lod`, and `deep_show` doesn't present it and lists an issue whose `path` starts so |
| its twin | `admits_posed_proxy` | The same `view3d` check fails under the plant, naming each item: the band is admitted, and the proxy it draws, which is not the empty scene, is one frame straight and bent |

## Assumed surfaces

Fixed by this work's coordinator: the two readers that refuse and where each holds the path, and `deep-gpu run --planted
admits_posed_proxy`, which admits the band and draws the static proxy.

Assumed here, the smallest those imply:

1. `reason` in `view3d`'s reply is the path itself, as the base's own refusal of a bad band answers it (`BASE-RUN.txt`),
   and an entry of `deep_show`'s `issues` holds it as `path`.
2. A refused `deep_show` answers an `outcome` other than `presented`.
3. The plant changes nothing for an item without a band, and one planted program admits both kinds of item.
4. No refusal's `code` or wording is assumed.

## Run at the base

`BASE-RUN.txt`: on programs built from the base every control is drawn and presented, and all four refusals are missing.
The suite itself was not run under vitest: its build was not made, and no test grant came.
