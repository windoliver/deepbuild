# Blind redraft for #195.c9dd6e81, as #2387 amends the index

Criterion `#195.c9dd6e81` (sha256 of the trimmed, whitespace-collapsed text, first 8 hex, checked here): "atlas.pack
packs 40 fixture sprites of 16 px into a 512 px atlas with a 1 px extruded padding and a name index, byte for byte the
same on macOS arm64 and Linux x86_64, and a rerun is a cache hit; an atlas tile set draws the tile the index names
door_open; and a planted packer that leaves the padding empty fails its own padding check, naming the first tile".
Read as #2387's Scope amends it: every index `atlas.pack` writes records `atlas`, its image's SHA-256; without `keep`
the atlas bytes are #195's.

## What was read

- Issues #195 and #2387 (live), `AGENTS.md`, `node scripts/design-section.mjs --issue 195` and `--issue 2387`.
- At base `cf269a7496`: `packages/jobs/asset-tools/index.ts` (how the plug-in registers `atlas.pack`, its tool's run
  folder and entry, and the `atlas.pack.padding` check), `pixel/run-atlas.mjs`, `pixel/common.mjs`, `check/pixel.mjs`
  (`DEEP_195_PLANT=atlas_padding_empty`), `packages/hub/src/jobs.ts` (deep_job inputs by path), and other suites'
  helpers reused by import: `../467`, `../1653`, `../3467`, `../3569`, plus `../1832/README.md` and `../5486` for
  twin and lane shapes.
- Nothing under `tests/acceptance/195/` or another `195-redraft-*` folder, no other branch, worktree or later commit.

## Fixtures

Forty 16 px sprites made in `helpers.ts`, one hue each 9 degrees apart, with four edge rows and columns in their own
colors so a ring that doesn't repeat its edge shows; `door_closed` sits beside `door_open` in name order. Cell origins
follow the design's layout: x = 1 + (k mod 28) 18, y = 1 + floor(k / 28) 18.

## Tests and twins

| File | Test | Runs here | Twin |
| --- | --- | --- | --- |
| `pack.test.ts` | packs 40 sprites into one 512 px RGBA8 atlas, each cell its sprite in name order, a 1 px ring extruding its edge, and the padding check passes | yes | `edge-wraps` (ring wraps the tile), `index-one-off` (`pixel/common.mjs` `layoutOf` puts tile k in cell k + 1, so each number names its neighbour's cell) |
| `pack.test.ts` | the index records `atlas`, the atlas image's SHA-256 | yes | the base |
| `pack.test.ts` | the same sprites given in reverse order, under another time zone and locale, give the same atlas and index bytes | yes | `names-unsorted` |
| `pack.test.ts` | `DEEP_195_PLANT=atlas_padding_empty` fails `atlas.pack.padding`, naming the first tile, `altar`, and no other | yes | `padding-unnamed` (the check's message drops the tile's name) |
| `hub.test.ts` | through a real hub's `deep_job`, the index names its atlas's hash, and a rerun is a hit under the same key that starts no process | no: hub and cargo | none: the rerun hit is the hub's cache |
| `render.test.ts` | an atlas tile set on the packed atlas, row `tile` = the index's `door_open`, draws door_open's colour and no other sprite's | no: cargo | `index-one-off` (cell 24 holds `door_closed`, so the set draws it) |

Byte sameness across macOS arm64 and Linux x86_64 can't be checked on one machine: `pack.test.ts` compares two runs, and
no expected hash is recorded, since none could be derived without reading #195's own fixtures.

Each twin was applied by its lines at the base and `pack.test.ts` rerun: every twin fails its test above.
