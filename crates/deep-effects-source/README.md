# deep-effects-source

## What it is for

The front end for operators a pack or an agent writes in the WGSL or GLSL subset (#205): naga parses the source, and `lower` turns the entry function into steps of the public op table, line by line, refusing what has no step. `lower_function` does the same for a step function, and `as_written` builds the module test code runs beside the lowered graph. A host lends `lower` and `lower_function` to deep-canvas-effects through `deep_canvas_effects::source::FrontEnd` at the seal (#4299), so the canvas crates never link naga.

## Where new code goes

- `src/lib.rs`: the prelude, the parse and the entry's lowering, and step functions. `src/lower.rs` and `src/lower/loops.rs`: statement by statement, loops to `repeat`. `src/text.rs`: line and column scanning. `src/written.rs`: the as-written module.
- The operator check, the canonical form and the source's types (`Dialect`, `Plants`, `Lowered`) stay in deep-canvas-effects.

## What it may import

deep-canvas-effects through its crate root, naga's WGSL and GLSL front ends, and serde_json. No GPU, no GPUI and no app crate.

## Deviations

None.
