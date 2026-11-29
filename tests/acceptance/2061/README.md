# Acceptance tests for #2061: a name a document gives is checked before it is used

Written first, blind, from issue #2061 (its Scope and eight acceptance criteria), the design sections it links
(technical design: Evidence, Document check; canvas primitives: Asset, Driver) and base commit `79a905b89`, by a job
that saw no implementation; none existed. The implementing agent doesn't edit these files (AGENTS.md, Proof); a
dispute goes to a blind redraft. One test per criterion, no comments.

## Run them

```sh
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node --test --test-concurrency=1 tests/acceptance/2061/
```

The cargo settings are the ones the binaries were last built with; other settings make every file's build start
again.

Each file builds what it runs with `cargo build --locked --bin <name>` in this checkout (`deep-show`, and
`deep-motion` or `deep-canvas-render`), unless `DEEP_BIN_DIR` supplies the binaries, and fails `BLOCKED` when a build
fails. Each test writes only into its own temporary folders and stops only the processes it started, by PID.

## Tests and criteria

| File | Criterion | Surface |
|---|---|---|
| `ac1-outside-vector.test.mjs` | AC1 | the helper: a `vector@1` `v` whose `params.src` is `..` and 62 bytes, which the store's two-part path takes to `outside.svg` placed beside the store's folder; `asset_missing` at `items/v/params/src`, and `deep_query` reads no `items/v/params/outline` |
| `ac2-split-name.test.mjs` | AC2 | the helper: a vector `src` and a look `sha256` of 64 bytes, `é` across byte 2; both answered by the same process ID, the vector with `asset_missing` |
| `ac3-changed-file.test.mjs` | AC3 | the helper: `vector.svg` and `look.json` stored, then their files overwritten with `vector-changed.svg` and `look-changed.json`; the vector reads `asset_mismatch` at `items/v/params/src`; the look's document has the issues and frame hash of the same document whose look names a hash the store doesn't hold |
| `ac4-render-request.test.mjs` | AC4 | `deep-canvas-render raster`: a table column (the request's `evidence`, two-part) and an `image@1` asset (the request's `store`, flat), each named by 64 bytes that reach an existing file outside the store; each reads `asset_missing` |
| `ac5-driver-check.test.mjs` | AC5 | the helper: item `p`'s 4-element `params.box`; a channel, a driver `d`'s `target` and its path var `x` at index 1,000,000 each read `ref_unresolved` at `channels/c/target`, `drivers/d/target`, `drivers/d/vars/x` |
| `ac6-clip-check.test.mjs` | AC6 | the helper: clip `c`'s channel `w` on `slot:s/params/box/1000000`, placed with `s` bound to `p`; `ref_unresolved` at `clips/c/channels/w…`, naming `p` |
| `ac7-motion-write.test.mjs` | AC7 | `deep-motion eval` of AC5's driver document at t = 0, no core check before it: `p`'s list still holds 4 entries, and the answer names `params/box/1000000` outside the evaluated items |
| `ac8-same-as-base.test.mjs` | AC8 | the helper: driver `d` on `items/p/params/box/3`, channel `c` on `items/p/at/pos/0`, a vector, a look and a table the store holds; issues, `deep_query` values at 0 s and 1 s and frame hashes equal the merge base's; each planted helper fails it, naming `drivers/d/target` and `items/v/params/src` |

## The surface under test

The helper is `deep-show canvas`, the hub's one canvas core, driven as `packages/hub/src/canvas.ts` drives it: one
`{"world": …}` line, then one `{"call": …}` line per call, one answer line each. A helper that exits leaves each
waiting call answered `{"ok": false, "code": "canvas_core_exited", "said": …}`, as the hub's `Canvas` answers it, and
the next call starts a helper again, as the hub's `Canvas` does. No hub runs: the helper is the issue's subject, and
the hub only passes the lines through. Calls are the hub's: `deep_show` with `include: ["issues", "pixels"]`,
`table_import`, `deep_query` with `paths` and `at` (what the drawn form holds at a time), and `frames` with
`pixels: true`, whose `pixel_hash` is a frame's hash, compared on this machine only.

### Names this suite chooses

- The two planted helpers of AC8 are named by a world's `planted`, as the base's wrong programs are, so they need no
  build of their own: `check_refuses_indexed_driver_targets`, whose document check refuses every driver whose
  `target` has an index, and `read_refuses_every_name`, whose checked read refuses every name it is given. Past that
  one fault each does what the shipped helper does.
- AC7's "error naming the field" is any string of `deep-motion eval`'s answer outside its frames' `items` that holds
  `params/box/1000000`.
- AC8's merge base is `git merge-base HEAD origin/main`. When this checkout's tree outside `tests/` is the merge
  base's, its own `deep-show` is the merge base's; otherwise the test exports the merge base with `git archive` into a
  temporary folder and builds its `deep-show` there, so it can take a cold build's time (`lane.json`: slow; here,
  with the compiler cache warm, the whole test took about 3 minutes).

## On the merge base

`BASE-FAILURE.txt` is the run at `79a905b89`; every test fails at its assertion. Where the base differs from what the
issue says of it:

- AC4's image asset reads `bad_asset` at `items/pic/params/asset` (the document check refuses a name that is no
  hash), not `asset_mismatch`; the table column reads `asset_mismatch` as the issue says.
- AC5's channel and path var already read `ref_unresolved` at `channels/c/target` and `drivers/d/vars/x`; its
  driver target fails, and the motion module evaluates `p`'s list at t = 0 to 1,000,001 entries. The driver and AC6's clip
  each read `bad_doc` at `items/p/params/box` ("marks2d.frame can't evaluate this") from the frame, not from the
  check, so no issue names the driver or the clip.
- AC8 passes its comparison on the base, which is its own merge base, and fails on its two plants, whose names the
  base's helper refuses (`bad_input`). `TWINS-RUN.txt` shows each plant, laid into the base by hand, failing AC8
  naming the driver and the vector.

## Not tested here

The criteria reach the helper's vector, look and table reads, the renderer's table read and image asset, the check
and the motion module. They don't reach `tone_of` (an export's named look), the vector inline in
`crates/deep-gpu-layer/src/view3d.rs`, or `read` in `crates/deep-marks-render/src/asset.rs`, which reads a mark set's
`sidecar` and a code item's `raw`, never an image's asset.
