# Acceptance tests for #3226: the scene audit's support reads what is under an item

Written blind, before any implementation, from issue #3226, the design sections it links (`node scripts/design-section.mjs
--issue 3226`: Geometry audit: scenes, Geometry audit, Constraint: rest_on, Check input: shape readings) and base commit
`78ec768d5`. The implementing session doesn't edit these files (AGENTS.md, Proof); a dispute goes to this job's blind
redraft. The base's code was read only to learn the surface (`tests/acceptance/1936/` and `1725/`, `crates/deep-canvas/src/
geometry_audit.rs` `audit` and `gap_below`, `crates/deep-show/src/geometry_audit.rs` and `geometry_audit/exceptions.rs`,
`verdict.rs` `judge_audit`, `main.rs`'s planted match). Every expected value comes from the issue.

**Not run.** This machine's Rust builds go through a queue, so no `deep-show` was built and nothing ran at the base.
`BASE-FAILURE.txt` says what each test meets there, read from the base's code. `npx tsc -p tests/acceptance/3226/tsconfig.json`
passes.

## Run

```sh
npm ci
NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 DEEP_3226_BASE_SHOW=<merge base's deep-show, built --features full> \
  npx vitest run --root tests/acceptance/3226 --no-file-parallelism
npx tsc -p tests/acceptance/3226/tsconfig.json
rm -rf tests/acceptance/3226/node_modules/.vite
```

Each file first runs `cargo build --locked --bin deep-show --no-default-features --features full` and copies the binary out
of `target/` (honoring `CARGO_TARGET_DIR`). `lane.json` runs the folder alone. `scenes.test.ts` and `budget.test.ts` also run
the merge base's binary, named by `DEEP_3226_BASE_SHOW`; without it they fail `INCONCLUSIVE:`, never pass.

## The surface

`deep-show run` with one stored scene document (revision 0 on panel `main`), one claim of the working agent alpha whose one
requirement is a `geometry.audit` check, and `{"call": "verdict", "claim"}`, as #1936's suite drives it. A fix goes back as
alpha's patch through `deep_show` in a second run, then a second verdict. The check is `{kind: "geometry.audit", scope:
"scene", support: {floating: ["floor"], gravity?}}`; the figure's has no `scope` and `support: {floating: ["base"]}`.

Read from the requirement's row: `result`, and each issue's `code`, `severity`, `ids` (a `<id>#<n>` read as `<id>`) and
`fix`. The implementation provides:

| Surface | What the tests read |
|---|---|
| `geometry.unbalanced` | an error naming in `ids` the item and what it rests on, with `by` in m (on the issue or in its `actual`) |
| its `fix` | patch ops: `set` at `items/<id>/at/pos` (or `/pos/<axis>`) of the unbalanced item |
| `geometry.floating`'s `fix` | as at the base: a `set` of the item's position that lowers it onto what lies under it |
| `support.gravity` | a vec3 the audit reads; `[0, 0, -1]` for the −Z twin |
| `timing.check_ms` | on the row, as the base writes it |

### Planted audits (the scenario's `planted`; add each in `crates/deep-show/src/geometry_audit.rs` `planted`)

| Name | The wrong program | Test |
|---|---|---|
| `support_counts_any_contact` | an item is held by a chain of contacts within the tolerance in any direction, as the base does | book |
| `support_bounds_overlap_only` | an item that rests is balanced when its bounds overlap the top of what it rests on | vase |
| `support_reads_minus_y` | the audit reads −Y whatever `support.gravity` says | gravity |

Each test asserts the wrong program fails it: the assertion that the real program meets is run on the planted row and
must report failures (naming the book; on the −Z twin, naming the first item, `rug`).

## Fixtures (helpers.ts)

Metres, +Y up, `mark.box@1` boxes centred on `at.pos`. Every scene but the figure stands on `floor`, 6 × 0.2 × 6 m, top at
y = 0, declared floating.

- **Cup:** a wall 4 × 2.5 × 0.2 m at z −2.1 to −1.9; a cup 0.08 × 0.1 × 0.08 m, bottom at y = 1.5, 1 mm off the wall's face
  (within the 5 mm touch, so the base counts a contact). Its fix must put its centre at (0, 0.05, −1.859) within 1e-6 m.
  Fixed: the cup's `relations: {fixed_to: ["wall"]}`.
