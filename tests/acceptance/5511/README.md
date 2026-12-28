# Acceptance tests for #5511: GPU validation errors checked at the direct video, EXR and HDR export boundaries

Written first, from issue #5511, the design sections it links (Export, Export: HDR video, Render-back) and those they
lean on, and the base commit `2f4303fcdd` ("Merge pull request #5637 …"), by a job that never saw an implementation.
The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

## What was read

- Issue #5511: its scope table (three routes, each with the draw that runs and the boundary to observe), its three
  criteria and its Proof.
- The base's `crates/deep-show`: `over3d.rs` (`Hub::frame3d` reads the device's raised errors after drawing since
  #5219; `frame3d_bare` and `layers3d` don't), `scene3d.rs` (`Gpu3::draw_texture`, `draw_layers`, `raised`, the plant
  `renderer_raises_validation_error`), `export/{frames,exr,wide,run,work,test_guards,test_tools,tools}.rs`,
  `deep-gpu`'s `device.rs` (a raised error goes to the uncaptured-error callback, which prints
  `deep-gpu: the device raised a <kind> error: <message>` on stderr).
- Suites `5219`, `5219-redraft-ac2`, `231` (the surface hand-off, `work` counters), `518`, `157` (`test.guards`
  items), `1635`, `1635-redraft-ac9`, `3967` (the HDR call, `media_decode` as `rgba32f`), and `501`'s helpers, which
  this suite imports unchanged (`useShow`, `scenario`, `present`, `blake3`, `decodePng`, `bgra`, `none`, `failsNaming`).

## The fixture

