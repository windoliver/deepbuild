# #5416 blind acceptance redraft: criterion IDs in the titles

A blind redraft of `tests/acceptance/5416/`, written from the issue, the design and the same base commit `b6558a123c`
(the head of PR #5411), without reading any implementation of #5416. The first draft's test titles carried no
criterion ID, so `scripts/proof-change.mjs` (which finds tests by the literal tag `#<issue>.<sha8>` in a test file's
text) found none of them. This redraft keeps the same criteria, fixtures, expected values, tolerances and planted twins,
and writes each criterion's ID literally in its `describe` and `it` titles in the test file itself. It imports the first
draft's `helpers.ts` and `reference.ts` read-only; the first draft is untouched.

## What was read

As the first draft's README lists, plus `scripts/proof-change.mjs` (the `TAG` regex and `criterionId`: the first eight
hex digits of the SHA-256 of the criterion's text, trimmed, white space collapsed). Each ID below was recomputed from
the issue's criterion lines as they stand.

## Criteria to tests

| Criterion | ID | Test file | Planted twins |
|---|---|---|---|
| A bone channel on `items/walker#spine/at/rot`, `blend: add` and `blend: replace`, within 1e-6 at 20 sampled times | `#5416.bc7082ca` | `ac1-bone-channels.test.ts` (one test for add, one for replace) | `bone_channel_add_replaces`, `bone_channel_replace_adds` |
| `skin: {pose: bind}` draws the bind pose while a placement plays; `skin: {pose: clips}` plays it | `#5416.eaae834f` | `ac2-skin-pose.test.ts` (bind, clips) | `skin_pose_ignored`, `skin_pose_always_bind` |
| `from_asset` with the same bone IDs and rest pose plays; 0.2 mm off on one bone is refused `skeleton_mismatch` naming it | `#5416.c7520dc2` | `ac3-from-asset.test.ts` (accepted with the sibling joints swapped in the table, refused naming leg_l) | `from_asset_by_position`, `skeleton_mismatch_unchecked`, `skeleton_mismatch_names_by_position` |
| An asset with a bone_map profile takes the profile's bone names as its bone IDs | `#5416.774517c0` | `ac4-bone-map.test.ts` | `bone_map_ignored` |

How each test reads its criterion, and the surfaces it assumes, are as `tests/acceptance/5416/README.md` states
("Criteria to tests" and "Surfaces invented here"): the bone channel is a `vec3` Euler channel with `blend` on the
channel; `skin` sits in the `mesh.asset@1` params; the other asset is declared under its own name in the document's
`assets`; `skeleton_mismatch` is the `view3d` reply's `code`; and an asset carries its bone_map as
`assets.<name>.bone_map: <sha256 of the bone_map job's output>`.

## How to run

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR=<this tree>/target \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/5416-redraft-ids \
  --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
```

Each file builds `deep-gpu` through `scripts/lease` and draws on macOS's Metal device; off macOS each test reads
INCONCLUSIVE. Not run by this job; only typechecked.
