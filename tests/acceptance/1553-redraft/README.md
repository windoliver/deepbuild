# Redraft of #1553's checks that failed at the base outside their assertions

A blind redraft by the job that drafted `tests/acceptance/1553/`, under the design's "Proven on the base" rule (`docs/technical-design.md`): a check that failed at the base somewhere other than its named assertion goes back once to the same job. Every file in `tests/acceptance/1553/` stays as it is.

## Inputs

- Issue #1553, its design sections (`docs/canvas-primitives.md`: GPU surface, Frame budget) and the base commit `f982cff48a`; nothing else of #1553's work.
- The base run of `tests/acceptance/1553/` (`../1553/BASE-FAILURE.txt`). Every hub test there stopped at `showOnPanel` (`../1553/helpers.ts:64`): the canvas core refused the document with `role_unresolved` at `items/line/params/paint/fill/role: text`. The base's look has no `text` role.
- The base's look (`crates/deep-canvas-marks/looks/clean.json`, `roles`), which holds `ink` and `muted`. A probe of `target/debug/deep-show run` at the base showed the same one-item board for each role: `text` refused with `role_unresolved`, `muted` and `ink` presented. The line now fills with `ink`.

## What changed

Only the document: `inkLineBoard()` (`helpers.ts`) is `../1553`'s board, with the line's fill role `ink` in place of `text`. Each criterion's expected values, its planted twin and its contracts with the implementation are `../1553/README.md`'s, unchanged: `canvas.drawn {scale}`, the fixture's `displays`, `DEEP_CANVAS_PLANT=keeps_old_picture`, `DEEP_SHOW_RASTER_LOG` and `DEEP_HUB_PLANT=deep-show-rasterizes-each-drawn`. The tests import `../1553/helpers.ts` and `../2494/helpers.ts`.

| Old test (`tests/acceptance/1553/`) | New test (here) |
|---|---|
| `ac1-texels.test.ts`: "an app at scale 2 takes a picture of 800 × 600 texels …, its one-point line two texels wide" | `ac1-texels.test.ts`: "… its one-point ink line two texels wide" |
| `ac2-move.test.ts`: "the panel following the hub paints a 400 × 300 picture within 500 ms …" | `ac2-move.test.ts`: "… a 400 × 300 picture of the ink line within 500 ms …" |
| `ac2-move.test.ts`: "a planted panel that keeps its scale 2 picture after the move fails …" | `ac2-move.test.ts`: "a planted panel that keeps its scale 2 picture of the ink line after the move fails …" |
| `ac3-once.test.ts`: "a revision an app takes at scales 2, 1, 2, 1, 2 is rasterized once …" | `ac3-once.test.ts`: "a revision of the ink line an app takes at scales 2, 1, 2, 1, 2 is rasterized once …" |
| `ac3-once.test.ts`: "a planted hub whose canvas core rasterizes the revision at every canvas.drawn fails the bound, naming the count at each scale" | `ac3-once.test.ts`: "a planted hub whose canvas core rasterizes the revision of the ink line at every canvas.drawn fails the bound, naming the count at each scale" |

The planted twin shows the same document as its control, so once a hub knows its plant it would stop at `role_unresolved` too; at the base it stops earlier, at the hub's refusal of a plant name it doesn't know. Not redrafted: `../1553/ac4-taste.test.ts`, which failed at its assertion.

## Run them

```sh
npm ci && npm run build --workspaces
scripts/lease cargo build --locked --bin deep-show
scripts/lease cargo build --locked -p deep-hook
scripts/lease cargo build --locked --release -p deep-app --bin deep-app --features canvas-fixture
node node_modules/typescript/bin/tsc -p tests/acceptance/1553-redraft/tsconfig.json
node scripts/throttle.mjs test --wait 50 -- npx vitest run --root tests/acceptance/1553-redraft --no-file-parallelism
rm -rf tests/acceptance/1553-redraft/node_modules/.vite
```

`ac2-move.test.ts` builds the app through `useApp` of `../2494/helpers.ts` (a no-op once the build above is done) and opens its window on this Mac's screen; on macOS only.

## The base run

`BASE-FAILURE.txt` records it.
