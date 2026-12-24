# 0152: A coat dims the glow under it

Status: accepted (#1934).

A surface's own glow now leaves through its coat: `emission × (1 − coat × F)`, with F the coat's Fresnel from the view. These are the choices that took, in `under_coat.wgsl`, `side_passes.wgsl` and `path.wgsl` of `crates/deep-scene3d-render/src`.

- **Only the light that leaves is dimmed.** One formula takes the coat's weight and the normal the coat shines by, and nothing else. The coat's roughness isn't in it: what a rough coat scatters inside itself still leaves.
- **The surface as drawn sets the coat.** A coat can come from the material, a map or an operator, and its normal can be its own. The frame and the final read the coat they are about to light, so an imported lacquer with a clearcoat texture needs no rule of its own.
- **The `emission` target takes the material's coat.** That target reads a material's record and maps and never its operator, for the glow itself as well as for the coat. An operator's glow or coat stays out of it, as before.
- **What draws no coat keeps its glow whole.** Hair, a stack of slabs and an unlit part have no coat over them in either renderer. A part with no coat skips the formula and keeps its bytes.
