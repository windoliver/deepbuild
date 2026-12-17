# Acceptance tests for #5824: `view_rectangle` refuses a scene whose passes don't take the view's offset

Written first, from issue #5824 (its Scope, its table and its two criteria), the design sections it links (How we know
version 0 works; Determinism) and base commit `7200432e99` ("Evidence for #5695: …"), by a job that never saw an
implementation. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft
of this job.

## What was read at the base, for surfaces only

- `tests/acceptance/458/views/rect/`: the `view_rectangle` call, its reply `{alone, seeded, rectangle}` of six
  targets each, and #458's fixture, which this suite imports unchanged (`fixture.ts` there: `scene()` and `look()`).
- The feature shapes, from suites at the base: a transmissive material (`tests/acceptance/447/helpers.ts`), a
  subsurface material (`481/helpers.ts`), a material's `mirror` and an `effect@1` flare and the look's `local`
  (`3030/helpers.ts`), a fog `volume@1` (`478/helpers.ts`).
- `crates/deep-canvas-scene3d/src/module.rs` and `passes.rs` (the renderer's pass names and the frame's pass order),
  `crates/deep-gpu-layer/src/view_rectangle.rs` and `main.rs` (the call as #5695 left it, and how an unknown
  `--planted` name is answered: `{"ok": false, "code": "bad_input"}`, exit 2).

## Run them

```sh
npm ci                                  # once, if node_modules is missing
node scripts/throttle.mjs test --wait 60 -- env CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  npx vitest run --root tests/acceptance/5824 --no-file-parallelism --testTimeout=600000
npx tsc -p tests/acceptance/5824/tsconfig.json
```

- The file builds `deep-gpu` once (`cargo build --locked --bin deep-gpu`, default features) and copies it out of the
  target folder (`CARGO_TARGET_DIR`, else `target`). It draws on this Mac's Metal GPU; elsewhere, or where the binary
  answers that it has no GPU, a test fails with a message starting `BLOCKED:`, never passing.
- Each `view_rectangle` call runs in its own `deep-gpu run` process with its own empty `out` folder, deleted after.
- The last test runs `tests/acceptance/458/views/rect/` as it stands, through `npx vitest run --reporter=json`, and
  reads its counts. That suite builds and draws on its own.
- `lane.json`: the file builds `deep-gpu` with cargo into this checkout's `target/` and draws on the GPU, as #458's
  folder does, so it runs alone.
- `BASE-FAILURE.txt` is the suite's one run at the base.

## The surface under test

`deep-gpu run [--planted <name>]`, one scenario `{"out", "calls"}` on stdin, one line back, as #377 and #458 have it.
The one call is #458's `view_rectangle` with #458's numbers: `size` [960, 540], `fps` 60, `from` 30, `target`
[2560, 1440], `at` [317, 211], `seed` 458.

A refusal is the issue's reply, in the scenario's `replies`:

```json
{"code": "unplaced_pass", "pass": "<the renderer's pass name>", "reason": "<text>"}
```

and the call's `out` folder holds no file after it.

### The features (`fixture.ts`)

Each is #458's fixture with one more thing, and nothing else changed:

| `pass` | The feature added |
|---|---|
| `scene3d.glass` | a pane 1.2 × 1.4 × 0.04 m of a new material with `transmission: 1`, `ior: 1.5` |
| `scene3d.subsurface_spread` | a block 0.5 × 0.9 × 0.5 m of a new material with `subsurface: {weight: 1}` |
| `scene3d.mirror` | the floor's material swapped for a copy of `stone` with `mirror: {strength: 0.8, blur: 0, plane: "floor"}` |
| `scene3d.volumes` | a `volume@1` of kind `fog`, a 3 × 2 × 3 m box of density 0.3 |
| `scene3d.flare` | an `effect@1` of kind `flare`, `from: {emissive: 2}`, 4 ghosts |
| `scene3d.local_tone` | the look's `local: {strength: 0.5}` |

Shown at the base before the suite ran, by a probe outside it: `view3d` draws each of the six documents and looks,
and its frame's pass list names that row's pass and no other row of the table (the subsurface block's list also
names `scene3d.subsurface_share`). Five of the six change the frame's pixel hash; the fog box doesn't, though its
frame lists `scene3d.volumes`.

### Planted programs (`deep-gpu run --planted <name>`, each reachable only there)

