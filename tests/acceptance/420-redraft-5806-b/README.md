# #420 AC8, blind redraft for #5806 (b)

Final blind redraft of #420's AC8 for #5806.

## The criterion

`#420.34e8fe7a`: "For every schema path of every scene3d and building kind, a patch changing only that path followed by one frame equals a clean rebuild by hash; a planted kind that maps a rebuild-class param to shading fails, naming the path"

The ID was recomputed as `scripts/proof-change.mjs` does (SHA-256 of the trimmed, whitespace-collapsed text, first 8 hex digits) and matches the one the brief gave.

## What was read

- Issue #420 and `AGENTS.md` (Proof).
- `docs/canvas-primitives.md`: Item and kind, Dirty classes, Content key, Patch, Revision, the document's `assets` and `collections` fields, Builder `hull`, Builder `surface` (formula, implicit and grid lines), Instance `instance@1` and its logic columns, distribute's fields, Mesh from logic `mesh.logic@1`, Mesh ribbon `mesh.ribbon@1`, Marks in 3D (`mark.bar`), Logic `logic@1`'s fields, Light: receivers, casters, IES distribution and light function, and the field lists of `hull`, `instance` and `logic`.
- The base's code for the surfaces only: `deep-show run`'s scenario, its `kinds`, `deep_kinds` (`op: field`), `deep_show` (document and patch) and `eval` calls. `crates/deep-show/tests/logic_canvas.rs` for a logic program's exports only.

## The owner's ruling and how it is applied

The owner ruled (2026-12-16) that a path the design lets no single fixture hold with two values is swept from a fixture that holds it. `fixtures.ts` builds those fixtures from the kinds' design fields, since the base's `kinds` call hands none: for `instance@1`, `mesh.logic@1`, `mark.bar@1` and `mesh.ribbon@1` it gives no item, and for many other paths it gives no values or two equal ones.

- A field in place of another: `hull@1`'s `of` is swept on a hull that holds `of` and no points ("exactly one: the points, or the built positions of an item"). `surface@1`'s `zero`, `box` and `max_cells` are swept on an implicit surface with no `fn`, `u`, `v`, `max` or `closed` ("in place of `fn`, `u`, `v`, `max` and `closed`"). `instance@1`'s `from: {distribute}` is swept on an instancer with no written columns ("in place of its columns"), and `rot` and `yaw` each on an instancer that holds only that one ("`rot: quat column | yaw: f32 column`"). `curve@1`'s `fn` is swept on a curve with no points. `effect@1`'s `kind` is swept from flare to dof on an effect that holds both blocks.
- `instance@1`'s written `ids`, which "an instancer fed by logic takes neither", is swept on an instancer with written columns; `live`, `gen`, `seen` and `parts` on one fed by logic.
- A cap tied to its arrays' counts: `mesh.logic@1`'s `chunks`, `max_vertices` and `max_indices` ("Arrays whose counts don't match the caps ... are refused at check") can't hold two values while the arrays keep one count, so their patch changes the cap and, in the same patch, the logic items' `writes/<name>/count` the design ties to it. This is the one place a patch changes more than the swept path. `volume@1`'s `dtype` is swept the same way with `dims`, since the grid asset's bytes fix the count; `dims` alone is swept between two shapes of the same count.

A fixture's logic item runs a WebAssembly program the test writes (`idleProgram`: memory, `reads_at`, `writes_at`, `init` and `step`, writing nothing), staged in the evidence folder by its SHA-256 as the store lays bytes out. Images and IES files are staged the same way. No surface the design names was assumed.

## The surface each test uses

`sweep.test.ts`, every test titled with `#420.34e8fe7a`:

- The schema paths of every kind whose `kinds` row names module `scene3d` or `building`: the paths of its dirty map, and `params/<field>` for each field `deep_kinds` (`op: field`) lists for it, a sub-field (`a.b`, `a[].b`) counting under its field. The first test asks that each one has a sweep of two values, the base's or the test's own.
- For each path, one `deep-show run` alone: the fixture is shown at the first value, one frame is evaluated, a patch sets the second value (or unsets it, where the value is absent), one frame is evaluated, and the same revision is evaluated with `clean: true`. Each evaluated node's operator, item, content key and result digest must be the same in both. A fixture that isn't shown, a patch that isn't applied and a frame at another revision fail the path as unswept, never pass it.
- The planted twin: with the scenario's `planted: slab_size_as_shading`, the base's wrong program, `kinds` maps `slab@1`'s `params/size` to shading, and the sweep of `slab@1` fails exactly at `params/size`. `twins.json` lists `twins/slab-size-as-shading`, which turns the same program on with no planted name.

Paths come from the base's `kinds` sweep where it gives two different values; a sweep with one end absent runs as a set or an unset of the param.

## At the base

`BASE-FAILURE.txt`: the coverage test and the twin test pass; the sweep fails on five paths. `light.sun@1`'s `receivers` and `casters` are in its dirty map but the registry refuses them as unknown fields, where the design puts them "on every light kind". A point, spot or area light holding an IES `distribution` isn't shown: `scene3d.lights` answers `asset_missing` though the bytes are staged and listed in the document's `assets`.

Run: `node scripts/throttle.mjs test --wait 30 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/420-redraft-5806-b sweep.test.ts`. It uses `deep-show` from `$DEEP_BIN_DIR` when set, else builds it under `scripts/lease`.
