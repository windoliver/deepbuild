# Acceptance tests for #6644: a breakable that names its pieces by hash is shown

Written blind from issue #6644 as saved verbatim for this job, AGENTS.md, `docs/canvas-primitives.md`'s Breakable
`breakable@1` (`pieces: asset ID`) and the base commit `e3f262d5db` (`e3f262d5dbe9fc04224b58569dfe94fb44d1e4ee`, main),
by a job that never saw an implementation, a branch other than its base, another worktree or a pull request for
#6644. The issue links no design section. The implementing agent doesn't edit these files (AGENTS.md, Proof); a
dispute goes to a blind redraft of this job.

## What was read at the base

`crates/deep-canvas-physics/src/doc/breakable.rs` (the reader, its `physics.fracture_unresolved` refusal at
`breakables/<id>/pieces`, the fracture asset's shape), `crates/deep-physics-rapier/src/breakable.rs` (`inlined`,
`slot_name`, `piece_name`, the break row), `src/source.rs` (`files`, `sourced`, `stored`), `src/runner.rs`
(`subject`), `src/runner/breaking.rs`, `crates/deep-play/src/worlds.rs` (`inline`), `crates/deep-show/src/physics.rs`
(`sourced`, `checked`, `bake_adding`), `src/points.rs` (`world_call`), `src/main.rs` (the `world` call),
`src/evidence.rs`, and for form `crates/deep-show/tests/moving_body_reads.rs` and `physics_bake_fires_1075.rs`,
`tests/acceptance/132/helpers.ts`, `1918/helpers.ts` (an occurrence row: `step`, `kind`, `a`, `b`), `1786/` and `6639/`.

## The surface

The `deep-show` binary's `run` scenario, as `crates/deep-show/tests/*.rs` drive it: one JSON scenario on stdin with an
`evidence` store that holds assets at `<first 2 hex>/<other 62 hex>` of their SHA-256, a session, a panel and a doc.
The scene is a 3D scene whose world `lab` has a static ground plane and one breakable `tower`, whose `pieces` is the
SHA-256 of a fracture asset and which carries no `fracture` of its own. The asset is two unit blocks stacked, pieces
`low` and `high`, one bond between them, no source mesh. The tower starts 0.5 m up with a bond strength of 0.001 N,
so it lands and the bond breaks.

"Its world has that asset's pieces" is read from a real reply: after the `deep_show`, the scenario's `world` call for
that doc and world, which bakes the shown revision's world and answers its occurrence list. The world holds the
asset's pieces when its list holds exactly one `break` row between `tower#low` and `tower#high`, names that only the
stored asset gives.

## Criteria → tests

| ID | Criterion | Test in `pieces_by_hash.rs` | Expected value | Wrong program |
|---|---|---|---|---|
| `#6644.68f46761` | 1. Stored asset by hash alone: `presented`, its world has the asset's pieces; fails on main first | `a_breakable_naming_a_stored_fracture_asset_by_hash_alone_is_presented_and_its_world_breaks_that_assets_bond` | `outcome` `presented`; the `world` reply `ok: true` with one `break` row between `tower#low` and `tower#high` | the merge base (refuses: `physics_refused`, fracture "isn't held"); `twins/break_names_piece_by_length` |
| `#6644.89f47784` | 2. Asset missing: refused, the reply names the breakable's `pieces` | `a_breakable_naming_a_fracture_asset_the_store_lacks_is_refused_naming_its_pieces` | `outcome` `refused`; some string in the reply ends with `breakables/tower/pieces` | `twins/missing_fracture_unrefused` |

An ID is the first 8 hex digits of the SHA-256 of the criterion's text, white space folded, as
`scripts/proof-change.mjs`'s `criterionId` works it.

## Wrong programs

- The merge base, for criterion 1: the show path never reads `pieces`, so the check refuses the world.
- `break_names_piece_by_length` (criterion 1): a piece's address is its breakable and the length of its name, not the
  name the asset gives it, so the world's pieces aren't the asset's as a reply reads them (`tower#3`, `tower#4`).
- `missing_fracture_unrefused` (criterion 2): a breakable whose fracture isn't held is left out of its world without a
  refusal, so the scene is presented with no tower.

Both twins are in line form (`tests/acceptance/1832/README.md`), against lines the base holds and the issue's fix has
no cause to change.

## Readings where the issue leaves a choice

- Criterion 2's "names the breakable's `pieces`" is read as the refusal's path: a string of the reply ending with
  `breakables/tower/pieces` (the base's row path, which may carry a `worlds/lab/` prefix).
- Criterion 2 already holds at the base, which refuses a hash-named breakable whether or not the store holds it; its
  test guards that the fix keeps refusing a missing asset.

## Run it

```sh
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs build --stall 720 -- cargo test -p deep-show --locked --test acceptance_6644
```

On the build machine inside the frame its coordinator asks for (`-j 1`, a guard, a unit). No hub, network, model or
GPU; no timing. The folder runs alone (`lane.json`).

## Outside this folder

The `[[test]]` target `acceptance_6644` in `crates/deep-show/Cargo.toml` is part of this suite: it names this file as its path, so `tests/acceptance/rustfmt.toml` applies to it. The tests reach
only the `deep-show` binary, `serde_json` and `sha2`.

## Not proven here

This job may only read on its machine, so nothing here has been built or run. `BASE-FAILURE.txt` states the failure
expected at the base, not one seen.
