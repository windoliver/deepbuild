# 0086: A pass blends in its own steps, so blended passes fuse

Status: accepted (#4392).

- **The renderer writes the blend into the pass.** A pass operator whose `outputs.blend` is `over`, `add`, `multiply` or `screen` compiles as the pass that writes the same pixels with `replace`: its steps read the frame's color `d` at their own pixel and combine it with the pass's color `s` (`graph::blend_in`, which `compile_planted` applies through `graph::read_blended`). Before this, the renderer bound no blend state, so every blend drew as `replace`. A hardware blend state can't do it: a pass draws into a fresh target, never onto the color it reads.
- **The CPU reference stays the pass's own output.** `graph::read` and `interp::pass` give a pass's color before its blend, as a pass ahead of hardware blending would; the blend is the core's compositing, not the operator's steps. For the same reason the determinism class counts only the operator's own steps and inputs: those `blend_in` adds are listed in `Operator::blended`, and the check skips them, so a constant pass declared `exact` that adds stays exact.
- **The equations are the hardware ones,** on all four channels of premultiplied color (Operator output):
  - over: `s + d(1 − sₐ)` (one, one minus source alpha)
  - add: `s + d` (one, one)
  - multiply: `s·d + d(1 − sₐ)` (destination, one minus source alpha)
  - screen: `s + d(1 − s)` (one, one minus source color)
- **Where the pass reads `d`.** At full resolution, `load@1` at `pixel@1`; at any other, `sample@1` at `screen_uv@1` at lod 0. Both are the own-pixel reads fusion already replaces with the previous member's output. A pass with no frame-color input gains one.
- **Fusion joins any blend.** `fusion::joins` no longer asks the first pass to replace, and `fusion::fuse` writes each member's blend into its steps before joining them, so the fused pass always replaces and a chain of grades, tints, vignettes and overlays is one pass whatever each blends with.
- **A fused member reads what the dropped target would hold.** Unfused, each pass reads the chain's half-float target, so `values.rs` seeds the frame's color at ±65504. Fused, that bound was gone and the ranges multiplied from member to member: a chain of five tints and blends could no longer be proven finite. `fusion::fuse` now clamps the previous member's output to ±65504 before the next member reads it. Any value a half-float target holds passes unchanged, so the fused output is the unfused one's wherever that is finite.
