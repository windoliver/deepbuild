# Acceptance tests for #263: paint layers (`paint.layer@1`)

Written first and blind, from issue #263 (its scope, nine criteria and Proof line), the design sections it links
(`node scripts/design-section.mjs --issue 263`: Cut, or deferred; GPU operator; Carried state; Net: rollback; Not
proposed, and why; Asset job; Logic: occurrences) and base commit `1dd40ad06a`, by a job that never saw an
implementation; none exists. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a
blind redraft of this job (design: Dogfooding).

At the base, for surfaces only: `tests/acceptance/252/` (deep-gpu `run`, `view3d` with `read`, `seeks`, `from`,
`capture`, `targets`, `timings`, `golden` and `decide`, `--planted`, the taste record), `551/`, `544/`, `1911/`;
`crates/deep-gpu-layer/src/view3d_args.rs` (a refused document: `{code: "refused", issues}`), `fed.rs` (a bake's
occurrence lists in the document's `occurrences`), `crates/deep-canvas/src/document/check.rs` (`over_budget`, its `ids`
the top three) and `crates/deep-canvas/src/budget.rs` (the classes' GPU memory caps). Every expected value comes from
the issue and the design.

## Criteria and files

| AC | ID | File | Tests |
|---|---|---|---|
| 1 | `#263.75db1aa6` | `ac1-fold-equals-play.test.ts` | 10,000 stamps over 180 s: the 60 Hz play, its 20 seeks, the 144 Hz play and a fold in reverse order give one key hash at each of 20 times; twins `paint_blends_growing_stamp` (differs at 144 Hz, naming the stamp) and `paint_stores_last_stamp` (differs in reverse order, naming the stamp) |
| 2 | `#263.2628c7c1` | `ac2-newest-over-older.test.ts` | B (step 200) over A (step 100) shows B at every texel where B alone is past its edge, with texels where A is 1 and B 0.6; twin `paint_coverage_before_order` names the texel |
| 3 | `#263.8df0c2c9` | `ac3-rollback.test.ts` | the layer after a late entry removes the stamp at step 300 equals the straight run's by hash; twin `paint_folds_unconfirmed` names step 300 |
| 4 | `#263.b6540100` | `ac4-refold.test.ts` | after a seek to the end of the 100,000-stamp, 8-seat fixture no frame is canonical before its layer equals the full fold; twin `paint_refold_marks_partial_final` names the frame; the settle reading recorded on a reference Mac (INCONCLUSIVE elsewhere) |
| 5 | `#263.54104235` | `ac5-seam.test.ts` | a stamp 0.1 m from a box's top edge marks `+y` and `+z`, continuous across the seam within one texel, and no mip-3 texel of the resolve spans two charts; twin `paint_unwrap_padding_4` names both faces |
| 6 | `#263.ceb7863c` | `ac6-check.test.ts` | a shrinking shape refused (`paint.shape_shrinks`, naming shape and age), a growing one accepted; three layers past `core_view`'s GPU memory cap refused (`over_budget`, the top three), accepted under `showpiece` |
| 7 | `#263.c1ec1317` | `ac7-machines.test.ts` | the layer's golden PASSes and FAILs here, reads INCONCLUSIVE on a second machine; twin `paint_class_exact` reads FAIL there, naming the class |
| 8 | `#263.bf98fcdc` | `ac8-budgets.test.ts` | five runs on a reference Mac: fold p95 ≤ 4 ms, key + resolve + stamps + tiles ≤ 128 MB; INCONCLUSIVE elsewhere |
| 9 | `#263.205bbbdf` | `ac9-taste.test.ts` | three screenshots and a recording from the canvas's own frames; INCONCLUSIVE until `DEEPBUILD_TASTE_263` names your recorded call on those files |

| File | Holds |
|---|---|
| `helpers.ts` | the build and `deep-gpu run`, the fixtures (floor, box, stamps), reply readers, key decoding, goldens, the reference-Mac gate and judge, the recording |
| `fixtures/look.json` | #252's look, unchanged |

## SURFACE

Every choice below is this job's, where the issue leaves the shape open; the implementation matches it exactly.

- **Binary**: `deep-gpu run [--planted <name>]` (#377), one JSON line `{out, calls}` in, `{ok, replies}` out, built by
  `cargo build --locked --bin deep-gpu` (target dir `CARGO_TARGET_DIR`, else `target/`).
- **The layer item**: kind `paint.layer@1`, `params: {onto: [item ID, …], density: px per m, size: 2048 | 4096,
  stamps: {list: "splats.occurrences", kind: "splat"}, shapes: [names]}`; `onto` is a list of item IDs (the
  collection), here `mark.box@1` items. The tests' layer ID is `paint`.
- **Stamps**: a `logic@1` item `splats` with `params: {step_rate: 60, emits: {splat: {fields: {team: i32, tone: f64,
  pos: vec3, radius: f64, shape: i32}, max_per_step: 1024}}}` and no program; its baked rows are the document's
  top-level `occurrences: {"splats.occurrences": [rows]}` (as `fed.rs` writes a bake's lists), each row
  `{t, step, kind: "splat", a: seat, b: ordinal in (step, seat), team, tone, pos: [x, y, z] metres, radius: metres,
  shape: index into the layer's shapes}`, sorted by (step, a, b). `t` is `step / 60`. At the base view3d refuses such
  an item (`logic_refused`, field `program`); the implementation accepts a logic item whose baked rows the document
  holds, with no program.
- **Key**: `read: ["paint.key"]` on a view3d frame gives `read["paint.key"] = {file, count}`, `file` the SHA-256 of
  `<out>/<file>.u32`, the key texture's words row-major, `size × size` (2048 × 2048 here). **The layer hash is that
  SHA-256.** A word is `(stamp << 8) | coverage`: `stamp` is 1 + the stamp's position in the layer's stamp list
  (rows order), `coverage` round(coverage × 255); 0 where no stamp is past its edge.
- **Frame row**: every view3d frame of a document with a layer carries `paint: {paint: {step, settling: bool,
  canonical: bool, settle_ms: number | null, fold_ms: number, bytes: {key, resolve, stamps, tiles}, charts:
  [{item, face, rect: [x0, y0, x1, y1]}], probes: [{face, texel: [x, y], key}]}}`. `step` is the last match step
  folded; `charts` are the layout's charts in key texels, end exclusive, faces of a `mark.box@1` named `+x -x +y -y
  +z -z`; `settle_ms` is set on the first canonical frame after a seek (the refold time), null elsewhere; `fold_ms`
  with `timings: true`.
- **Play and seek**: `view3d {doc, fps, frames, from?, seeks?: [{after, to}], capture: [frame numbers] | "every",
  read, targets?}`. Frame n is time n / fps. A seek fires the first time frame `after` is drawn canonical after the
  seek before it fired (so seeks chain). While a refold runs, view3d draws the sought frame number again with
  `settling: true, canonical: false`; `frames` counts canonical frames only. A cold open (`from`) is a join: the same.
- **Reverse fold**: `view3d {…, from, frames: 1, fold: "reverse"}` folds the stamp list once in reverse row order.
- **Match**: `view3d {…, match: {seats, behind, late?: [{arrives, step, occurrences}]}}`. At frame n (60 Hz) the
  match has run step n and confirmed step n − behind; stamps past confirmed fold into the overlay tiles only. A late
  entry arriving at frame `arrives` rolls back to `step` and the list becomes `occurrences` (here the same rows less
  the stamp at step 300).
- **Probe**: `view3d {…, probe: {paint: [{face, pos: [x, y, z]}]}}` answers `probes` in the order asked, each the
  key texel holding that point of that face.
- **Pack shapes**: the document's top-level `shapes: {"<pack>.<name>@<major>": {radius: [[age s, metres], …]}}`,
  radius linear between keys and held after the last; a layer names one in `shapes`.
- **Check refusals** (view3d of a document the check refuses: `{code: "refused", issues}`): a shrinking shape is
  `paint.shape_shrinks`, `ids` holding the layer, `actual: {shape, age}`, `what` naming the shape; a document past a
  class cap is the base's `over_budget` error, `what` naming GPU memory, `ids` its top three, largest first.
- **Golden**: #380's `golden` and `decide` as #252 extends them, `read: "paint.key"`, a blessed `state` file of key
  words, `oracle: "hash"`, `environment` standing in for a second machine. The layer's class is `same_machine`: on
  another GPU the verdict is INCONCLUSIVE, `reason: "environment_changed"`, `numbers: null`, naming both GPUs.
- **Planted twins** (`--planted`): `paint_blends_growing_stamp`, `paint_stores_last_stamp`,
  `paint_coverage_before_order`, `paint_folds_unconfirmed`, `paint_refold_marks_partial_final`,
  `paint_unwrap_padding_4` (the layout at the unwrap's 4 px), `paint_class_exact`.
- **Timings**: reference Macs are `Mac15,7` and `Mac15,12`; elsewhere criteria 4 (its reading) and 8 read
  INCONCLUSIVE. The settle reading goes to `DEEPBUILD_EVIDENCE_DIR/refold-settle.json`. Criterion 8 compares
  nothing with the merge base, which has no layer; it records the five runs.
- **Taste**: `DEEPBUILD_TASTE_263` names `{criterion: "#263.205bbbdf", by: "you", screenshots: [sha256 × 3],
  recordings: [sha256], call: "looks_right" | "looks_wrong"}`.

## Running

Each file alone, one at a time, under the throttle:

    node scripts/throttle.mjs test --wait 20 -- npx vitest run --root . --testTimeout=600000 tests/acceptance/263/<file>

## At the base

`BASE-FAILURE.txt` holds each file's trimmed result at `1dd40ad06a`.