Document `01JB501E000000000000000001` (501's `DOC.a`), presented by `deep show` from your shell with
`include: ["issues"]`: profile `scene`, 1280 × 720, 30 fps, `transport.span` three frames (frames 0, 1, 2), a
perspective `camera@1` whose x runs from −1.5 to 1.5 over the three frames by a `cam_x` channel, a `mark.box@1` floor
and a 2 m `mark.box@1` box. No 2D item, overlay, mark, caption or view: every frame is eligible for the bare texture.
`requires: {modules: {scene3d: "^1"}}`. Three moving frames, so no frame is held from the one before it.

The faulted film is the same document plus one `test.guards` item and `"test.guards": "^1"` in `requires`:

    "fault": {"id": "fault", "kind": "test.validation_error@1", "name": "Fault", "order": "a3", "params": {"frame": 1}}

## Readings chosen where the issue leaves a choice

- **How the middle-draw fault is raised** *(chosen)*: a new `test.guards` kind in the `full,test-export-guards`
  build, `test.validation_error@1 {frame: k}`. As frame `k` is drawn, the draw that frame takes makes one invalid call
  on the export's own GPU device, creating a resource labelled `test.validation_error@1 frame <k> <draw>`, so the
  device raises one validation error through its uncaptured-error callback (as base's `renderer_raises_validation_error`
  does), and wgpu's message, printed on stderr, quotes the label. That draw also leaves frame `k`'s color target opaque
  magenta (BGRA `ff 00 ff ff`; linear color `(1, 0, 1, 1)`) in place of the scene, so a faulted picture handed on,
  kept or reused is told apart from the clean one. The item draws nothing else and, unlike `test.redraw@1`,
  `test.nonfinite@1` and `test.device_loss@1`, doesn't send the document's frames through memory: the faulted film
  goes the route the clean film goes.
- **How a test tells which draw ran** *(chosen)*: `<draw>` in that label is `texture` for the bare texture draw
  (`Hub::frame3d_bare`, `Gpu3::draw_texture`), `layers` for the 3D layer draw (`Gpu3::draw_layers`, for the EXR and
  wide writers) and `bytes` for the draw through memory (`Hub::frame3d`). The direct video route must read `texture`,
  EXR and HDR video `layers`. A faulted run whose label reads another draw, or whose stderr names no
  `test.validation_error@1 frame 1`, fails as `unproven:` (it silently took ordinary byte readback, or missed the
  fault), never passes.
- **The device result after drawing**: every `deep-gpu: the device raised a <kind> error:` block on the run's stderr.
  A faulted run must hold the planted label for frame 1 only, kind `validation`, and no other device error. A clean
  control holds none. Timeouts and device loss stay apart: the export must report the code `validation`, not
  `timeout`, `device_lost` or any other.
- **"The export reports `validation` for that frame"**: the export's reply isn't `exported`, and either the reply or
  one of its `issues` holds `"code": "validation"` with `"frame": 1`.
- **How frames handed to each encoder or writer are recorded before compression** *(chosen)*: a new reply field
  `handed` on every reply of an export on these three routes, exported or not: one row `{"frame": k, "blake3": hex}`
  for each frame handed to the encoder or writer, in hand-off order, written as the frame is handed over:
  - direct video: BLAKE3 of the frame's BGRA8 pixels as handed to the encode tool, the receipt's `frame_hashes[k]`;
  - EXR: BLAKE3 of the bytes of the frame file the EXR writer wrote, `00000k.exr`;
  - HDR video: BLAKE3 of the 10-bit planes handed to the wide encoder, the receipt's `frame_hashes[k]`.

  A clean control proves the record against observations the base already makes: the encode tool's own hashes of
  the slots it read (`receipt.encoder.report.frames`), the written PNGs decoded to BGRA8, the EXR files on disk and the
  receipt's `files` SHA-256s, and the receipt's `frame_hashes` for the wide encoder. A failed export's rows are read
  for their frame indices only.
- **Per-frame pixel hashes at each output** (AC1): direct video, BLAKE3 of each written PNG decoded to BGRA8; EXR,
  SHA-256 of each file's `color.R`, `color.G`, `color.B` and `color.A` half-float samples read with the small OpenEXR
  scanline reader in `helpers.ts` (no compression, ZIPS or ZIP); HDR video, SHA-256 of each frame `media_decode`
  gives as `rgba32f`. Three distinct hashes are three distinguishable pictures.
- **How each route is identified**: direct video is a `png_seq` export through the surface tool `test-frames@1.0.0`
  (pinned by `tool` and `brief.tools`, `purpose: "draft"`): the receipt's `handoff` reads `surface` and `work` counts
  3 draws and no frame read back; faulted, the label reads `texture`. EXR is `video.codec: "exr"`: three files of the
  layer draw's channels (`color.RGBA` half, `depth.Z` float, `id.ID` uint, `normal.XYZ` half); faulted, `layers`. HDR
  video is `video: {codec: "hevc", color: "bt2020_pq", bit_depth: 10}` through the build's own VideoToolbox tool: the
  receipt reads `bt2020_pq` at 10 bits; faulted, `layers`.
- **"Empty cache"**: the faulted export is the first export and the first 3D draw of a fresh `deep-show run` process,
  started with an empty `--cache` folder (#1901's kept output) and a fresh evidence folder.
- **"No reusable result contains it"**: after the failed export, the folder its `out` sits in holds nothing (no
  output, no temporary or partial file), the run answers no `receipt` for that `out`, and no kept `.rgba` entry in the
  `--cache` folder is mostly the faulted magenta.
- **"Same device"**: the same `deep-show run` process, which opens its GPU device once. One run presents the faulted
  film, exports it (it must fail on frame 1), presents the clean film again under the same document ID and exports it
  to the same `out`. Its frame indices, per-frame pixel hashes at the output, frames at the boundary and `handed`
  rows must equal the clean control's from its own fresh process, and the run's stderr may hold no device error but
  the planted one.

## The planted program

| Name | Reached by | Wrong behaviour | Criteria |
|---|---|---|---|
| `export_ignores_raised_errors` | the scenario's top-level `"planted"` | the bare texture draw and the layer draws for the EXR and wide writers skip reading the device's raised errors after drawing, so the faulted frame 1 (magenta) is handed on and the export finishes. It keeps every route as the shipped program picks it: unlike other planted programs it doesn't send the frames through memory. | AC2 |

Each route's AC2 twin test runs the AC2 check under it; the check must fail, a failure naming frame 1.

## Tests

| File | Route | Tests |
|---|---|---|
| `direct-video.test.ts` | direct video | AC1 clean control; AC2 fault on frame 1; AC2 twin; AC3 clean after fault |
| `exr.test.ts` | EXR | the same four |
| `hdr-video.test.ts` | HDR video | the same four |

AC1 and AC3 share one clean control a file, run once in its own process. Each run prints one `[5511]` line with its
route, its device errors and its output, so the three observations of every run show together.

A missing adapter or encoder reads `BLOCKED:` (a reply `blocked`, a code naming an adapter, GPU, encoder or tool, or
`export.color_unsupported` on `tool`); so do the direct and HDR video routes off macOS.

## Build and run

One build, `cargo build --locked --bin deep-show --no-default-features --features full,test-export-guards,test-encode-tools`
(501's `useShow`), into `$CARGO_TARGET_DIR` or `target/`, copied out per file. After `npm ci`:

    PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
      node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run \
      --root tests/acceptance/5511 --testTimeout=600000 --no-file-parallelism <file>

Typecheck: `node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/5511/tsconfig.json`.

## At the base

`BASE-FAILURE.txt` is one run of all three files at `2f4303fcdd` on an Apple silicon Mac: 12 of 12 fail, none passes.
AC1 fails on each route only for the missing `handed` record (everything else the clean control checks holds there);
AC2 because the base skips the unregistered `test.validation_error@1` item and exports all three frames; the twins
because the base has no `export_ignores_raised_errors` (`bad_input`); AC3 on its control's missing record. On that
Mac the three routes' outputs were bit-identical across two processes at the base, so AC3 compares them exactly.
