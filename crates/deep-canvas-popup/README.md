# deep-canvas-popup

## What it is for

The popup canvas module, `popup@1` (#829; design: Constraint, Geometry audit, Control sweep, Export): paper pop-ups. It owns the `spread@1` and `card@1` kinds, the `glued` entry of the core's `constraint@1` and the `dieline` entry of `export.target@1`. A spread is two pages hinged at the gutter and opened by its `angle`, 0° closed to 180° flat. A card is a flat outline with fold lines and glue tabs. `glued` poses each card from its glue lines and the spread's angle in closed form, for a parallel fold and a V-fold, and refuses any other card at check, naming it. deep-show reads the poses for `geometry`, sweeps the angle in the geometry audit, writes the dieline's files and reads them back.

## Where new code goes

- `src/fold.rs`: the two closed forms. A parallel fold is a parallelogram on its glue lines; a V-fold's middle fold is the gutter turned half a turn about the bisector of its glue lines. `stands` solves a spread's cards, bases first; `Stand::place` puts a point of the flat card in the world, over `f64` or over an interval; `Stand::regions` cuts an outline at its folds.
- `src/model.rs`: a document's spreads and cards read from its items and `glued` constraints (`book`), and what was refused.
- `src/audit.rs`: what the fold check reads: each card's sheets at an angle, how far they can travel over a stretch of angles (the closed forms' interval form), the closed book's footprint and the thickest stack of calipers.
- `src/dieline.rs`: the export's options, the pieces packed onto sheets at 1:1, the gluing order, and the SVG and PDF writers. No file is read or written here.
- `src/module.rs`: the manifest, the kinds, the check rule, the registry entries and the kit fixtures.
- `src/num.rs`: the one arithmetic the closed forms run on, `f64` through deep-canvas's `ops` and `Iv` through its interval forms.
- The acceptance tests are in `tests/acceptance/829`.

## What it may import

A canvas module crate. It reaches the core through `deep-canvas`, by crate name only, plus `serde_json`. Its name puts it under `scripts/canvas-lint.mjs`: every transcendental goes through deep-canvas's `ops` module on pinned libm. No GPU crate, no codec, no file system: deep-show reads the art, writes the files and runs the reader.

## Deviations

- The decisions the design leaves open are in `docs/adr/0035-paper-popups.md`.
