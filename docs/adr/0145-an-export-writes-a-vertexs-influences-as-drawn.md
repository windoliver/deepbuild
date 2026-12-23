# 0145: An export writes a vertex's influences as they are drawn

Decisions in `crates/deep-canvas-scene3d/src/gltf/` and `crates/deep-show/src/export/gltf/plan/asset_skins.rs` (issue #6301).

glTF says a vertex names each joint once and its weights sum to 1. Files in use break both rules, and the import draws them: it adds the weights up as it blends, and divides by their sum.

- **The import doesn't join slots it can draw.** Adding two weights first and then blending rounds differently from blending twice, in the 32-bit numbers the GPU uses. A vertex of at most 4 slots keeps the file's own, so no picture changes. Slots are joined only where a vertex has more than 4, which drew nothing before.
- **The limit counts joints, not slots.** The import check and the skinned player both count a repeated joint once.
- **The export writes what is drawn.** A vertex that repeats a joint is written with that joint once and its weights added. A vertex whose weights miss 1 by more than glTF's own slack is written with them divided by their sum, and one with no weight at all on joint 0, as it draws. Every other vertex keeps its bytes.
- **Weights that had to be divided are written as floats.** An 8-bit weight set that sums to 254 of 255 can't be made to sum to 1 by dividing.
