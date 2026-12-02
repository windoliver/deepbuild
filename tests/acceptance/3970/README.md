# Acceptance tests for #3970: a cell's colliders, probes, emitters and props, attached on load and kept across unload

Written blind from issue #3970 as saved for this job (Scope, Fields, the design line it adds, four acceptance criteria,
Proof), the design sections it links (technical design: World pages, The physics module; canvas primitives: Logic
`logic@1`, Logic: checkpoints and bake, Logic: world pages, Light probe, Emitter), its Oracle page, the #3969 suite
and base commit `9cb951441baec5306d2d03b4b3ce611da2fd969d`, by a job that saw no implementation. The implementing agent
doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

**Read "The surface under test" before building.** The issue names three meters and two wrong programs and no call.
Every call field, reply field, track entry and planted name below that the issue doesn't give is this job's choice,
the fewest the criteria need, built on what `deep-logic bake` already answers for `world.cells@1` (#3969).

## Files

| File | Criterion | What it runs |
|---|---|---|
| `ac1-prop-restored.test.mjs` (1 test) | `#3970.0b79a0e5` | `deep-logic bake` of the round trip |
| `ac2-unloaded-counts.test.mjs` (1) | `#3970.0ed01ec4` | `deep-logic bake` of the round trip |
| `ac3-seek-back.test.mjs` (1) | `#3970.b2b97419` | `deep-logic bake` of the round trip with `seeks: [{to: 400}]` |
| `ac4-planted-unloaders.test.mjs` (2) | `#3970.77751a64` | the round trip under the shipped program and under each planted unloader |
| `helpers.mjs` | | the criteria's IDs and planted names, where `deep-logic` is taken from, one bake, the row reader and the judges |
| `fixtures.mjs` | | the six-cell map, each cell's document, the walk, the prop's move, the piece, the bake call, the expected row and its hash |
| `programs.mjs` | | the walker as WebAssembly bytes, copied from `../3969/programs.mjs` |
| `rule.mjs` | | #3969's active-set rule, and the steps a cell unloads and reloads at |
| `lane.json` | | the suite runs alone |
| `BASE-FAILURE.txt` | | each file run once at the base |

No Oracle lane was written (see "Not done").

## Run them

Node 24. `deep-logic` comes from `DEEP_BIN_DIR` when the proof run supplies it, else from `target/debug`, which each
file builds first with `cargo build --locked --bin deep-logic` under the lanes' profile.

```sh
export CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0
node --test tests/acceptance/3970/ac1-prop-restored.test.mjs
node --test tests/acceptance/3970/ac2-unloaded-counts.test.mjs
node --test tests/acceptance/3970/ac3-seek-back.test.mjs
node --test tests/acceptance/3970/ac4-planted-unloaders.test.mjs
```

Each binary run has a 4-minute timeout and is stopped by its PID with SIGKILL (`INCONCLUSIVE`); a binary that can't be
built or found is `BLOCKED`.

## The fixture

- **Map:** six cells `[0,0]` … `[5,0]`, `cell_size: 20`, `load_radius: 1`, `unload_radius: 2`,
  `max_resident_cells: 6`, anchor `walk.pos`, bounds `[[20cx, 0, 20cz], [20cx + 20, 16, 20cz + 20]]`. The item is
  `cells`, exactly #3969's `world.cells@1` params.
- **Walker** `walk` (#3969's program, `checkpoint.every: 60`): starts at (10, 2, 10) in `[0,0]`, stands still to step
  99, walks +x 0.25 m a step for steps 100–399 to (85, 2, 10) in `[4,0]`, stands to step 718, walks back −x for steps
  719–1018 to (10, 2, 10), and stands to step 1200. The bake runs 1,201 steps (0–1200).
- By #3969's rule `[0,0]` is resident at steps 0–299, unloads at step **300**, and reloads at step **900**, 600 steps
  later. At step 400 the resident cells are `[2,0] [3,0] [4,0] [5,0]`; at step 1200, `[0,0] [1,0] [2,0]`.
- **Cell document** (the file at `cell_disk.dir/<sha256>`, as in #3969, now read): UTF-8 JSON, written with
  `JSON.stringify`, no spaces:

  ```json
  {"colliders":[{"id":"ground","shape":"box","size":[10,0.5,10],"pos":[x,y,z]}, ...],
   "probes":[{"id":"probe_a","pos":[x,y,z],"radius":12}, ...],
   "emitters":[{"id":"hum","pos":[x,y,z],"clip":"hum_<cx>"}],
   "props":[{"id":"crate","pos":[10,0,10],"broken":false,"open":false}]}
  ```

  Every cell has colliders `ground`, `wall_n` (and `pillar` when cx is even), probe `probe_a` (and `probe_b` when cx
  is a multiple of 3) and emitter `hum`. Only `[0,0]` has a prop: `crate` at (10, 0, 10). Colliders are static
  physics shapes, probes local light probes, emitters audio emitters, props dynamic props, all in world meters.
- **The prop's move** is one new input-track entry on the bake's `track`:
  `{t: 582120000, prop: {cell: [0, 0], id: "crate", pos: [14, 0, 12]}}`, t being 49.5 steps of 1/60 s in flicks.
  It sets the named prop's `pos` (only that field) in the resident cell. The tests don't hold the step it lands at:
  they skip steps 40–59 and expect the authored pose through step 39 and the moved pose from step 60 on.

## The surface under test

### Call

`{call: "bake", piece, track: [<the move entry>], steps: 1201, cell_disk: {dir, jitter_ms: 0, seed: 3970}}`. ac1 and
the `cells_unload_discards_props` test send the move. ac2, ac3 and the `cells_unload_keeps_colliders` test send
`track: []` (the crate stays at (10, 0, 10)), so they don't rest on the new track entry. ac3 also sends
`seeks: [{to: 400}]`. `--planted <name>` on the command line runs a planted program.

### Reply: the cells item's row, each step

`steps[k].items.cells` becomes, keys in this order:

```json
{"active":[{"cell":[cx,cz],"doc":"<sha256>","bytes":n}, ...],
 "colliders":[{"cell":[cx,cz], ...the document's collider object}, ...],
 "probes":[...], "emitters":[...], "props":[...],
 "deep_hash":"<16 hex>"}
```

- `active` is #3969's, unchanged.
- `colliders`, `probes`, `emitters`, `props` are what is resident in the active world as step k runs: each entry of
  each resident cell's document list, with `cell` put first and then the document's own fields in the document's
  order. Ordered by cell (cx, then cz), then by `id` (the issue's "canonical cell/item ID order"). A cell's entries
  appear exactly while it is in `active`.
- A prop's entry carries its current state: after the move, `crate`'s `pos` is `[14,0,12]`; the rest is the
  document's. On unload a prop's state is committed to world pages and on reload it is restored from there, not
  from the document.
- Numbers are written as the document writes them (`14`, not `14.0`; `0.5`).
- `deep_hash` is the cells item's full-state hash: the first 16 lower-case hex digits of the SHA-256 of the UTF-8
  JSON text, no spaces, of `{active, colliders, probes, emitters, props}` in that order. This extends #3969's hash
  over `active` alone.

### Reply: meters

`meters.cells["cells.resident"]`, `["cells.colliders_resident"]`, `["cells.probes_resident"]`: at the bake's end, the
last step's numbers of resident cells, colliders and probes (3, 8 and 4 here: the lengths of step 1200's `active`,
`colliders` and `probes`).

### Reply: a seek

`seeks[i]` gains `resident: {cells: <the cells item's row at step `to`, as above>}`, the row the restored world
holds at `to` after restoring the nearest checkpoint and running to `to`. Its other fields are the base's.

### Planted names

- `cells_unload_keeps_colliders`: on unload, drops the cell from `active`, `probes`, `emitters` and `props`, but its
  colliders stay in `colliders` until the cell reloads.
- `cells_unload_discards_props`: on unload, drops the cell's prop state, so a reload takes props from the document.

## What each test asserts

| Criterion | Test | Holds | Fails on |
|---|---|---|---|
| `#3970.0b79a0e5` | ac1 | The rule gives unload 300 and reload 900. `crate` is at (14, 0, 12) at step 299 and at every step 900–1200. At steps 0–39 and 60–1200, every field of the row, `deep_hash` among them, equals the expected row built from the resident cells' documents and the moved pose | the base; `cells_unload_discards_props`; a row out of cell/ID order; a hash that leaves the props out |
| `#3970.0ed01ec4` | ac2 | `[0,0]`'s colliders are resident at step 299. At steps 300–899, no entry of `active`, `colliders`, `probes`, `emitters` or `props` names `[0,0]`. The three meters equal step 1200's counts | the base; `cells_unload_keeps_colliders`; a leaking probe or emitter; missing meters |
| `#3970.b2b97419` | ac3 | The played rows at steps 400 and 1200 are the expected ones. `seeks[0].to` is 400, and its `resident.cells.colliders` and `.probes` have the same JSON text as play's step 400 row, and the same `deep_hash` | the base; a seek that keeps step 1200's set |
| `#3970.77751a64` | ac4 (2) | The shipped program passes criterion 2's check. Under `cells_unload_keeps_colliders`, every step 300–899 leaks colliders, not `active`. Under `cells_unload_discards_props`, the crate is moved at step 299, never at (14, 0, 12) at steps 900–1200, and at (10, 0, 10) at step 900 | the base (no such planted names: `bad_input`); a plant that fails some other way |

"The exact expected full-state hash" is read as: the `deep_hash` this README defines, computed by the test from the
documents and the moved pose. It equals the hash of a walk that never unloads `[0,0]` with the same resident cells.

## Readings where the issue leaves a choice

- The physics world is not run. "Collider count in the active world" is read as the resident `colliders` list of the
  cells item that hands colliders to the physics world, not a `deep-physics` world's body count. `deep-logic` has no
  physics at the base. Asserting the rapier world's colliders would need a physics surface the issue doesn't name.
- "Item count" is read as the cell's entries in `active`, `emitters` and `props`; "local probe count" as `probes`.
- The prop is moved by a track entry, not by a physics step or a logic-fired input. The issue doesn't say what moves
  a prop.
- The seek is the bake's `seeks` (base form), not a session `seek`. "From step 1,200" is the bake having played to
  1,200 first.
- Broken and opened flags are carried in the document and the row, but only `pos` is changed and asserted.

## Not asserted

- The step the move lands at (steps 40–59 are skipped).
- `emitters` beyond being absent while `[0,0]` is unloaded and part of the expected row.
- Checkpoint `deep_hash` values, `cells.late`, disk jitter, and any app (`deep-play`) or `deep-show` surface.
- How world pages hold the committed props (pages, page hashes). Only the restored row is held.

## Not done

- No Oracle lane (`../3970-oracle/`). It is optional, and the budget went to reading. The Godot
  `test_instance_placeholder.cpp` case "Instantiate from placeholder with overrides" (an override of 45 wins over a
  packed 12) is what criterion 1 asserts here in our own values.
