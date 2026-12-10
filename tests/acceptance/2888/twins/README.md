# Twins for the 2888 tests

No implementation existed when these tests were drafted. Each twin is a `lines.json` (#1832): each edit's `find`
lines are lines of the merge base `9ed09eace` that the change has no reason to touch, matched at exactly one place in
the change's file, and its `wrong` lines break one rule. If the change rewrote a `find` line, the twin reads as
stale (BLOCKED), never as a pass; then the twin should be laid again on the change's own lines with the same one rule
broken and nothing else changed. A twin never touches a file under `tests/`.

| Criterion | Twin | The one rule it breaks | Test it fails |
|---|---|---|---|
| `#2888.1b59ec47` | `eight-bit-map` | Every shadow map holds 8 bits of depth: `shadow_fs` in `scene3d.wgsl` writes its fragment's depth rounded to a 255th (`frag_depth`), so the cascades and the local maps keep 256 depth steps whatever their format | `ac3-sweep.test.ts`: #2033's sweep fails, its message naming the first elevation that stripes |
| `#2888.1b59ec47` | `local-bias-under-a-step` | A local light's depth bias under one 16-bit step: `local_lit`'s tent and Castaño lookups compare at `t.z − 0.5 / 65535` in place of `t.z − bias` (the offset along the ray kept) | `ac3-sweep.test.ts`: #2033's local sweep fails, its message naming the light (spot or point) and its distance |
| `#2888.1d04919e` | `estimate-four-bytes` | The estimate still counts 4 bytes a texel for the local maps: `local::bytes` takes `texel = 4` in place of the size of the format the maps are made with | `ac4-estimate.test.ts`, its second test: the estimate's count for a map is twice what the device holds for it, naming the map (the point light's cube, the spot's map) |
| `#2888.b3b6fe89` | `slow-sun-lookup` | A frame costs more on the GPU than the merge base's: `cascade_lit` spins 2,048 dependent steps per lookup before its tap, whose result it never uses | `ac5-castle-timing.test.ts`: the change's five rounds are over the merge base's p50 by more than the margin |

AC1 and AC2 fail on the merge base at their assertions (`../BASE-FAILURE.txt`), so they need no twin. AC6's reader is
shown failing by its own second test, on a git repository it makes in a temporary folder: a twin replaces product
files only, and an edited acceptance test is not one.

`local-bias-under-a-step` only bites over 16-bit local maps: on the merge base's 32-bit maps half a 16-bit step is
many float steps, and the offset along the ray holds. Its run on the merge base is recorded in `../BASE-FAILURE.txt`
for that reason, not as its proof.
