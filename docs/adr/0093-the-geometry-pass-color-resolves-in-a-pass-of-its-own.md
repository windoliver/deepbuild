# 0093: the geometry pass's color resolves in a pass of its own

Status: accepted (#3083). The design states the outcome under Export: web player (`docs/canvas-primitives.md`): a bundle's bytes are a function of the document, the app's version and the export's settings alone, so exports of one piece on any machine are byte-identical. The decisions below are the ones written nowhere else.

## Why not the adapter's resolve

- **The adapter rounds a resolve as it likes, and two adapters round it differently.** On #172's lab, every sample the geometry pass stored is bit-identical on this Mac (Metal) and on Linux aarch64 (the bundled lavapipe). Where three white samples meet one of a gray face, the exact mean is 1660.75 and 1676.5 half-float steps in green and blue: Metal resolved it to 1661 and 1677, lavapipe to 1660 and 1676. 218 pixels' linear values differed by one step, every one on an edge, and 25 of them crossed an 8-bit boundary in the encode. That made the fallback still, and so the bundle, differ.
- **wgpu sets no rounding on a resolve target**, so no format or setting of ours chooses it while the adapter resolves.

## What the pass does

- **`color_fs` (`crates/deep-scene3d-render/src/resolve.wgsl`) sums the pixel's samples in f32**, IEEE single precision on both adapters, takes a quarter, and rounds each channel to half precision half away from zero by integer arithmetic on its bits, f16 subnormals in steps of 2^-24. The value it writes is one the linear target holds exactly, so no adapter rounds it again.
- **This is close to Metal's resolve, not equal to it, and the pass doesn't imitate Metal.** A probe on this Mac (M5 Max) resolved 196,608 random sets of four samples through Metal's own resolve. This rule gave Metal's value for 196,098 of them. Metal also rounds ties away from zero, but it sums with less than exact precision. No model of adder precision and order that was tried reproduced every case, and Apple documents none. A rule the renderer states is one both adapters follow. On the lab every pixel agrees with Metal, so this Mac's still keeps its bytes and lavapipe's moves to it. In other 3D frames a few edge pixels move by one step; `docs/evidence/3083/changed-stills.json` lists the frames measured.
- **It runs where the frame-history path's first-sample resolve runs**: after the geometry pass, before the ID and depth resolve, over the whole target, as the adapter's resolve did.

## What it costs

- **The multisampled color is stored, not memoryless on Metal**: four samples of 8 B, 32 B an internal pixel, about 63 MiB at 1920 × 1080, which `held::of` now counts. Lavapipe allocated it already, and the frame-history path already stored it.
- **One full-screen pass that reads four samples a pixel.**

## What it doesn't do

- **The shading is still the adapter's arithmetic** (`same_machine`): two adapters give one still only where their samples agree, as they do on the lab.
