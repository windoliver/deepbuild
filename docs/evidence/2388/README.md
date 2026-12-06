# Evidence for #2388: tile map cells in every stored form and layout

The stills were recorded on the Mac (Apple M5 Max, 18 cores) on 2026-12-06 at a one-minute load of 10.3. The app shot was recorded on 2026-12-05 at a load of 17.
`stills.json` holds each picture's counts, main's answer for each map and the frame hashes. `app.json` holds the app run's job receipts and its `deep show` reply.

## Files

| File | What it is |
|---|---|
| `layouts-compared.png` | each #2388 fixture map imported by this branch and drawn by `deep-show run`, beside the same map decoded on its own by Tiled's rules and beside main's importer, with a strip under each row |
| `stills.json` | per map and picture: pixels differing from the Tiled-rules decode, `deep-show`'s frame hash, and main's importer's answer |
| `app-imported-maps.png` | the real app: the seven maps imported through the hub's `deep_job` and shown on the session's canvas |
| `app.json` | that run's job receipts and its `deep show` reply |
| `shoot.test.mjs` | what took them: `npx vitest run --root docs/evidence/2388 -t stills` and `-t "app shot"`; the app shot needs an unlocked screen |

## The scene

- Each map in `packages/jobs/import/fixtures/2388` goes through this branch's `importTilemap`. Its fragment, with the atlas stored, goes through `deep-show run`: a `deep show` call, then a `png_seq` still at each time.
- **The reference** reads the `.tmx` in the script and shares no code with the importer:
  - It reads the CSV, element, base64, gzip, zlib and Zstandard forms and the chunks, and the tile sets' PNGs, their color key and their animations.
  - It places each tile by Tiled's own renderer rules: orthogonal, isometric, staggered and hexagonal, each tile standing on its cell's bottom left. It applies the h, v and diagonal flip bits, draws in Tiled's order and frames the picture as Tiled frames the map.
- **Main's importer** is `packages/jobs/import` taken from `origin/main` (`9e868a1ad`) by `git archive` and run on the same map. When it imports the map, its fragment is drawn and compared too.

## What was checked

| Map | This branch | Main's importer |
|---|---|---|
| `forms.tmx`, each of six layers alone | 0 of 307,200 pixels differ in each form | imported; 0 differ |
| `chunks.tmx` (a map of no fixed size) | 0 of 73,984 | refused: the map is infinite |
| `order-stone-first.tmx` (color key ff00ff) | 0 of 12,288 | 240 differ: the key's magenta is drawn |
| `stagger-odd.tmx` | 0 of 18,432 | refused: the map is staggered |
| `hex-pointy.tmx` | 0 of 31,500 | refused: the map is hexagonal |
| `tall-iso.tmx` (64 × 64 walls) | 0 of 36,864 | framed 256 × 160 where Tiled frames 256 × 144 |
| `flame.tmx` at 0, 0.25, 0.35, 0.75 s | 0 of 4,096 at each time, each time its own frame | 256 differ |

- **A gap these pictures found in the renderer, fixed here (#4925).** `deep-show` drew an animated atlas row's first frame at every time: all four stills had one frame hash.
  - An export draws through the canvas scheduler. Now its `marks2d.atlas_frame` operator, which reads `t`, sets each animated row's tile to the frame at that time, as `warp` sets its fields.
  - `deep-marks-raster` picked the frame at the record's pinned time, which `deep-show` leaves at 0. Now it picks the frame at the time it draws.
  - Each fix has a test that failed without it: `an_animated_atlas_row_shows_the_frame_of_the_time_drawn` in `deep-marks-raster`, and `atlas_frames` in `deep-canvas-marks`.
  - The importer's part is also proven by `ac7-animation`: the row's eight atlas cells in play order, and which cell each time shows.
- **A gap these pictures found, fixed here.** A staggered map was framed by its tiled cells only, 160 × 64, since its table keeps only tiled cells. Tiled frames it 288 × 64, as every other fixed-size map is framed: by all its cells.
  - Now every cell sets the frame and only tiled cells get rows.
  - The staggered fixture's qualification now also holds its fragment, so a program that frames it by its tiles is refused. HEAD before the fix writes 160 × 64 there.

## The app

`app-imported-maps.png` is the real app (`deep-app`), with a hub in a temporary home that has `packages/jobs/import` installed.

- A Claude Code stand-in runs one `deep_job` import for each of the seven maps. Each is a cache miss done by `tilemap-import@1.1.0`.
- It shows their fragments on one board. The reply is `presented` with no issues, in six atlas batches.
- The session's canvas draws every map: the forms at the top left (their label is under the canvas's writer badge), then chunks, the color-keyed floor, the staggered ground, the pointy hexes, the tall walls and the hearth.

## The taste call

Recorded on the owner's delegation (AGENTS.md, Proof): the pictures look right. Each layout lands where Tiled puts it: the
staggered rows interleave, the pointy hexes offset their odd rows, and the tall walls stand from their cells' bottoms
in back-to-front order. The color key's magenta is gone, and every stored form draws the same map.
