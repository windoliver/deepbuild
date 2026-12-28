# deep-shell

## What it is for

The app shell, drawn without GPUI (#4382): a GPUI-shaped `ui` module on winit, the workspace's wgpu 30, taffy 0.14, deep-text and AccessKit. Views, entities, elements, `div`, text, lists, images, SVG, canvases, inputs, docks, menus, key bindings, prompts and tooltips keep GPUI's names and shapes, so deep-app, deep-replica and deep-show moved across by renaming paths. Only damaged views are drawn again, into a kept frame that is then copied to the window, so moving the pointer between rows repaints those two rows and a still window draws nothing. Paint sits in bands (canvas, panel, overlay, card): the prompt paints last in the card band and takes the input under it, and the tooltip is dropped while a prompt shows. Each element reaches AccessKit with a stable id, and list rows with their position, set size and row index. A scrolling `div`, `uniform_list` or `list` paints its content at its offset rounded to the nearest device pixel, so text keeps its place in its row, while the offset it keeps stays exact, so slow wheel deltas still add up (#1549). GPU views share the shell's one wgpu device. The `deep-shell` binary opens a 1,000-row window; with `DEEP_APP_EXIT_AFTER_FIRST_FRAME` it prints `first-frame-ms` and quits, as `deep-app` does.

## Where new code goes

- Each GPUI part in the `src/ui/` file of the same name: `app.rs`, `window.rs`, `element.rs`, `div.rs`, `style.rs`, `layout.rs`, `scene.rs`, `render.rs` with its shader in `ui.wgsl`, `platform.rs` for the winit loop, `access.rs` for the AccessKit tree, and `test.rs` for the test contexts.
- The window's GPU work beside `render.rs`: `chrome_render.rs` runs the app's chrome effects as WGSL from deep-effects-render, `path_atlas.rs` rasterizes icons and paths, `gpu_surfaces.rs` samples another crate's textures in place, and every submission goes through `gpu_ledger.rs`, which counts it by name (#3626).
- Bands in `src/bands.rs`. The demo window in `src/main.rs`.

## What it may import

`deep-text`, `deep-fonts`, `deep-canvas`, `deep-canvas-marks`, `deep-gpu` and `deep-shell-macros` through their public entries, plus `taffy`, `wgpu`, `winit`, `accesskit`, `tiny-skia` and `roxmltree` (svg() reads the app's artwork itself, #4980); AccessKit's platform adapters `accesskit_unix` on Linux and `accesskit_windows` on Windows; on macOS `objc2` and AppKit for the menu bar, activation and the AccessKit adapter, which reads the tree through `accesskit_consumer`. It imports nothing from `deep-app` or GPUI.

## Deviations

- Code ported from Zed's GPUI keeps Zed's Apache-2.0 notice at the top of the receiving file.
- `src/ui/access_mac/` is AccessKit's macOS adapter (accesskit_macos 0.27.2, MIT OR Apache-2.0) ported to objc2 0.6, so the lock holds one objc2; each file keeps AccessKit's notice. It adds a row's AXIndex (#1477) and a live region's own AXARIALive politeness (#3232).
- One proc macro, `#[deep_shell::ui::test]` from deep-shell-macros, for GPUI's `#[gpui::test]`; actions use `impl_action!` and elements implement `IntoElement` by hand.