- **Book:** the wall, a shelf 1 × 0.04 × 0.3 m `fixed_to` it with its underside at y = 1.18, a book 0.2 × 0.25 × 0.15 m
  whose top is 1 mm under it, 0.93 m of air below.
- **Vase:** a table 1 × 0.75 × 0.6 m whose edge is x = 1.5; a vase 0.2 × 0.3 × 0.2 m on it, centre at x = 1.48 (passes) or
  1.52 (fails, `by` 0.02 within 1e-9). Its fix must move it 0.02 m (up to 1 mm more); the second audit's issues equal the
  first's less the unbalanced one.
- **Plank:** blocks 0.2 × 0.4 × 0.3 m at x = ±0.8, a plank 2 × 0.05 × 0.3 m on them at x = 0 (passes); `block-right`
  removed and the plank at x = −0.4, its centre 0.3 m past `block-left`'s inner edge (fails naming `block-left`, `plank`,
  `by` 0.3 within 1e-9).
- **Gravity:** a room of floor, rug (0.6 × 0.02 × 6 m), the cup on the wall, the table and the vase 0.02 m past. Along −Y it
  raises `geometry.floating [cup]` and `geometry.unbalanced [table, vase]`. Its −Z twin turns every position (x, y, z) to
  (x, −z, y) and every size to (x, z, y). Compared per item: code, ids, and an unbalanced `by` to 1e-9. The rug spans the
  floor's full depth, so in the twin read along −Y nothing lies under it: the first item a −Y reading gets wrong.
- **Figure:** `base` declared floating, `a` and `b` 1 mm apart side by side from it, `loose` alone at (1.5, 2, 0). On the
  merge base, read from `audit`: `["geometry.floating [loose]"]`.
- **Castle:** `packs/examples/castle.json` with its `deepbuild/composites` pack, every `composites.island@1` declared
  floating, audited by both binaries; the test prints the issues newly raised after.
- **Budget:** a 12 m floor and 999 crates 0.1 m on it, 1,000 parts.

## Criteria to tests

IDs are `#3226.` and the first 8 hex digits of SHA-256 of each criterion's text (`scripts/proof-change.mjs`).

| ID | File | What it proves |
|---|---|---|
| `#3226.d3fd13b6` | `cup.test.ts` (2) | The cup on the wall fails only `geometry.floating [cup]`, its fix lowers it 1.5 m onto the floor; `fixed_to` the wall passes. The base run that passes the first is the BASE-FAILURE record. |
| `#3226.791a8803` | `book.test.ts` (1) | The book under the shelf fails only `geometry.floating [book]`; under `support_counts_any_contact` the same assertion fails, naming the book. |
| `#3226.6bbb8d8d` | `vase.test.ts` (2) | 0.02 m inside passes; 0.02 m past fails only `geometry.unbalanced [table, vase]` by 0.02; the fix moves it by the least distance and the second audit returns the other issues alone; under `support_bounds_overlap_only` the assertion fails. |
| `#3226.b445d5ed` | `plank.test.ts` (2) | Two blocks pass; one block, centre 0.3 m past, fails `geometry.unbalanced [block-left, plank]` by 0.3. |
| `#3226.b3c9f6ea` | `gravity.test.ts` (1) | The −Z twin's issues equal the −Y room's item for item; under `support_reads_minus_y` they differ, first at `rug`. |
| `#3226.62a68078` | `figure.test.ts` (1) | The side-by-side figure raises the base's list. |
| `#3226.351e16fd` | `scenes.test.ts` (1) | The castle's audit is decided on the merge base and after, and its newly failing items are printed for the PR's table. |
| `#3226.5104c23d` | `budget.test.ts` (1) | 1,000 parts within 500 ms by `timing.check_ms`, beside the merge base's reading; INCONCLUSIVE off a reference Mac. |

## Not tested here

- The other `scope: scene` fixtures: they are generated in other suites' helpers (`tests/acceptance/405`, `1219`, `1636`,
  `1723`, `1732`, `1936`, `1938`, `1941`, `2013`, `3225`, `829`, `902`, `457`, `504`) and in
  `crates/deep-show/src/geometry_audit/tests.rs`, which suites don't import. The PR's table covers them by running those
  suites at the merge base and after; that no approved fixture is edited outside its proposal is read from the PR's diff.
- What settles each newly failing castle item: the PR names it; a test can't.
- A part's centre for an open part, a stack's item-by-item reading, `support.tolerance` other than 5 mm, and the fix of an
  item with a parent (text).
