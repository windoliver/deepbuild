# Blind redraft of #420's AC8 for #5806

Written blind from issue #420, the design sections it links and base commit `1675e699fe` (main's head), by a job
that saw no implementation of a fix, never read `tests/acceptance/420/` and read no other redraft of #420. It writes
tests only. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to another blind
redraft (design: Dogfooding).

## The criterion

AC8 `#420.34e8fe7a`: "For every schema path of every scene3d and building kind, a patch changing only that path
followed by one frame equals a clean rebuild by hash; a planted kind that maps a rebuild-class param to shading fails,
naming the path". The ID is the first eight hex digits of the SHA-256 of that text, trimmed and with white space
collapsed, as `scripts/proof-change.mjs` computes it.

## What was read

- AGENTS.md (Proof); issue #420 whole; issue #5806, which names this criterion's suite as red on main.
- `docs/canvas-primitives.md`: Builders, recipes, looks and cameras (Object, Builder), Item and kind (`schema`,
  `dirty: {path → dirty class}`), Dirty classes, Content key, Patch and Revision.
- `docs/technical-design.md`: Dirty classes and content key.
- At the base: `crates/deep-canvas-scene3d/src/spec.rs` and `spec/row.rs` (each kind's params, dirty map, fixture and
  two sweep values; the planted `slab_size_as_shading`), `lib.rs`'s `PLANTED`, `build.rs`'s use of the dirty map,
  `sets.rs`'s IES read, `gltf.rs`'s buffer read; `crates/deep-show/src/main.rs` (call and scenario parsing, the
  `planted` scenario key), `frames.rs` (`eval`, its `clean` flag and node digests), `geometry.rs`
  (`kind_schemas_reply`), `kinds/replies.rs` (`deep_kinds`), `evidence.rs` (the store's `<2 hex>/<62 hex>` layout);
  `tests/acceptance/307/helpers.ts` and `428-redraft-5815-a/` for the scenario shape, `twins.json` and `lane.json`.

## The surface each test uses

Both tests run `deep-show run` with one scenario on stdin, one agent session and one visible panel, and read its one
answer line. The binary is `$DEEP_BIN_DIR/deep-show`, or with no `DEEP_BIN_DIR` the debug build that
`cargo build --locked --bin deep-show` leaves in this checkout's `target/`; so the folder runs alone (`lane.json`).

1. **Every path.** The `kinds` call lists every kind the registry holds with its module, params, dirty map, fixture
   (`{document, item}`) and sweep (two values per path). The test keeps the kinds of modules `scene3d` and
   `building`, and asks `deep_kinds` (`op: field`) for each one's fields, so a kind the `kinds` call lists without a
   schema still brings its registry fields. A kind's schema paths are `params/<name>` for each top-level field the
   registry lists, each param and each dirty-map path the `kinds` call lists. For each path, in one process per
   kind: `deep_show` the fixture with the path at its first value, `eval` one frame, `deep_show` it again with only
   that path at its second value, `eval` one frame, then `eval` with `clean: true`, which evaluates the same revision
   in a scratch session with nothing cached. The patched frame equals the clean rebuild when every node, by operator
   and item, has the same content key and the same result digest in both. A path fails, by kind and path, when the
   fixture or the patch isn't presented without an error issue, when the patch's reply doesn't name the fixture's
   item alone as changed, when a frame isn't evaluated, when any node differs, or when the base gives it nothing to
   patch: no fixture, a fixture without its item, no two values, or two equal values.
2. **The planted twin.** The same judge on `slab@1` alone, in a scenario whose `planted` is
   `slab_size_as_shading`, the base's wrong program that maps slab@1's rebuild-class `size` to shading. It must fail
   with a line that starts `slab@1 params/size:`. `twins.json` lists it.

## Surfaces assumed

- A whole revision through `deep_show` that differs from the current one at one param of one item is the patch the
  criterion names: its reply's `changed` holds that item alone. Patch ops go through a shared document's writer path,
  which this suite doesn't open.
- "By hash" is the `eval` reply's per-node `key` and `result` digests, compared between the patched frame and the
  clean rebuild of the same revision at the same t.
- A schema path is a top-level param. The registry also lists sub-fields such as `overlays[].cell`; those are paths
  inside a param, which a patch to the param reaches, so they aren't swept apart.
- The two values for each path are the base's own, from the `kinds` call's sweep, except where a path names an asset
  (below). The suite invents no value the base doesn't offer, so a path the base gives one value fails, unproven.

## Kinds whose fixtures need assets

A document that names an asset the evidence store lacks is refused, and the base's sweep names placeholder hashes
(`aaa…`, `bbb…`) or nothing for these. The test stages two real assets of each type in the scenario's evidence folder,
in the store's layout (`<first 2 hex>/<other 62 hex>` of the bytes' SHA-256), and uses their hashes in place of the
sweep's values, and in the fixture where it names a placeholder:

- `mesh.asset@1`'s `sha256`, `mesh.sequence@1`'s `asset` and `frames`: two glTF 2.0 JSON files, each with two nodes
  (so `node` 0 and 1 both resolve), their buffers as base64 data URIs.
- `mark.image@1`'s `asset`, `material@1`'s `maps` (as `{base_color}`) and `normal_map`: two 2 × 2 RGBA PNGs.
- `light.point@1`, `light.spot@1` and `light.area@1`'s `distribution`: two type C LM-63-2002 IES files.

## Result at the base

`BASE-FAILURE.txt`: the first test fails at the base with 51 unproven paths, none of them a patched frame that
differs from its clean rebuild: paths the base sweeps between one value, kinds with no fixture or a fixture without
its item (`instance@1`, `mark.bar@1`, `mesh.logic@1`, `mesh.ribbon@1`, `fixture.world@1`), and the three lights whose
staged IES distribution the lights operator can't read (`asset_missing`). The planted twin fails naming
`slab@1 params/size` at `scene3d.build@it`, so the second test passes.
