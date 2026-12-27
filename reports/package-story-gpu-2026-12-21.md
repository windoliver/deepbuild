# Where a frame goes, and what each step costs now

A film frame drawn with 60 inked shapes that don't touch took **114 ms of GPU time; it now takes 4.2 ms**. When one row of the window changes, redrawing it takes **0.28 ms of CPU time where it took 2.31 ms**, and 0.61 ms on the GPU instead of 0.96. An exported frame's hash and checks take about half as long. Every picture compared is byte for byte what it was. [Measurements and limits](#measuring-the-changes).

This follows the [December 11 report](package-story-gpu-2026-12-11.md), which traced one exported frame and halved its color conversion. This one follows every kind of frame, checks which packages reach the GPU, and measures what changed. The [decision record](../docs/adr/0120-a-pass-touches-only-the-tiles-it-draws.md) says why each change is safe.

## From the command to a frame

```mermaid
flowchart LR
  CLI[cli] --> HUB[hub]
  HUB -- starts --> SHOW[deep-show]
  HUB -- what to show --> APP[deep-app]
  SHOW -- flat layer --> CPU[deep-marks-raster, on the CPU]
  CPU -- picture in the evidence store --> APP
  SHOW -- drawn look --> GROUPS[deep-groups-render]
  GROUPS -- marks --> MARKS[deep-marks-render]
  GROUPS -- ink, wash, paper --> FX[deep-effects-render]
  SHOW -- 3D, offscreen --> SCENE[deep-scene3d-render]
  APP -- 3D, live --> SCENE
  PLAYER[deep-player, in the browser] -- 3D, live --> SCENE
  SCENE -- finished picture --> FX
  APP -- the window --> SHELL[deep-shell]
  MARKS --> GPU[deep-gpu]
  FX --> GPU
  SCENE --> GPU
  SHELL --> GPU
  SHOW -- hash, checks, conversion --> GPU
  SHOW -- exported frames --> ENC[deep-codecs, the encoder]
```

An arrow is work handed on, not one crate importing another.

1. **Someone asks for a picture.** The hub's [canvas command](../packages/hub/src/canvas.ts) finds the native core, `deep-show`, beside it or in `target/`, and starts it. [Doctor](../packages/hub/src/canvas-doctor.ts) checks that the native tools are there.
2. **The core seals its modules.** [deep-show](../crates/deep-show/src/main.rs) takes the shipped set from [deep-module-catalog](../crates/deep-module-catalog/src/lib.rs) and refuses to start if any one is malformed. One was: [see below](#a-canvas-core-that-would-not-start).
3. **A flat layer is drawn on the CPU.** [deep-marks-raster](../crates/deep-marks-raster/src/lib.rs) and deep-marks-vello draw it into a picture that the core keeps in the evidence store. The app paints that picture in its window. Only the window's own renderer, [deep-shell](../crates/deep-shell/src/ui/render.rs), uses the GPU.
4. **A layer with 3D items is drawn live.** The app's [3D view](../crates/deep-app/src/scene_view.rs) draws it with deep-scene3d-render and deep-effects-render into a slot the window samples in place. Titles and captions over the scene arrive as a picture of their own.
5. **A drawn look goes through the 2D compositor.** For a look with `basis: drawing`, deep-show reads frames through [deep-groups-render](../crates/deep-groups-render/src/groups.rs). It draws marks with [deep-marks-render](../crates/deep-marks-render/src/strips.rs) and fills ink, wash and paper with [deep-effects-render](../crates/deep-effects-render/src/drawn.rs). The paper sheet, print inks and the `frame_cost` query use it too. The app never links it.
6. **An export hands each frame to an encoder.** deep-show takes the machine's GPU lease through the [hub's queue](../packages/hub/src/heavy.ts), then [export](../crates/deep-show/src/export/frames.rs) hashes, checks and converts each frame with deep-gpu before deep-codecs encodes it. The December 11 report follows this step in detail.
7. **The web player draws in the browser.** [deep-player](../crates/deep-player/src/gpu.rs) draws 3D through WebGPU; its figure and game2d sets leave that path out.

## Which packages reach the GPU

I read every manifest at `85c1b8d843`, and counted them again at `6e22670760`: 38 npm workspaces with 130 local dependencies, 83 Rust crates with 342, and 27 installable extensions. Neither graph has a cycle. Eight crates are new since the December 11 audit. The [package map](package-map-2026-12-11.md) gives each one's callers.

### The GPU library and its eleven direct callers

| Crate | Where the connection leads | WGSL files under src |
| --- | --- | ---: |
| [deep-gpu](../crates/deep-gpu/src/lib.rs) | The device, queue, memory readings, view slots, frame hash and checks, and conversion. | 5 |
| [deep-scene3d-render](../crates/deep-scene3d-render/src/renderer.rs) | Draws 3D geometry with its shadows, lights, depth and object IDs. It added 20 shaders since December 11. | 85 |
| [deep-effects-render](../crates/deep-effects-render/src/drawn.rs) | Runs effects on a finished picture, and drawn fills for the 2D compositor and the 3D drawing look. | 7 |
| [deep-marks-render](../crates/deep-marks-render/src/gpu.rs) | Draws 2D strips, grids and masks into textures. | 2 |
| [deep-groups-render](../crates/deep-groups-render/src/groups.rs) | Composites 2D layers, groups and drawn looks. Only deep-show and the proof binary use it. | 6 |
| [deep-shell](../crates/deep-shell/src/ui/render.rs) | Draws the window and samples textures into it. | 3 |
| [deep-app](../crates/deep-app/src/scene_view.rs) | Draws a live 3D scene on a worker and shows it in the window. | 0 |
| [deep-show](../crates/deep-show/src/export/frames.rs) | Draws frames offscreen, runs exports and hosts the canvas core. | 0 |
| [deep-player](../crates/deep-player/src/gpu.rs) | Draws 3D in the browser in its full build. | 0 |
| [deep-replica](../crates/deep-replica/src/drive/memory.rs) | Reads device memory and process footprint. | 0 |
| [deep-oracle](../crates/deep-oracle/src/metrics.rs) | A new crate. Its blank-picture guard checks the goldens the proof binary draws. | 0 |
| [deep-gpu-layer](../crates/deep-gpu-layer/src/main.rs) | Builds `deep-gpu`, the proof binary that runs the library and renderers in scenarios. Most readings below come from it. | 8 |

The blend formulas, one more shader, live in [deep-canvas](../crates/deep-canvas/src/blend.wgsl). Twenty crates reach deep-gpu in all; without optional dependencies it is eleven.

### The other 71 crates

Names omit `deep-`. The other seven new crates are in bold.

| Work | Packages and handoff |
| --- | --- |
| Session and host | hook uses contracts and local-socket to reach the hub. evidence, supervisor, journey-cdp and js-list run as helpers for the TypeScript packages. panel-runtime, shell-macros and threads support the app. |
| Document | canvas and canvas-seams define the data and the backends. **module-catalog** names the module set each host seals, so the core, the app, the player and the net host can't drift apart. canvas-record, canvas-graph, canvas-cells, canvas-sheet, canvas-vector, canvas-popup, canvas-input and **canvas-geo** (maps) turn a document into views. **canvas-labels** places labels for the graph and the marks. graph and input expose their own programs. |
| Picture | canvas-marks, canvas-drawn, canvas-motion, canvas-effects and canvas-scene3d describe a frame, and effects-source supplies operators. text, math-layout, text-lines and text-render set type, with the fonts and typeset folders outside the workspace. motion tests animation. marks-raster and marks-vello draw on the CPU. |
| Media and delivery | canvas-media, canvas-export, images, pixels, hdr and codecs carry samples and pixels. dieline-reader, lottie-reader and pptx-reader inspect outputs. player-sound plays audio in the browser. |
| Playback | play, logic, catalog, canvas-loop, canvas-sandbox and sandbox-wasmtime advance the world. canvas-physics defines the interface physics-rapier implements, which can call physics-vbd. net and relay connect peers, and **net-host** runs a player bundle as an authoritative server for them. **policy** turns a trained policy into moves. snapshot-bytes, cpu-time and canvas-test-modules support tests. |
| Job tools | bake, tangents, shading-job, lottie, urdf, synth-job, **game-check** and **train** build the WebAssembly that jobs and checks run. |

Eleven crates that are only libraries have no caller in the workspace graph, and each is reached another way: eight are job tools built to WebAssembly, player and player-sound are the web player, and snapshot-bytes is a test dependency of physics-rapier.

### Workspaces and extensions

The CLI reaches 31 of the 38 workspaces. The other seven, buying, checks-exposure, checks-journey, paseo, pi, proof and routing-replay, are entered by tests, benchmarks or agent hosts, as their cards say.

| Responsibility | Where the work goes |
| --- | --- |
| Entry | cli starts hub, which reaches 29 packages. adapters, contracts and otlp normalize inputs, and briefs and workspaces describe the task. |
| Record | archive stores captures through evidence and record. reading, readings and wiki turn them into excerpts, usage and claims. |
| Decisions | asks and resolver-decisions reuse answers, budget tracks charges, github supplies forge data and config-eval replays configurations. |
| Execution | runner and supervisor manage processes, env-local prepares services, and extension-host and leases control tools and shared resources, the GPU among them. |
| Checks | gate asks for checks; checks-command, checks-host, checks-numbers, checks-review and checks-work run them, conformance tests their implementations, and verdicts judges the results. |

The 27 extensions declare 52 jobs, 62 job tools, 119 checks and three sources, and four are channels. Three packages take GPU leases for them: [the hub](../packages/hub/src/heavy.ts), [extension-host's model jobs](../packages/extension-host/src/models.ts) and [env-local's sessions](../packages/env-local/src/stack.ts).

### A canvas core that would not start

On main at `19e3a414dd` the canvas core couldn't start. deep-logic describes two fields of its `race` list in newtons, `N`, and the [form reader](../crates/deep-canvas/src/form.rs) didn't know that unit. It read a choice of words that never closes, so the seal refused the whole module set. Main added the unit while this audit ran, in [PR 6193](https://github.com/windoliver/deepbuild/pull/6193). I found the fault by reading the code and didn't run a core without the fix.

A release build still has a second reason to stop. It starts only when every module has passed the conformance kit at its current shape, and the committed [ledger of those passes](../crates/deep-show/kit-ledger.json) is out of date for six: effects, export, geo, logic, physics and scene3d. [PR 6221](https://github.com/windoliver/deepbuild/pull/6221) renews it. Until that lands, a release `deep-show` refuses to start on main and on this branch.

### Smaller disconnections fixed

- deep-effects-render's [chrome effects](../crates/deep-effects-render/src/chrome.rs) also wrote each operator as Metal shader text that nothing read. That step and its naga feature are gone.
- The cards of deep-shell, deep-gpu, deep-marks-render, deep-effects-render and deep-groups-render now name the files and callers they have. deep-shell's card listed an environment variable the code no longer reads.
- Every crate and package has a card. I checked each one for crates, files and callers that don't exist. Two lines were stale: [deep-canvas-motion's](../crates/deep-canvas-motion/README.md) sent readers to an `ease.rs` that lives in deep-canvas, and [deep-player's](../crates/deep-player/README.md) to a `cxx.rs` that moved to deep-scene3d-render.

## Measuring the changes

Everything here ran on an Apple M5 Max with Metal, while other work kept the machine at one-minute loads between 28 and 200. Each before and after pair ran in the same grant, one right after the other, so read the two numbers in a row against each other and not across tables.

### The rule behind most of it

A 200 × 200 draw into a big render target, µs a pass at the median:

| Pass | 1080p | 4K |
| --- | ---: | ---: |
| Clear the target, then draw | 97 | 260 |
| Load the target, wipe a 200 × 200 square, then draw | 29 | 48 |
| Redraw the whole target | 97 | 290 |

Clearing costs as much as drawing everything, because the GPU works in tiles and a clear touches them all. A pass that keeps the target and draws only its own square touches only that square's tiles, so then the number of passes is what costs.

### 1. A drawn film: shapes that don't touch share their passes

Before, each inked shape cleared and drew a whole-frame target of its own. Now shapes whose areas stay apart are drawn, filled and composited together, and overlapping ones still draw in order ([levels.rs](../crates/deep-groups-render/src/groups/levels.rs)). A frame at 1920 × 1080, milliseconds at the median:

| Film | GPU before | GPU after | CPU before | CPU after |
| --- | ---: | ---: | ---: | ---: |
| 60 inked shapes apart | 114.2 | 4.2 | 165.6 | 3.5 |
| 60 inked shapes overlapping | 78.7 | 10.2 | 89.8 | 12.8 |
| 20 inked shapes | 17.7 | 2.7 | 18.4 | 2.3 |
| paper | 6.4 | 2.0 | 4.3 | 1.7 |
| spatter | 5.1 | 1.6 | 4.0 | 0.9 |
| strokes | 11.5 | 4.6 | 4.4 | 1.7 |
| profiles | 7.0 | 2.8 | 31.1 | 14.1 |
| ink | 3.8 | 1.8 | 2.9 | 1.6 |
| wash | 9.9 | 5.6 | 10.3 | 7.8 |
| targets | 6.2 | 4.6 | 6.0 | 2.6 |
| offset | 2.0 | 1.6 | 1.4 | 1.0 |
| noise | 12.7 | 10.5 | 2.1 | 1.3 |
| light | 8.4 | 7.2 | 14.9 | 14.5 |
| hatch | 5.2 | 5.2 | 10.1 | 10.2 |

The rows after the first three are the [eleven look families](../tests/acceptance/149). Each run leaves out its first 20 frames; that leaves 120 frames for each of the first three rows, at load 52, and 80 for each family, at load 60. All 14 films drew the same bytes before and after.

Fewer whole-frame targets also means less memory. The peak footprint of the whole process, two runs of 12 frames each, fell from 1,015 and 1,093 MB to 670 and 668 for 60 shapes apart, and from 1,379 and 1,204 to 716 and 788 for 60 overlapping. Paper went from about 830 to 690 MB, light from about 970 to 855 and wash from about 980 to 895.

Two kinds of shape still draw one at a time. One needs more than its own coverage, such as a blurred copy or a resist. The other sits under a soft mask, and every soft mask a drawing opens holds a whole canvas of coverage, so a level takes at most one of them.

Later readings, at loads from 81 to 200, kept the big gains (60 shapes apart: 94.8 to 5.2 ms). One short reading at load 192 had wash and strokes slower. Measured again over 160 frames each, both were faster (wash 13.2 to 8.2 ms, strokes 9.2 to 4.7). Hatch's five readings disagree (5.2 to 5.2, 11.3 to 6.6, 7.4 to 8.5, 6.6 to 4.6 and 14.2 to 8.2 ms), so I count it as unchanged.

### 2. The 3D drawing look: one pass for all objects

The look drew every object in a pass of its own. Objects drawn into the same target now share one ([drawn.rs](../crates/deep-effects-render/src/drawn.rs)). Whole frame, milliseconds at the median:

| Scene | Before | After |
| --- | ---: | ---: |
| 1080p, 8 objects | 4.2 | 2.8 |
| 1080p, 32 objects | 4.6 to 8.2 | 4.4 |
| 4K, 8 objects | 9.7 | 9.0 |
| 4K, 32 objects | 13.3 | 10.8 |

One object costs the same as before (3.2 and 3.3 ms). The old build gave two readings for 32 objects at 1080p: 8.2 ms beside the new build, with an 82.6 ms p95, and 4.6 ms in an earlier run on a quieter machine. Take that row as little changed. The other rows hold up: the same earlier run had 8 objects at 4.2 ms too.

### 3. The window: a repaint draws only what touches the change

When part of the window changed, every primitive was still sent to the GPU, then clipped away. Now only those that meet a changed rect are sent ([render.rs](../crates/deep-shell/src/ui/render.rs)). A 3456 × 2234 window with 4,223 primitives and a canvas, milliseconds at the median of 14 rounds, at a load near 100:

| Change | GPU before | GPU after | CPU before | CPU after |
| --- | ---: | ---: | ---: | ---: |
| One row | 0.96 | 0.61 | 2.31 | 0.28 |
| The canvas alone | 1.92 | 1.66 | 2.20 | 0.21 |
| Everything | 3.38 | 3.35 | 2.58 | 2.36 |
| Nothing | 0.54 | 0.44 | 0.06 | 0.07 |

The GPU columns run from submit to done, so they leave out the CPU's encoding. A window where nothing changed takes the same path in both builds, so its 0.1 ms is the noise in this table. Most of the gain is on the CPU, which encoded all 4,223 primitives to repaint 33.

### 4. Text over a live 3D view: only its inked rows go up

A title or caption over a 3D scene arrives as a picture as big as the whole view, mostly clear. Each time a word changed, all of it went to the GPU again. Now the app cuts out the rows that have ink and uploads only those ([painter.rs](../crates/deep-app/src/scene_view/painter.rs)).

The window of section 3 again, with a 520 × 60 caption over its 1776 × 2234 canvas, milliseconds at the median of 14 rounds. Both columns use the new window renderer, so the difference is the overlay's own:

| Overlay | GPU, whole picture | GPU, inked rows | UI thread, whole picture | UI thread, inked rows |
| --- | ---: | ---: | ---: | ---: |
| Words change every frame | 3.58 | 1.94 | 3.72 | 0.40 |
| Words stay the same | 2.12 | 1.82 | 0.23 | 0.23 |

The same window with no overlay takes 1.66 ms on the GPU. A change uploads 125 KB where it uploaded 15.9 MB, and the overlay's textures shrink by as much. Finding and cutting the rows took 0.79 ms for a picture this size, on the view's own thread and not the window's. When ink covers more than half the view, the whole picture goes up as before.

### 5. An exported frame's hash and checks

The frame hash joins its tree 64 nodes at a time in one pass, and the statistics keep the frame for the next comparison instead of copying it ([blake3.wgsl](../crates/deep-gpu/src/blake3.wgsl), [frame_checks.wgsl](../crates/deep-gpu/src/frame_checks.wgsl)). The kernels alone, µs at the median, 24 rounds at loads 29–40:

| Step | 1080p before | 1080p after | 4K before | 4K after |
| --- | ---: | ---: | ---: | ---: |
| Hash of a picture | 545 | 277 | 562 | 221 |
| Hash of noise | 560 | 276 | 965 | 501 |
| Statistics and kept frame, picture | 234 | 120 | 531 | 268 |
| Statistics and kept frame, noise | 233 | 118 | 594 | 264 |

Every answer matched the shader before it and the CPU reference. A 4K hash takes four dispatches where it took 16. These are the kernels, not a whole export. Nothing held the GPU's clock, so compare the two numbers in a pair, not 1080p with 4K.

### What is the same

- 14 drawn films, 12 frames each: identical bytes before and after.
- The 3D drawing look with 1, 8 and 32 objects and an effects scene, 4 frames each: identical.
- A window repainted patch by patch matches one full repaint, and an overlay painted in strips matches the whole picture at four positions and scales.
- The real app, built once with main's app, window and effects crates and once from this branch: a live 3D scene with a title and a caption, and five window fixtures (every part of the window, a card, frosted chrome, a grouped bar and a view slot). Each pair of pictures is the same file, byte for byte.

### Limits

Load was high and uneven, so the medians are steadier than the p95s, and small differences mean little. The 2D and 3D films are test documents drawn by the proof binary, which counts every allocation as no shipped build does, so its CPU columns run high in both builds. Nothing here measures a whole export, a release build's budgets, battery use or other hardware.

The timings and the film comparisons were taken on `85c1b8d843`, before this branch took in main at `6e22670760`. Main changed none of deep-gpu, the 2D crates, deep-effects-render, deep-shell or deep-app in between. The rule that a level takes one soft mask came after them too, and none of the 14 films holds a soft mask.

## What was looked at and left

- **An unchanged window frame** still costs a copy, about half a millisecond of GPU time. [#3516's acceptance test](../tests/acceptance/3626/window.rs) requires that copy.
- **The effects glow** costs about 0.5 ms at both 1080p and 4K, so the number of passes probably sets it. Not measured pass by pass.
- **The 3D renderer's resolve passes** could be one. The session auditing that renderer measured it on four scenes: 0.03 ms at most, inside the noise.
- **Memory:** each effects pass writes a full-size target of its own (66 MB at 4K); two could take turns, but later reads use them.
- **A cropped canvas** clears its whole target before drawing inside the crop, which the rule above says costs about 0.1 ms too much.
- **An exported 2D film with a print look** draws each frame on the GPU, reads it back to lay its caption over it, then uploads it again for the hash and the video conversion ([export.rs](../crates/deep-show/src/export.rs)). Drawing the caption on the GPU would save both copies.
- **An export of a 3D scene with any light but the sun** also works out, every frame, which lights the view's light policy would keep. That evaluates the scene a second time, and no export reads the answer. The [web player](../crates/deep-player/src/play.rs) already skips it, and [export.rs](../crates/deep-show/src/export.rs) could with one line. It would save CPU time and not GPU time, and I haven't timed it or compared exported frames, so it isn't in this change.
- **Icon paths** in the window redraw into a 4× multisampled atlas each time they are damaged.

## What would catch a regression

- [levels.rs](../crates/deep-groups-render/tests/levels.rs): 40 separate inked shapes take as many submissions as 4, 40 under soft masks make as many textures as 4, and shapes drawn together equal each drawn over the last.
- [blake3.rs](../crates/deep-gpu/src/blake3.rs): a 4K hash takes four dispatches, and frames around a workgroup's nodes match the CPU.
- [deep-shell's render tests](../crates/deep-shell/src/ui/render.rs): a repainted row draws only what touches it, and a window repainted patch by patch matches one full repaint.
- [scene_view's tests](../crates/deep-app/src/scene_view/tests.rs): a title and a caption upload under an eighth of the whole picture, and the strips read as the whole picture.