| Name | The wrong program | Criterion |
|---|---|---|
| `unplaced_guard_passes_local_tone` | The guard lets `scene3d.local_tone` through: a call whose look turns on the local tone map draws into the rectangle and answers, as at the base. Every other pass of the table is still refused | 1 |
| `unplaced_guard_refuses_dof` | The guard counts `scene3d.dof`, a pass #5695 placed, as unplaced: #458's fixture, whose `effect@1` dof turns it on, is refused with `unplaced_pass` naming `scene3d.dof` | 2 |

## Criteria to tests

IDs are the first 8 hex digits of the SHA-256 of each numbered criterion's text, trimmed, white space collapsed
(`scripts/proof-change.mjs`'s rule; the issue numbers its criteria rather than ticking them). All five tests are in
`unplaced.test.ts`.

| ID | Test | What it asserts |
|---|---|---|
| AC1 `#5824.6ceecef4` | each of the six features is refused | For each feature: the reply is `code` `unplaced_pass`, `pass` that feature's pass, a non-empty `reason`; the call's `out` holds no file. One failure per feature that isn't, naming the feature and the pass it should name |
| AC1 `#5824.6ceecef4` | planted `unplaced_guard_passes_local_tone` | The same check on the local tone map's feature fails, and a failure reads that the call answered where it should be refused naming `scene3d.local_tone` |
| AC2 `#5824.3686892b` | #458's fixture still answers | The reply has no `code`; each of `alone`, `seeded` and `rectangle` names its six targets, each a file the call wrote |
| AC2 `#5824.3686892b` | planted `unplaced_guard_refuses_dof` | The same check on #458's fixture fails, and a failure reads that it was refused with `unplaced_pass` naming `scene3d.dof` |
| AC2 `#5824.3686892b` | `tests/acceptance/458/views/rect/` passes 5 of 5 | Its JSON report: 5 passed of 5 |

## Readings where the issue leaves a choice

- **"Every pass of the table that a `view_rectangle` call's document or look can turn on"** is held on six passes, five
  turned on by the document and one by the look, enough to show the rule rather than every row. Not held here:
  `look.history` and `scene3d.lens` (a live view's history and its reading lens, which a one-frame call doesn't
  have), `surface.upscale`, `status.guard`, `scene3d.hdr` and `scene3d.output` (the surface's scale, a status stage, an
  HDR surface and #463's crop: not plainly a document's or a look's field), `scene3d.water` (it also turns on
  `scene3d.mirror`, so "that pass" would be the mirror by the first-in-frame-order rule), `scene3d.data_volume` (any
  `volume@1` also turns on `scene3d.volumes`, earlier in frame order), and `scene3d.per_pixel`, `scene3d.hidden`,
  `scene3d.shafts`, `look.print`, `scene3d.inset_unlit`, `scene3d.outlines` and `scene3d.labels` for time.
- **"That pass"** is the table's row for the feature. Each feature here turns on one row only, so the first-in-frame-
  order rule never picks between two; the subsurface block also turns on `scene3d.subsurface_share`, which isn't in
  the table.
- **"No target file written"** is held as: the call's `out` folder, empty before the call, holds no file after it.
- **"Before it draws into the rectangle"** is not held apart from that: nothing here can see whether the view drew
  alone first, only that nothing was written.
- **"A planted guard that lets one such pass through fails, naming the pass"**: the check fails, and a failure says the
  call answered where it should have been refused naming that pass. The failure has to say it answered, so a binary
  that doesn't know the planted name (it answers `bad_input`) doesn't satisfy it. The local tone map is the pass let
  through because it isn't among the passes the issue says attach a view-size and a target-size texture to one pass,
  so the planted call draws and answers rather than stopping on a device error.
- **"Still answers"** is: the reply carries no `code`, and the three draws name their six targets, each a file the call
  wrote. Whether the rectangle draws what the view draws alone is #458's suite's to say, which the fifth test runs.
- **Criterion 2's wrong program** isn't named by the issue. Its natural one is a guard that refuses too much; the
  depth of field is the pass picked because #458's fixture turns it on through its document (`effect@1` dof) and the
  issue lists it among the passes #5695 placed.

## Not covered, and why

- The rows listed under Readings as not held.
- A scene that turns on two passes of the table, to see the first in frame order named.
- `view3d`, `live` and exports: the issue changes `view_rectangle` alone.
