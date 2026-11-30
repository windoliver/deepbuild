# #2382: the same pictures before and after

The change routes the canvas crates' float calls through the pinned ops module, turns their HashMaps into BTreeMaps and moves their clocks to hosts. It is meant to draw what main draws. These pictures and runs check that on one machine, a Mac17,10 with its Metal device, between the merge base `81750ad17` and the head `b5353fbfc`.

## Pictures from the GPU layer

Each scene was drawn by `deep-gpu run`'s `view3d` call with `capture: "every"`, once by the merge base's binary and once by the head's, both debug builds, from the same document and look. Seven frames of four scenes were compared; the five below are kept. Every frame has the same pixel hash and the same PNG bytes on both, so one file stands for before and after.

| Picture | Document | Frame | Pixel hash at the merge base | Pixel hash at the head | Same PNG bytes |
|---|---|---|---|---|---|
| [surfaces.png](surfaces.png) | `packs/examples/surfaces.json`: five implicit surfaces under a sun and a sky | the first frame | `d4890285495786ce…` | `d4890285495786ce…` | yes |
| [rope-bridge.png](rope-bridge.png) | `packs/examples/labs/rope-bridge.json`: boxes, materials, a sun | the first frame; the frame at 1 s is the same on both too | `28b088de98180070…` | `28b088de98180070…` | yes |
| [every-pass.png](every-pass.png) | `tests/acceptance/2189/fixtures/every-pass.json`: a plate, an instancer, a point light, a flare and an effect | the frame at 1 s; the first frame is the same on both too | `bc77a813456f096a…` | `bc77a813456f096a…` | yes |
| [harbour-shore-0s.png](harbour-shore-0s.png) | #268's harbour (`harbourDoc` in `tests/acceptance/268/helpers.ts`): lake waves, ripples and a shore field around a pile, a deck and a quay | at 0 s | `f477e0400355d28f…` | `f477e0400355d28f…` | yes |
| [harbour-shore-20s.png](harbour-shore-20s.png) | the same harbour | at 20 s (frame 600 at 30 a second) | `09d25163faaea04d…` | `09d25163faaea04d…` | yes |

The three shipped scenes are drawn in `tests/acceptance/378/fixtures/look.json`, the harbour in #268's own look (`look3d`). `packs/examples/castle.json` is not here: `view3d` refuses it as it stands (it has no `id` or `layers` and needs its packs), and it was not drawn through the hub.

## The parity suite, on both

`node scripts/parity-suite.mjs run <lane>`, each into a store of its own:

| Lane | At the merge base | At the head | Fixtures with the same verdict and result digests |
|---|---|---|---|
| quick (`deep-show run`, Vello CPU, no GPU) | 149 PASS | 149 PASS | 149 of 149 |
| full (`deep-gpu run`'s `full_lane`, Metal) | 7 PASS, 1 BLOCKED | 7 PASS, 1 BLOCKED | 8 of 8 |

The quick lane's fixtures by module: framework 71, scene3d 22, effects 14, motion 12, kernel 3, data 3, export 3, graph 3, logic 3, look 2, media 2, physics 2, text 2, vector 2, and one each of building, cells, marks2d, record and sheet. The full lane's BLOCKED fixture is `parity/relation/light-level.scene` on both: the renderer's 16-bit float target holds a pixel to about 1e-3 where the relation asks 1e-4.

## What this does not show

- No video, and nothing from the desktop app's window: the pictures are the GPU layer's own frames, which the app shows.
- One machine and one architecture. The change is about results matching across machines; no x86_64 or wasm32 run was compared.
- The 2D boards are covered by the quick lane's digests, not by pictures here.
