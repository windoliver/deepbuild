# deep-canvas-vector

## What it is for

The vector canvas module (issue #398, `vector@1`): SVG imported as static paths whose colors map to roles and whose ids become parts a channel can key, internal `<use>` and `<defs>` resolved, `<style>` rules cascaded, `<clipPath>`, `<mask>`, `<pattern>` and `<marker>` drawn (#1175), and formulas written on term by term. A live formula (#4378) is a vector item's `formula`, typeset by deep-math-layout in the vector module's per-frame `glyphs` operator at the values its channels and drivers set, drawn as an import's parts and paths with no SVG text. A vector item draws as marks2d's own items (a group per part, a path per drawn element, and a shape `mask@1` over a hidden path per clip region, with a group at the region's opacity), built from the item as evaluated at a time. deep-show registers the module; `deep-canvas-render`'s `check`, `raster` and `geometry` are its proof surface.

## Where new code goes

- The SVG import (the closed list of elements, refusals, transforms, paths, colors, the style sheet's cascade, clip regions from clip paths, masks, pattern tiles and marker viewports) goes in `src/svg.rs`.
- Placement, parts, the write and the items a vector draws as go in `src/lower.rs`.
- The live formula's parts and paths go in `src/formula.rs`.
- The import's issues over a document go in `src/lib.rs`; the manifest and its fixture in `src/module.rs`.
- The acceptance tests are in `tests/acceptance/398` and `tests/acceptance/1175`.

## What it may import

A canvas module crate. It reaches the core through `deep-canvas` and marks through `deep-canvas-marks`, by crate name only, typesets live formulas through deep-math-layout, and uses third-party crates listed in `lint/canvas/crates.json` (roxmltree reads the XML; no float math). Its name puts it under `scripts/canvas-lint.mjs`: every number its geometry computes goes through deep-canvas's ops module. It reads no file: the caller hands it an SVG's bytes by sha256, and the math font a live formula is set in is the typeset plug-in's, compiled into native builds (a WebAssembly build has none and refuses a live formula with `asset_missing`).

## Deviations

A `<mask>` draws only when its children are solid-filled shapes that don't overlap (each becomes a clip at its luminance); any other mask, an even-odd clip rule, a pattern whose tiles show past their cells and a marker or pattern with a non-default `preserveAspectRatio` are named in an issue, never drawn wrong.
