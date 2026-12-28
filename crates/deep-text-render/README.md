# deep-text-render

## What it is for

`deep-text-render render`, the proof surface for canvas text (#390): JSON lines in, each a card and its labels drawn headless with deep-shell's offscreen wgpu renderer at scale 1, each label drawn from the canvas's atlas as tinted glyphs, written as a PNG with a report of what was drawn. Off macOS every line answers `unsupported_platform`. tests/acceptance/390 drives it.

## Where new code goes

- `src/main.rs`: the whole binary, request parsing and the macOS renderer.
- Tests: `tests/frame.rs` (macOS only) drives the built binary.
- Labels are painted by `deep_shell::ui::label` and shaped by deep-text.

## What it may import

The headless context comes from deep-shell, and deep-pixels turns its captures into PNGs. The renderer uses deep-shell, deep-fonts and deep-text. The canvas text rules in `scripts/text-lint.mjs` apply here.

## Deviations

None.
