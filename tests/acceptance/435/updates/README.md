# Acceptance tests for #435, part U (updates): AC19 to AC23

Written first, blind, from issue #435 (its body and its one comment), its design sections and the owner's surface
brief, at the base commit `f982cff48a`; no implementation of #435 was read anywhere. The implementing agent doesn't
edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job. Parts I (`../import/`) and M
(`../materials/`) cover the other criteria.

## What was read

- `gh issue view 435` (body and comment); `node scripts/design-section.mjs --issue 435` (What holds a document to its
  rules, Check input: asset kinds, Material: texture maps).
- `docs/canvas-primitives.md`: Asset (one checked read of a store file by a 64-hex name), Asset: meshes, Asset: skinned
  playback (its Pointers line), Material, Material: texture maps, Operator output, Check input: asset kinds.
- For surfaces only: `tests/acceptance/1729/` (its helpers, `models.test.ts`, `sequence.test.ts`, README), whose
  helpers this suite imports read only; `tests/acceptance/423/`, `428/`, `2044/` and `1984-redraft-a/` listings.
- At the base, to learn what a document can hold: `crates/deep-canvas-scene3d/src/spec.rs` (`mesh.asset@1`'s
  `sha256: sha256 | {gen}` and `material@1`'s `base_color`), `scene/scattered.rs` (`asset_mesh`, `asset_scene`),
  `crates/deep-show/src/maps.rs` (`evaluate3d` reads the evidence store by the item's hash),
  `crates/deep-canvas/src/document/check.rs` (a field the kind doesn't define is `unknown_field`).
- Checked by hand at the base (a scratch run of the base's `deep-show`, since removed): the four fixture files, placed
  with no overrides, draw each node where `colourAt` samples it (grey 0.725 against the background's 0.584), a node a
  file lacks reads background there, and each document is checked with no issue.

## Criteria to tests

IDs are the first 8 hex digits of SHA-256 of each checkbox's text, trimmed, whitespace collapsed, the leading `- [ ] `
dropped. Each test's name starts `AC<n> #435.<id>`.

| ID | File | What it asserts |
|---|---|---|
| AC19 `#435.0b3df1fe` | `update.test.ts` | `gate_v1.glb` shown as document `gate`, then the same document on `gate_v2.glb`: `frame`, `panel` and `latch` read the same import ID in both replies' `imports[].ids` (found by `path`); the update's `compare` is exactly `added: [hinge's ID]`, `removed: [handle's ID]`, `changed: [{id: panel's ID, what: ['transform']}]`. Then `ids_in_file_order` fails, its failure naming panel as the first ID that moved |
| AC20 `#435.c09de723` | `update.test.ts` | The v1 document's `gate` holds `overrides: {handle: {base_color: green}, panel: {base_color: red}}`: on v1 both draw; after the update the panel reads red in the snapshot, hinge doesn't read green, the reply's issues hold exactly one `detached` at `items/gate/params/overrides/handle` with severity `warning`, `ids: ['gate']` and `actual: {state: 'detached', name: 'handle', update: <gate_v2.glb's sha256>}`, and none at the panel override. Then `override_dropped_silently` fails naming handle and `override_repointed` fails naming hinge |
| AC21 `#435.790ba974` | `update.test.ts` | Three unnamed roots cube, sphere, cone (in that file order) with `overrides: {'~1': {base_color: red}}`, updated by a file holding sphere and cone: the sphere first imports as `~1`, the sphere and the cone keep their first IDs after the update, the sphere reads red and the cone doesn't. Then `unnamed_by_index` fails, naming the item `shapes` and the cone |
| AC22 `#435.ee47f121` | `again.test.ts` | The same document on `gate_v1.glb` shown twice in a row: the first import's `decoded` is above 0, the second's is 0, both name the same non-empty `key`, and the second's `compare` is `{added: [], removed: [], changed: []}`. Then `rekeys_every_import` fails the cache check, naming both keys |
| AC23 `#435.1b5400e5` | `again.test.ts` | Show v1, `render_back` of revision 1, show v2 (read as an update: an `imports` entry for `gate` with v2's sha256 and a `compare`), `render_back` of revision 1 and of revision 2: `gate_v1.glb` still reads from the evidence store by its hash, revision 1's snapshot hash after the update equals the one taken before it, and revision 2's differs from it |

AC1 to AC18 and AC24 are parts I's and M's. AC23 names no planted program; it fails on a render-back that draws an
earlier revision with the asset name's current bytes, or a store that drops the earlier bytes.

## Run them

They build `deep-show` and `deep-gpu` with cargo (1729's `useBins`) and render back on macOS's Metal device, so they
run alone. `lane.json` says so, but `scripts/lanes-lists.mjs`'s `LANE_FILE` reads a lane file only at a suite's top
folder or a `*redraft*`/`*oracle*` subfolder, so it isn't read at `435/updates/`; a `tests/acceptance/435/lane.json`
would be.

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/435/updates \
  --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/435/updates/tsconfig.json
```

Each test writes its evidence store, documents and a HOME of its own under a temporary folder and deletes it. Off macOS
each test fails `INCONCLUSIVE:` (1729's `requireMetal`), never passes. Tests print what they read as `PROOF #435` lines.

## Surfaces used

All from the brief: `deep-show run` with a scenario (`planted` naming the planted program), `deep_show` with `include:
['issues', 'pixels']` at 320 × 240 px and `render_back` of a revision; the document's `assets` entry and the
`mesh.asset@1` item; `params.overrides: {<import ID>: {<material@1 field>: value}}`; the reply's `imports: [{asset,
sha256, key, decoded, ids: [{id, path}], compare: {added, removed, changed: [{id, what}]}}]`; the `detached` issue.

## Surfaces and readings that are this suite's own

- **The fixtures are made in `helpers.ts` at run time, never committed.** Each is a .glb of root nodes, each with its
  own unnamed mesh (positions, normals, u16 indices) and one grey material `clay`. `gate_v1.glb`: `nodes` [frame,
  handle, panel, latch], the scene listing them in that order. `gate_v2.glb`: `nodes` [frame, hinge, panel, latch], the
  scene listing [frame, panel, latch, hinge], panel at x = 0.1 m instead of 0. So hinge takes handle's place in
  `nodes`, and the scene's list loses handle and gains hinge at its end. The shapes: an unnamed cube (0.8 m), sphere
  (r 0.5 m) and cone (r 0.5 m, 1 m high) at x = −1.5, 0 and 1.5 m, and the same file without the cube.
- **The document names the asset as 1729's do**: its `assets` entry is keyed by the item's ID (`gate`, `shapes`) and the
  item's `params.sha256` holds the bytes' hash (the design reads a store file only by a 64-hex name); an update changes
  both to the new bytes' hash. `node: {scene: 0}` places the file's whole scene.
- **The planted programs on these fixtures**: `ids_in_file_order` assigns IDs by the order the import walks the file
  (the scene's node list), so panel and latch take the IDs of the nodes before them; `override_repointed` re-points the
  handle override to the node at handle's `/nodes/<i>`, which is hinge. `unnamed_by_index` matches the sphere and cone
  to the first file's ranks 0 and 1, so `~1` lands on the cone.
- **"Still draws" is read from pixels**: the camera is `camera@1` at (0, 0, 6) m looking at the origin, 40° across the
  320 px width, under 1729's grey sky and sun; each node's place projects to a pixel, and the mean colour of a few
  pixels about it is red when red minus the larger of green and blue is at least 0.15 (green alike).
- **AC20's overrides** are `base_color` (a material number) green on handle and red on panel; the v1 snapshot is read too,
  so the overrides draw before the update.
- **AC22's two imports** are one document shown twice, unchanged; AC23's "snapshot taken before the update" is the
  `render_back` of revision 1 taken before it, and revision 2 must render back differently so equality says something.
- **Each `deep-show run` has its own HOME** under the test's temporary folder, so no cache outside the evidence store
  carries an import from one run to another.
