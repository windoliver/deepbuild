# deep-show

## What it is for

The canvas side behind deep_show (#393). `deep-show run` plays a scenario of deep_show and `deep show` calls against the hub's canvas side (writer layers, revisions, checks and Vello CPU render-back snapshots), `screen` and `live` draw the window on macOS, and the hub runs `deep-show canvas` long-lived as its canvas core (packages/hub/src/canvas.ts). It also holds the canvas conformance kit (#138), the scheduler's worker threads (#857), terminals (`serve`, `host`, #402) and the other calls the canvas acceptance READMEs name.

## Where new code goes

- `src/main.rs`: subcommands, scenario parsing and the build set's module list (`modules`); each call family in its own module (`hub.rs`, `shared.rs`, `frames.rs`, `snapshot.rs`, `scene3d.rs`, `input.rs`, `ring.rs`, `terminal.rs`, `packs.rs`, `verdict.rs`, `capture.rs` and the rest).
- `src/export/`: the export's parts beside `src/export.rs`; #518's are `tools.rs` (the encode job kind's tools: the build's own, the hub's `job_tools`, a test build's), `program.rs` (a plug-in's encode tool run as its own process, its window of `frame_delay` + 2 frames and its 10 s deadline), `planes.rs` (`frame_planes`, the GPU conversion pass on given frames) `qualify.rs` (`encode_qualify`, the kind's qualification of one tool) and, in a `test-encode-tools` build on macOS, `test_tools.rs` (the native test tools that take GPU surfaces, this binary run as `test-encode-tool`). #1042's, for the web player's bundle, are `sources.rs` (the public sources an export declares, each asked once with no key, and the refusal of one that answers only with a key) and `subset.rs` (the characters a piece's text can show, and each bundled face subset to them). #1635's `exr.rs` is the `exr` target scene3d fills in `export.target@1`: our own OpenEXR writer (one scanline part, ZIP, data window = display window = the frame) of the 3D frame's targets before the tone map, as the channels `color.R`, `color.G`, `color.B`, `color.A` (half), `depth.Z` (32-bit float, the depth target's own bits), `normal.X`, `normal.Y`, `normal.Z` (half) and `id.ID` (32-bit unsigned, the object-ID target), a still at `out` and a range as `out/<frame:06>.exr`; each file is read back by the `exr` crate, never the writer, and held to the frame's GPU readbacks. Its color layer carries the frame's exposure. #1783's `mattes.rs` reads the export's `mattes` (at most 8, each `{name, items}` or `{name, material}`, refused at check by name) and draws each one's coverage: at every sub-sample of the look's `samples`, over the shutter under `vary: time` or motion blur by samples, a one-sample renderer draws the scene with each solid an unlit mask in its own opacity over black, three mattes a draw, so a see-through surface counts the share the frame's own compositing gives it. `exr.rs` writes each as the half channel `matte.<name>.A` and a `manifest` string in the header, `{ids: {<ID value>: <item>}, mattes: [<as asked>]}`, which its reader checks against the ID and matte layers.
- The [export loop](src/export/frames.rs) reuses held frames and sends new ones through the [GPU conversion](../deep-gpu/src/nv12.rs) for 4:2:0 codecs. [The encoder feed](src/export/feed.rs) hands over a surface slot or copies the planes through memory. [Fidelity](src/export/fidelity.rs) checks the delivery against a fresh drawing.
- `src/kit/`: the conformance kit's parts; its test canvas modules go in `src/kit/modules.rs`, each under its own `test-kit-*` feature.
- Test canvas modules and planted twins that need statics or threads live here behind a `test-*` feature (`src/planted.rs`, `src/test_threads.rs`, `src/twins.rs`); others go in crates/deep-canvas-test-modules.
- `src/physics.rs` builds the physics module on the Rapier backend this binary links, and `src/test_sim.rs` lists the modules of the `test-sim-*` builds, so neither grows `src/main.rs`.
- Tests: `#[cfg(test)]` modules beside the code, `tests/*.rs` driving `deep-show run`, and the acceptance suites in tests/acceptance/<issue>.
- Generated, never hand-edited: `kit-ledger.json` (by `node scripts/canvas-kit.mjs`) and `schedule/modules/*.json` (by the kit's `schedule` part under `DEEP_KIT_WRITE_SCHEDULE`, when missing). `schedule/<set>.json` are committed snapshots of the sealed plan; a test in `src/main.rs` fails and prints the plan when they drift.
- Canvas logic (operators, checks, the scheduler's plan) belongs in the deep-canvas* crates; this crate hosts, threads and draws it.

## What it may import

The host links the canvas and render crates, deep-gpu, deep-effects-source, deep-marks-vello, deep-marks-raster, deep-text, deep-fonts, deep-images, deep-pixels and deep-codecs. It checks exports with deep-lottie-reader (`deep-show lottie-reader`, #162), deep-dieline-reader and deep-pptx-reader. On macOS deep-replica and deep-shell supply the headless window and labels.

Playback uses deep-play, deep-logic, deep-sandbox-wasmtime and deep-physics-rapier. The network uses deep-net and deep-relay. The host uses deep-local-socket for the GPU lease, deep-threads for scheduling, deep-cpu-time for readings and libc for terminals and processes. The canvas text rules in `scripts/text-lint.mjs` apply here.

## Deviations

- `build.rs`: embeds the kit's ledger (`DEEP_KIT_LEDGER`, else `kit-ledger.json`) so a release build's seal refuses every canvas module the kit didn't pass, and records the Cargo profile and toolchain the `costs` call reports.
- `src/workers.rs`: the scheduler's worker threads live here because the canvas core starts no thread and reads no machine.
- `src/kit/modules.rs`: the kit's test canvas modules live here, not in deep-canvas-test-modules, because some keep values in statics, which the canvas lint keeps out of every deep-canvas* crate.
- `src/planted.rs`: #387's planted operator reads the look's accent from a static, which the canvas lint keeps out of the deep-canvas* crates, so it lives here under `test-accent`.
- `src/main.rs`: the counting global allocator (an `unsafe impl` over the system allocator) counts allocations only while a count is on, for #387's "the scheduler allocates nothing per frame after warm-up".
