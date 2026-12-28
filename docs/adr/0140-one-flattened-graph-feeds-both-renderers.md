# 0140: One flattened graph feeds both renderers

Status: accepted (#4010).

A material's steps can now sit in named groups, up to four deep. These are the choices that took, in `crates/deep-canvas-effects/src/graph/groups.rs`, `crates/deep-canvas-effects/src/interp/fold.rs` and `crates/deep-scene3d-render/src`.

- **Groups are gone before the check runs.** Reading an operator replaces each call with the group's own steps, named `<call>__<step>`. Cost, fetches, types and the shader all read that one list, so nothing can hide in a group and nothing recurses on the GPU.
- **The final reads the raster's graph.** Both renderers write their shader from the same checked steps. A second lowering for the path tracer would be a second place for the math to differ, and the agreement test would have to catch every way it could.
- **A constant is folded only where its bits are fixed.** WGSL lets a GPU's `sin`, `pow` or division land a few units away from the CPU's. A fold through one of those would change a pixel, so folding covers the operations IEEE 754 rounds one way, and leaves the others in the shader. Steps that no output reads are dropped, which changes no value.
- **An operator on a stack writes the lowest slab.** `base_color` and `roughness` have one obvious home in a single surface and four in a stack. The lowest slab is the metal or paint the others lie on, and `slab_mask` says how much of each slab is there. One function, `slabs_over` in `op_slabs.wgsl`, packs the result for both renderers in the 13 bits a stack already keeps.
- **The outputs are read before light.** Two lit pictures of one material differ by noise, by bounces and by the raster's approximations, so comparing them can't show that the material is the same. The `aov` target gives the four outputs at each pixel's centre, before any light, from the entry each renderer shades with. It costs nothing when it isn't asked for: the raster's is a pipeline of its own, and the tracer's a second entry that runs after the light is read.
