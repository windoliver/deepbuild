# Acceptance tests for #5997: `game3d` measured short of its gate, so it isn't shipped

A blind redraft (design: Dogfooding), written Dec 20, 2026 from issue #5997, the three design sections it links and the
base commit `ee0024e7c9` (main), by the job that wrote the first draft. No implementation, build, other branch or pull
request was read. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to another blind
redraft.

## Why a redraft

The issue has two branches: "Measured first: if `game3d` isn't at least a quarter under `full`, the issue closes with
that number and the set doesn't ship", and criterion 1: "If that size isn't at least 25% under `full`'s … the issue
closes with both numbers and the record by module, and `game3d` isn't shipped". The first draft covered the branch where
the set ships. The coordinating session then told this job that a real build of `game3d` measured short, without giving
the number, and gave the record's path and shape. This draft covers the short branch. The first draft is in this
folder's history, at `bed39374d1`.

## Criteria

IDs are `#5997.` and the first 8 hex digits of the SHA-256 of each criterion's text (`criterionId` in
`scripts/proof-change.mjs`, from the live issue).

| AC | ID | State | What is asserted, and the planted twin |
|---|---|---|---|
| 1 | `#5997.0ae52558` | tested, short branch | `game3d`'s compressed size is over 75% of `full`'s, by the record's own `full` and by the one `sets.json` records at the record's commit; the gate's two sizes are the sets' and it says it doesn't pass; the set measured holds `scene3d`, `physics` and `logic` and not `net`; `sets.json`, `scripts/player-wasm.mjs` and the export name no `game3d`. Twins: a record with `game3d` a quarter under `full` fails, since the set should have shipped; a `sets.json` that records `game3d` fails, naming the file |
| 5 | `#5997.a1cf5231` | tested, for the two sets measured | Each set's `code_by_module` sums to its `code_bytes` within 1%, under its modules and `core` and nothing else; `full`'s modules less `game3d`'s are exactly `left_out`'s, each with `full`'s bytes. Twin: a record that leaves out `game3d`'s smallest module fails, naming it |
| 2 | `#5997.ea4faccb` | not proven | falls away with the set: no `game3d` ships whose modules could be held to its fixtures |
| 3 | `#5997.e54342e5` | not proven | falls away with the set: no export can take `game3d` |
| 4 | `#5997.6607b93c` | not proven | falls away with the set: no `game3d` player to step |
| 6 | `#5997.43080132` | not proven | falls away with the set: no size to hold under a ceiling |
| 7 | `#5997.ff7f3d21` | not proven | falls away with the set: `sets.json` records no `game3d` hashes to match |

"Falls away" is the issue's own gate, not a pass.

## What these tests can't tell

- **They don't check that the right set was measured.** A `game3d` built with modules its fixtures don't use would read
  short when the right one might not. That is criterion 2, which isn't proven here. Criterion 1's test holds the measured
  set only to what the issue says outright: a 3D game plays with `scene3d`, `physics` and `logic`, and a single-player one
  never plays `net`.
- **They read the record; they don't measure again.** No player is built, so the record's `game3d` numbers are taken as
  written. Only `full`'s size is held to something outside the record.
- **Criterion 5 says "each set's".** `figure` and `game2d` aren't in the record, so their bytes by module aren't proven.

## The surface under test

`docs/spikes/5997/record.json`, its path and shape given to this job: `{commit, compression, gate: {needed_under_full,
game3d, full, under_full, passes}, left_out: {module → bytes in full}, sets: {game3d, full}}`, each set `{modules,
module_set_digest, wasm_bytes, glue_bytes, compressed, code_bytes, named_code_bytes, code_by_module}`.

Readings:

- **"At least 25% under"**: `game3d.compressed ≤ 0.75 × full.compressed`; exactly 25% counts as enough to ship. The test
  does this sum itself. It doesn't read `needed_under_full` or `under_full`, whose units the shape doesn't give.
- **"`full`'s" size**: two readings must both come out short, the record's own and the one `sets.json` gives at
  `commit`, read with `git show`, so a `full` measured too small can't make `game3d` look short. The commit must be in the
  repository, or the test fails `BLOCKED`.
- **"Its code bytes"**: `code_bytes`, the stripped build's, which is the player a set would ship. The names-keeping
  build's `named_code_bytes` isn't read.
- **"Isn't shipped"**: `sets.json` lists no `game3d`, and `scripts/player-wasm.mjs` and
  `crates/deep-show/src/export/web.rs` hold no quoted `game3d`. Each must name `full`, so a surface that moved fails
  rather than reading as clean. `refs/player/game3d` isn't read, since every worktree on a machine shares it.

## Run them

They read files and git, build nothing and start no server or browser, so the folder has no `lane.json`.

```sh
npm ci
NO_COLOR=1 node scripts/throttle.mjs test --wait 15 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/5997 record.test.ts
node node_modules/typescript/bin/tsc -p tests/acceptance/5997/tsconfig.json
```
