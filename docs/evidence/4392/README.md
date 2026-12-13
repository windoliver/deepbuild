# #4392 evidence

These come from the real GPU renderer: `deep-gpu run`, on Metal, with its `view3d` call for pictures and its `live` call for the pass report. There are two builds of `deep-gpu`:

- **Before** is main at `8a0374cf7`, this PR's merge base. It was built from this branch's tree with `crates/deep-canvas-effects` and `crates/deep-effects-render` checked out at the base, the only crates this PR changes.
- **After** is this PR at `f1eb5cf46`.

The scene is a 480 × 240 checker of unlit boxes. `paint` is a pass that draws an orange disc in premultiplied color. The disc's alpha goes from 0.15 at its left edge to 0.85 at its right. `grade` is a pixel-wise curve pass that comes after `paint`.

- **`blend-before-after.png`** shows `paint` with each blend, before and after.
  - Before, `over`, `add`, `multiply` and `screen` all draw as `replace`. All 115,200 pixels are off from the blend's equation, worst by 189/255.
  - After, each blend matches its equation on every pixel. The worst error is 0.25/255, for `add`. `replace` is the same before and after.
  - The equations are the hardware ones from ADR 0086: over is s + d(1 − sₐ), add is s + d, multiply is s·d + d(1 − sₐ), and screen is s + d(1 − s). `compare.mjs` takes `d` from the plain frame's `pre_tone`, computes `paint` in closed form, and reads the rendered `pre_tone`.
- **`fusion-before-after.png`** shows `paint` with each blend, then `grade`.
  - After, the fused document runs as one GPU pass, `op.paint+grade`, according to the `live` report. Its `pre_tone` is byte-identical to the same two passes declared `fuse: none`.
  - Before, the same document runs as two passes, and `paint` draws as `replace`.
- **`half-resolution.txt`** checks `paint` at `resolution: half`, the path that reads the frame with `sample@1` rather than `load@1`.
  - Each blend matches its equation, worst 0.24/255 over the 76,604 pixels away from checker and disc edges, and 0.25/255 at the edges.
  - A half-resolution `paint` and a full-resolution `grade` stay two passes for every blend, `replace` included. That is the existing rule that a run has one resolution.
- **`readings.json`** holds the full-resolution numbers for both builds.

To reproduce, build `deep-gpu`, then from the repo root run the commands below. `<sheet>.json` is the manifest of rows, columns and image paths that `sheet` lays out.

```bash
node docs/evidence/4392/render.mjs <deep-gpu> <out> <label>
node docs/evidence/4392/compare.mjs <out> <label>
RES=half node docs/evidence/4392/render.mjs <deep-gpu> <out-half> <label>
node docs/evidence/4392/compare-half.mjs <out-half> <label>
swiftc -O docs/evidence/4392/sheet.swift -o sheet && ./sheet <sheet>.json <picture>.png
```
