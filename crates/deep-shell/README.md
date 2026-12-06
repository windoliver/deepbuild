# deep-shell

## What it is for

Issue #4382's spike: the app shell drawn without GPUI, on winit, the workspace's wgpu 30, taffy 0.14, deep-text and AccessKit. It draws the window's two regions: the list of 1,000 session rows, and the page with the question card and the box. Only damaged views are drawn again, into a kept frame that is then copied to the window, so moving the pointer between rows repaints those two rows and a still window draws nothing. Layers sit in bands (canvas, panel, overlay, card); only this crate can make a card-band layer, so nothing paints over the question card or takes its input. Each element reaches AccessKit with a stable id (`row/<id>`, `card`, `box`, `list`, `page`, `window`), and each row with its position, set size and row index. The `deep-shell` binary opens the window. With `DEEP_APP_EXIT_AFTER_FIRST_FRAME` it prints `first-frame-ms` and quits, as `deep-app` does, so `docs/spikes/4382/measure.mjs` measures both the same way. `DEEP_SHELL_LOG_FRAMES` prints one line per frame drawn. The readings are in `docs/spikes/4382/README.md`.

## Where new code goes

- Layout of the regions in `src/layout.rs`, rows, hover, damage and frames in `src/shell.rs`, bands in `src/bands.rs`, the accessibility tree in `src/access.rs`, what each view draws in `src/paint.rs`, and the GPU in `src/gpu.rs` with its shader in `src/shell.wgsl`.
- The window and its events go in `src/main.rs`.

## What it may import

`deep-text` and `deep-fonts` through their public entries, plus `taffy`, `wgpu`, `winit`, `accesskit` and `accesskit_winit`. It imports nothing from `deep-app` or GPUI.

## Deviations

None.
