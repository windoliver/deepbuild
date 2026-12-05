# deep-fonts

## What it is for

The font folder's reader (#4394). deep-text holds each bundled face's SHA-256 and checks the bytes it is handed; this crate hands them over. A face is mapped from `fonts/<file>` beside the running binary the first time a text needs it, and kept for the process's life. It looks in `fonts` beside the binary as run, then beside it with links resolved (the npm install links `deep-show` from the hub's `dist`), and in a macOS app's `Contents/Resources/fonts`. A binary with no folder beside it, as `cargo` leaves one under `target/` or a test copies one to a temporary folder, reads the checkout's `crates/deep-text/fonts`. Any binary or test that references the crate (`use deep_fonts as _;`) gets the reader before `main`, through a `ctor` constructor that calls `deep_text::set_reader`.

`plant_system_fallback` is #4394 AC3's planted loader: a missing `NotoSansSC` face read from the system's Arial Unicode, which `system_path` then names. Only `deep-canvas-render`'s planted `font_system_fallback` line sets it.

## Where new code goes

- `src/lib.rs`: finding and mapping the folder's files. Checking them, and anything a check reads, goes in deep-text.

## What it may import

deep-text, `memmap2` and `ctor`. The canvas lint keeps the filesystem out of deep-text and the canvas crates, so this crate sits outside its scope and only binary roots and tests in scope may name it (`scripts/canvas-lint.mjs`). It is no workspace member (the root `Cargo.toml` excludes it), so clippy reads it as a dependency rather than with the scope's forbidden lints. On wasm32 it is empty: the web player's page provides its faces (docs/adr/0069).

## Deviations

- The checkout fallback compiles the checkout's path into the binary, so a binary moved away from its folder still draws on the machine that built it. A shipped binary always has its folder beside it, so it never reaches that path.
