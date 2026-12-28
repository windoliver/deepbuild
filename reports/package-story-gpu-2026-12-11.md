# Where a frame goes in DeepBuild

Converting a 1080p frame for the encoder took **85 µs of GPU time** at the median on this Mac, down from 203 µs. At 4K the converter held **23.75 MiB less** on the surface path. The new pass matched the CPU reference across 98 frames, including every 8-bit RGB color. [See the measurements and limits](#measuring-the-conversion).

The same scene can reach a window, a web player or a video encoder. Only the last of those needs the conversion measured here. Ten crates import the GPU library. Only [deep-show](../crates/deep-show/src/export/frames.rs) calls its NV12 converter, and a held frame can skip the conversion entirely.

## From the command to a frame

1. **Choose the output.** The [CLI entry](../packages/hub/src/canvas.ts) for `deep export --still` writes a PNG. A document with packs goes through the hub for access to the pinned assets. An ordinary still runs locally. Neither measures movie delivery. The native [scenario reader](../crates/deep-show/src/main.rs) and [dispatcher](../crates/deep-show/src/hub.rs) expose film export, tool qualification and `frame_planes` as separate calls.
2. **Choose a tool.** [Encode](../packages/jobs/encode/index.ts) registers the job and its VideoToolbox and PNG tools. The [extension host](../packages/extension-host/src/jobs.ts) sends a qualification request through the [hub](../packages/hub/src/hub-canvas.ts), which adds the candidate tools to the world seen by `deep-show canvas`. [The native registry](../crates/deep-show/src/export/tools.rs) also supplies built-in tools. Its 4:2:0 branch selects H.264, HEVC, AV1 and VP9. A codec on that list still needs a qualified tool.
3. **Take the GPU lease.** [Export](../crates/deep-show/src/export/run.rs) requests exclusive use. [The lease client](../crates/deep-show/src/kit/lease.rs) reaches [the hub queue](../packages/hub/src/heavy.ts) over the local socket, or uses a file when there is no hub. Render-back can share the GPU. Once an exclusive request is waiting, a later shared request queues behind it.
4. **Draw and identify the frame.** [Frame evaluation](../crates/deep-show/src/export/frames.rs) checks whether the previous frame still holds. For a new frame, [the bare 3D path](../crates/deep-show/src/over3d.rs) can keep an aligned BGRA8 texture on the device when no overlay needs compositing. Other frames can start from bytes in memory. [BLAKE3](../crates/deep-gpu/src/blake3.rs), [frame checks](../crates/deep-gpu/src/frame_checks.rs) and [conversion](../crates/deep-gpu/src/nv12.rs) read the same canonical input. The digest identifies the raw image. That digest plus the conversion version identifies the planes.
5. **Hand over and check.** The [codec helper](../crates/deep-codecs) runs in a separate process. A compatible macOS encoder can take an [IOSurface](../crates/deep-gpu/src/export_slot.rs) with one full-size brightness texture and one half-width, half-height color texture. [The feed](../crates/deep-show/src/export/feed.rs) coordinates slot ownership. The copy route reads the planes through memory. [Delivery fidelity](../crates/deep-show/src/export/fidelity.rs) decodes the file and compares it with newly drawn references. Matching planes alone says nothing about the final file's audio, timing or color tags.

## Which packages actually touch the GPU

I compared the [package directory](package-map-2026-12-11.md) in both directions with the manifests at `36794ee3fe`. The 38 npm workspaces have 130 local production dependencies and the 77 Rust crates have 312, including optional and target-specific paths. Both graphs sort without cycles. The directory also accounts for all 22 installable extensions. The scan checked declarations against imports in TypeScript and names in Rust source, then followed the GPU calls below. A source match alone cannot tell whether a particular build executes the code. The merge from `31c4d7b75b` left the package manifests and the measured converter unchanged.

### The GPU library and its ten direct callers

| Crate | Where the connection leads | WGSL files under src |
| --- | --- | ---: |
| [deep-gpu](../crates/deep-gpu/src/lib.rs) | Owns the device, queue, memory readings, view slots, frame checks and conversion. | 5 |
| [deep-scene3d-render](../crates/deep-scene3d-render/src/renderer.rs) | Draws evaluated geometry, including shadows, depth and object IDs. | 65 |
| [deep-effects-render](../crates/deep-effects-render/src/frame.rs) | Runs post passes for the app, the player, deep-show and the proof binary. | 7 |
| [deep-marks-render](../crates/deep-marks-render/src/gpu.rs) | Draws 2D strips, grids and masks into textures. | 2 |
| [deep-groups-render](../crates/deep-groups-render/src/groups.rs) | Composites isolated groups and applies effects to the results. | 6 |
| [deep-shell](../crates/deep-shell/src/ui/render.rs) | Draws the window and samples textures. | 3 |
| [deep-app](../crates/deep-app/src/scene_view.rs) | Renders a live scene on a worker. The view watches, paints and releases its slots. This connects the view that the [November audit](package-story-gpu-2026-11-13.md) found only in the proof binary. | 0 |
| [deep-replica](../crates/deep-replica/src/drive/memory.rs) | Reads device memory and process footprint directly. The app and shell handle the drawing. | 0 |
| [deep-player](../crates/deep-player/src/gpu.rs) | Its full build draws 3D through WebGPU. The figure and game2d sets omit that path. | 0 |
| [deep-show](../crates/deep-show/src/scene3d.rs) | Draws offscreen, runs exports and hosts the canvas core. | 0 |
| [deep-gpu-layer](../crates/deep-gpu-layer/src/main.rs) | Builds the `deep-gpu` executable that exercises the library and renderers in scenarios. | 8 |

The file counts omit generated and inline shaders. The [blend formulas](../crates/deep-canvas/src/blend.wgsl) live separately in the canvas core. Use pass timestamps to measure GPU work.

### The other 66 crates

Names below omit `deep-`. The [directory](package-map-2026-12-11.md#rust-crates) gives the direct dependencies and callers for each. Of 17 crates with a direct or indirect dependency on the GPU library, ten retain a path when optional dependencies are excluded. Nine declare it directly and text-render reaches it through shell and replica. In particular, enabling [pixels' shell feature](../crates/deep-pixels/Cargo.toml) can add a path to the GPU library for a codec without running a GPU conversion.

| Work | Packages and handoff |
| --- | --- |
| Session and host | hook uses contracts and local-socket to reach the hub. The TypeScript packages invoke evidence, supervisor, journey-cdp and js-list as separate helpers. panel-runtime, shell-macros and threads support hosting and drawing the app. |
| Document | canvas and canvas-seams define the data and backend contracts. canvas-record, canvas-graph, canvas-cells, canvas-sheet, canvas-vector, canvas-popup and canvas-input turn document state into views and interactions. graph and input expose their own programs. |
| Picture | canvas-marks, canvas-drawn, canvas-motion, canvas-effects and canvas-scene3d describe a frame. effects-source supplies operators. fonts, text, math-layout, text-lines and text-render produce and exercise the typography. motion exercises animation. marks-raster and marks-vello supply CPU drawing. |
| Media and delivery | canvas-media, canvas-export, images, pixels, hdr and codecs carry samples and pixels. The dieline-reader, lottie-reader and pptx-reader inspect outputs. player-sound supplies browser audio. |
| Playback | play, logic, catalog, canvas-loop, canvas-sandbox and sandbox-wasmtime advance the world. canvas-physics defines the interface for physics-rapier, which can call physics-vbd. snapshot-bytes supports tests. net and relay connect peers. cpu-time supplies timings. canvas-test-modules supplies fixtures. |
| Job tools | The builds for bake, tangents, shading-job, typeset, lottie, urdf and synth-job supply tools or checks used by extensions. |

### Workspaces and extensions

The [workspace directory](package-map-2026-12-11.md#npm-workspaces) lists each dependency and its [individual role](package-story-cpu-2026-12-11.md#the-38-workspaces). The CLI's dependency graph reaches 31 workspaces including itself. The last row lists the seven outside that graph.

| Responsibility | Where the work goes |
| --- | --- |
| Entry | cli dispatches to hub. adapters, contracts and otlp normalize inputs. briefs and workspaces describe the task and its context. |
| Record | archive stores captured material through evidence and record. reading retrieves source slices. readings computes usage and timing. wiki indexes sourced claims. |
| Decisions | asks and resolver-decisions record and reuse answers. budget tracks charges. github supplies forge data. config-eval replays configurations. |
| Execution | runner and supervisor manage processes. env-local prepares local services. extension-host and leases control access to tools and shared resources. |
| Checks | gate requests checks. checks-command, checks-host, checks-numbers, checks-review and checks-work supply kinds. conformance tests implementations against contracts. verdicts judges the results. |
| Other entry points | pi and paseo run in agent hosts. buying, routing-replay, proof, checks-exposure and checks-journey have separate callers in tests or benchmarks. |

The workspace build produced 585 JavaScript modules outside test files. Following literal imports and re-exports found no cycle. Of the 130 declared edges, 89 appear as static imports or re-exports, 13 appear only as dynamic imports and 28 disappear during compilation. Counting both static and dynamic paths, the CLI entry reaches 512 modules. The [canvas command](../packages/hub/src/canvas.ts) reaches 64 in six packages. The [GPU lease queue](../packages/hub/src/heavy.ts) reaches 98 in nine. These are possible paths, so a single command can load fewer.

The hub, leases and extension-host coordinate device access. [Model jobs](../packages/extension-host/src/models.ts) also request GPU leases. [Environment setup](../packages/env-local/src/stack.ts) recognizes GPU resources, and [doctor](../packages/hub/src/canvas-doctor.ts) probes the native tools. The record, gate and verdicts keep the result independent of the agent's description of its work.

All 22 package folders matched the [extension host's digest](../packages/extension-host/src/digest.ts). The [extension manifests](package-map-2026-12-11.md#installable-extensions) declare 45 jobs, 52 job tools, 90 checks and three sources. The chat, email, paseo and text channels carry notices and answers. The gmail and linear packages supply work items. Of the 13 job packages, import, asset-tools, meshgen, unwrap, bake and engine prepare assets. Speech, face-track, foley, score, typeset and bakes supply media, outlines and timing. Encode handles delivery. Catalog, lipsync and playtest provide checks. A declared tool still needs to be installed, qualified where required and selected.

## Measuring the conversion

The [NV12 shader](../crates/deep-gpu/src/nv12.wgsl) converts BGRA pixels to brightness (Y) and color (CbCr) with integer arithmetic. The original read each pixel once for Y and again for CbCr. Both single-pass variants compute them together. The first loops over individual pixels. The faster one loads pairs of adjacent pixels and works on two 2×2 blocks per invocation. Each invocation writes two words of Y and one of interleaved CbCr. A missing second block contributes zero bits, so a width of 258 produces two valid bytes in the last word of each row, with zero padding.

### GPU time per converted frame

| Size | Two passes, median / p95 | One pass in a loop | One pass with paired loads | Median reduction vs two passes |
| --- | ---: | ---: | ---: | ---: |
| 1920 × 1080 | 203.21 / 507.37 µs | 118.71 / 249.92 µs | 84.92 / 216.00 µs | 58.2% |
| 3840 × 2160 | 192.96 / 767.83 µs | 116.46 / 433.71 µs | 104.54 / 162.46 µs | 45.8% |

One comparison on the Apple M5 Max, Metal, with one-minute system load 202.59. A temporary Rust benchmark used the same device and input buffer for all three variants, a separate destination per variant and the same padded stride. After four warm-up rounds it rotated the starting variant over 96 rounds at each size. [Pass timestamps](../crates/deep-gpu/src/stamps.rs) measured each dispatch, summing the two durations for the original. All 576 samples had positive, ordered timestamps. The final output of each variant at each size matched the [integer CPU reference](../crates/deep-gpu/src/frame_checks.rs) byte for byte, including a separate zero-padding check.

The measured work excludes rendering, hashes, checks, slot copies, readback and the encoder. The baseline median at 4K came in below 1080p under load. Compare variants within a row. These readings cannot predict total export time, idle power or a release budget. The shader reads each pair of pixels once, halving the logical input bytes from 16,588,800 to 8,294,400 at 1080p. Cache traffic was not measured.

### Device memory held by the converter

| Size | Surface before | Surface after | Immediate copy before | Immediate copy after |
| --- | ---: | ---: | ---: | ---: |
| 1920 × 1080 | 9,977,856 B | 3,325,952 B | 9,977,856 B | 6,651,904 B |
| 3840 × 2160 | 37,355,520 B | 12,451,840 B | 37,355,520 B | 24,903,680 B |

I measured the change in [Metal's currentAllocatedSize](../crates/deep-gpu/src/memory.rs) from immediately before binding the converter to a frame. The device, hash buffers, pipelines and IOSurface slot already existed. The probe submitted and waited for four conversions into that slot, then took three copies with `after_push` and `finish` paired as deep-show calls them. One-minute loads were 290.10 before and 185.33 after.

The surface path retains only the output buffer and layout. Each copy needs somewhere to map the result for the CPU. The first copy allocates one buffer and subsequent copies reuse it. A second buffer is allocated only if the previous copy is still pending. Both then stay available until the converter goes away. The encoder's own surface ring is separate and unchanged.

### What would catch a regression

- The [allocation test](../crates/deep-gpu/src/nv12.rs) failed first on the original implementation in the test-only commit `691efa6401`. It measured two pipelines, two bind groups and two readback buffers where one, one and zero were expected. With the change it also checks immediate and overlapping reads. The original three tests check multiple successive frames, texture copies and deliberately incorrect chroma rounding. All four passed on Metal.
- A separate probe drove the public converter on the ten 1080p frames of the [color ramp](../tests/acceptance/518/nv12.ts) and 88 seeded frames. The latter cross widths from 2 to 4,098 pixels around word, row and workgroup boundaries with heights 2, 6, 22 and 128. Every one of the 36,839,400 output bytes matched the TypeScript reference. The conversion version remains 1.
- Run the focused Rust checks with `scripts/lease node scripts/throttle.mjs test --wait 15 -- cargo test --locked -p deep-gpu --lib nv12::tests`. The [full film test](../tests/acceptance/518/planes.test.ts), software adapter and other platforms were outside this measurement. No end-to-end export speedup or release verdict follows from these results.
