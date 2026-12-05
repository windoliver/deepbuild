# Blind redraft for #3226: the gravity twin test

A redraft of one test, `tests/acceptance/3226/gravity.test.ts`, for the criterion `#3226.b3c9f6ea`: "A scene modeled with
gravity along −Z and its twin along −Y give the same issues, item for item. A planted audit that reads −Y whatever
`support.gravity` says fails, naming the first item". Written blind from issue #3226, the design sections it links, base
commit `78ec768d5` and the original suite. This folder replaces that one file; the original suite's other files stand.

## Why

The original fixture could not pass on any correct program. Its `roomZUp()` called `roomYUp()`, whose items shared the
`params` and `at` objects of the module's floor, wall and table, and turned `params.size` and `at.pos` in place. The test
builds the −Z room twice, so on the second call the floor, the wall and the table were turned twice and the rug, the cup and
the vase once. The planted run's document then held a real overlap of the floor and the rug, and its first differing item
was `floor`, not `rug`, whatever the audit did.

## What changed

Only the fixture. `helpers.ts` holds the room as one read-only table of id, size and position, and `roomYUp()` and
`roomZUp()` each build every item, `params`, `at`, size and position anew from it on each call, so no document shares an
object with another or with the table. The title, the ID, the surface, the assertions, the item order and the planted name
`support_reads_minus_y` are the original's. The helpers the test needs are copied from the original, as suites don't import
each other.

The room, in metres, +Y up, `mark.box@1` boxes centred on `at.pos`:

| Item | Size | Centre |
|---|---|---|
| `floor` (declared floating) | 6 × 0.2 × 6 | (0, −0.1, 0) |
| `rug` | 0.6 × 0.02 × 6 | (−2.6, 0.01, 0) |
| `wall` | 4 × 2.5 × 0.2 | (0, 1.25, −2) |
| `cup` | 0.08 × 0.1 × 0.08 | (0, 1.55, −1.859) |
| `table` | 1 × 0.75 × 0.6 | (1, 0.375, 1) |
| `vase` | 0.2 × 0.3 × 0.2 | (1.52, 0.9, 1) |

Along −Y it raises `geometry.floating [cup]` and `geometry.unbalanced [table, vase]`. The −Z twin turns each centre
(x, y, z) to (x, −z, y) and each size to (x, z, y), audited with `support.gravity` `[0, 0, -1]`. Compared per item, in the
order above: code, ids, and an unbalanced `by` to 1e-9. In the twin the rug spans the floor's full depth along Y, so read
along −Y nothing lies under it, and no issue names the floor: `rug` is the first item a −Y reading gets wrong.

## Run

```sh
npm ci
NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 npx vitest run --root tests/acceptance/3226-redraft-gravity --no-file-parallelism
npx tsc -p tests/acceptance/3226-redraft-gravity/tsconfig.json
rm -rf tests/acceptance/3226-redraft-gravity/node_modules/.vite
```

The file first runs `cargo build --locked --bin deep-show --no-default-features --features full` and copies the binary out
of `target/` (honoring `CARGO_TARGET_DIR`). `lane.json` runs the folder alone.

**Not run.** This machine's Rust builds go through a queue, so no `deep-show` was built. `BASE-FAILURE.txt` says what the
test meets at the base, read from the base's code. The `tsc` line passes. A scratch script, not kept, built both rooms twice
and wrote into the first pair: the second pair equals the first as built, shares no object with it, and each −Z item turns
back to its −Y twin exactly.

## What the implementation provides

Nothing beyond the original README's list: `geometry.unbalanced` with `ids` and `by`, `support.gravity` read by the audit,
and the planted audit `support_reads_minus_y` in `crates/deep-show/src/geometry_audit.rs` `planted`.
