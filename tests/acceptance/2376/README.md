# #2376 acceptance tests: a palette from a file

Blind acceptance tests for windoliver/deepbuild#2376 ("A palette from a file: a palette file or a sprite's own colors
become a palette asset that every pixel check and job takes by ID"). Written at base `850a2d2bf1` from the issue, its
design sections (`node scripts/design-section.mjs --issue 2376`: Scenes, physics and the canvas core; Asset job:
imports; Pack: pixel@1; Check input: pixel kinds; Asset job: pixel kinds, with their as-built notes), `AGENTS.md`, the
owner's surface brief and the base commit alone. No implementation of #2376 was seen. The implementing agent doesn't
edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## Criteria to tests

IDs are `#2376.` plus the first 8 hex of the SHA-256 of each checkbox's text.

| AC | ID | Test (file: title) | Planted twin |
|---|---|---|---|
| AC1 | `#2376.5d19209c` | `ac1-forms.test.ts`: `the 16-color .gpl, .hex, .pal and 772-byte .act with count 16 import to one palette asset hash, and the .png strip of the same colors in order gives that hash too` | `act_reads_bgr`: `planted act_reads_bgr gives the .act import another hash than the .gpl's, and the first color it names differing is color 1` |
| AC2 | `#2376.fe9bd30a` | `ac2-sprite.test.ts`: `palette {sprite} on the 4-frame walk gives its 9 colors in first-seen order by frame, then row, then column`; `palette {sprite} on a picture of 5,000 colors is refused with palette.too_many naming 5,000 and 256, and stores nothing` | `keeps_first_256`: `planted keeps_first_256 stores a palette asset of 256 colors from the 5,000-color picture where it must refuse` |
| AC3 | `#2376.9cdfa90e` | `ac3-grid.test.ts`: `pixel.grid with the walk's palette asset ID passes the walk and fails the walk with one pixel off in frame 3, naming frame 3 and (7, 7), with the report the same 9 colors given as a list give apart from the palette's name` | `grid_id_skips_palette`: `planted grid_id_skips_palette passes the walk with one pixel off when the palette is given by ID` |
| AC4 | `#2376.4f81beaf` | `ac4-large.test.ts`: `pixel.grid takes the 64-color palette asset by ID and passes a picture holding all 64 colors`; `sprite.procedural refuses the 64-color palette asset with palette.too_large_to_draw naming 64 and 32, and writes nothing`. `ac4-sprite-import-and-rows.test.ts` (second commit): `the sprite import takes the 64-color palette asset by ID and imports a sheet of 8 frames holding all 64 colors, every frame passing pixel.grid by that ID`; `sprite.rows refuses the 64-color palette asset with palette.too_large_to_draw naming 64 and 32, and writes nothing` | `procedural_draws_past_32`: `planted procedural_draws_past_32 draws a sprite in the 64-color palette where it must refuse` |
| AC5 | `#2376.dbc17bca` | `ac5-entries.test.ts`: `a .gpl listing one color twice imports it once at its first place with duplicates 1, and a .gpl under Channels: RGBA whose first entry has alpha 0 imports without it with transparent 1`; `a .hex line of five digits is refused naming line 3, and a .pal whose count line says 16 over 15 colors is refused naming 16 and 15, each storing nothing` | `keeps_doubled_color`: `planted keeps_doubled_color imports the doubled .gpl with its color at two indices, and pixel.grid by that asset's ID fails with palette.unreadable naming the color` |

Each title starts with `AC<n> #2376.<id>`. `twins.json` maps each ID to its plant.

## The plants

Each plant is the tool's own, chosen by `DEEP_2376_PLANT=<name>` in the tool's environment, as #515's and #3570's are
chosen by theirs. The tests set it only on the child process they spawn, and strip every other `DEEP_<n>_PLANT`.

| Plant | Read by | What it must do |
|---|---|---|
| `act_reads_bgr` | `packages/jobs/import/palette/palette.mjs` | Reads each `.act` entry's three bytes as blue, green, red; every other form unchanged. |
| `keeps_first_256` | `packages/jobs/import/palette/palette.mjs` | Where a `{sprite}` or `{file}` holds more than 256 distinct colors, keeps the first 256 in order and answers the asset and report instead of refusing with `palette.too_many`. |
| `keeps_doubled_color` | `packages/jobs/import/palette/palette.mjs` | Keeps every entry of a color listed twice, so the asset lists that color at both places (and `duplicates` is 0). |
| `grid_id_skips_palette` | `packages/jobs/asset-tools/check/pixel.mjs` | `gridHolds` given a palette asset's ID finds the asset and then compares no pixel's color with it, so no `pixel.off_palette` fails; names and lists unchanged. |
| `procedural_draws_past_32` | `packages/jobs/asset-tools/pixel/run-procedural.mjs` | `sprite.procedural` draws with a palette of more than 32 colors instead of refusing it with `palette.too_large_to_draw`. |

## What each test holds

- **Fixtures** (`fixtures.ts`, built in code): 16 colors of this job's own as a `.gpl` (the `.gpl` header line, a
  `Name:` line, no color names), a `.hex` (odd lines upper case without `#`), a `.pal` (`JASC-PAL`, `0100`, `16`, CRLF), a
  772-byte `.act` (768 bytes of entries, then count 16 and transparent index `0xffff`, both big-endian u16), and a 64 ×
  4 `.png` strip of 4 px swatches in order. A 4-frame 16 px walk of 9 colors whose first-seen order (frame, row, column)
  differs from both reading the whole strip row by row and reading a frame column by column; the same walk with frame
  3's pixel (7, 7) one step off its shirt color. A 100 × 50 picture of 5,000 distinct colors. 64 colors and a 64 × 8
  picture holding them, 8 colors to each 8 px frame. A `.gpl` listing `#14121c` at entries 1 and 4; a `.hex` whose
  line 3 is `3a446`; a `.pal` whose count line says 16 over 15 color lines; a `.gpl` under `Channels: RGBA` whose
  first entry is `0 0 0 0` and whose 4 others are 255.
- **AC1**: each form runs through the palette tool directly; the `.gpl`'s asset must be `{"colors": [the 16 colors]}`
  exactly (no labels, the file's `Name:` never in the asset), and every other form's asset must have its SHA-256. A
  mismatch names the first color that differs. Under `act_reads_bgr` the `.act`'s hash differs and the first color
  named is color 1, read blue, green, red.
- **AC2**: `{from: 'palette', sprite: <SHA-256 of the walk>}` with the walk as `file` gives exactly the 9 colors in
  first-seen order. The 5,000-color picture is refused with a reason starting `palette.too_many:` that names 5,000
  (`5000`, `5,000` or with a thin space) and 256, and the answer holds no output. Under `keeps_first_256` the same
  import answers a palette of 256 colors.
- **AC3**: the walk's imported palette asset, by its ID, with that asset in `palettes`: `gridHolds` passes the walk
  (cell 16), and fails the walk with one pixel off with a `pixel.off_palette` line naming `walk`, `frame 3` and `(7,
  7)`. That report, with the ID taken out, equals the report `gridHolds` gives for the same 9 colors as a list, with
  the list taken out (whitespace collapsed). Under `grid_id_skips_palette`, run in a child process, the walk with one
  pixel off passes.
- **AC4**: the 64-color asset is `{"colors": [64 colors]}` built here (the asset form the brief gives), its ID its
  SHA-256. `gridHolds` passes the 64-color picture (cell 8) by that ID. `run-procedural.mjs` with `{kind: creature,
  cell: 16, palette: <ID>, frames: 1, seed: 2376}` and the asset as `inputs.palette` is refused with a reason holding
  `palette.too_large_to_draw`, 64 and 32, and no output. Under `procedural_draws_past_32` it writes `sprite`.
  - Second commit, on surfaces of open issues: the sprite import (#516) is the `import` kind's tool whose name matches
    `sprites?-import@x.y.z`, found by registering `packages/jobs/import/index.ts`, run from its `run {dir, entry}` like
    the palette tool, with `{from: 'sprites', file: '.json', layers: 'merge', palette: <ID>}`, the sheet's JSON as
    `file`, the sheet PNG as `image` (a list, as the kind already declares it) and the asset as `palette`. It must not
    refuse; its PNG outputs together must hold all 64 colors and each pass `gridHolds` by the ID. `sprite.rows`
    (#2372) is the tool `packages/jobs/asset-tools/index.ts` registers for the kind `sprite.rows`, run from its folder
    with `{palette: <ID>, cell: [8, 8], legend: {'.': 'none', a: 0, b: 63}, frames: [[8 rows]]}` and the asset as
    `inputs.palette`; it must be refused with `palette.too_large_to_draw`, 64 and 32, and write nothing.
- **AC5**: the doubled `.gpl` imports to its 5 distinct colors, `#14121c` first, with a report holding `duplicates: 1,
  transparent: 0`; the RGBA `.gpl` imports to its 4 opaque colors with `duplicates: 0, transparent: 1`. The `.hex` is
  refused with `palette.unreadable:` naming `line 3`, the `.pal` with `palette.unreadable:` naming 16 and 15, neither
  with an output. Under `keeps_doubled_color` the doubled `.gpl`'s asset lists `#14121c` twice, and `gridHolds` by its
  ID on a 16 px swatch of that color fails with a line starting `palette.unreadable` that names `#14121c`.

## Run them

```
npm ci
NO_COLOR=1 node scripts/throttle.mjs test --wait 30 -- npx vitest run --root tests/acceptance/2376 --testTimeout=600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/2376/tsconfig.json
```

No hub, no built CLI, no Rust, no GPU, no network. Each test spawns the tool it names with `node` and reads its one
JSON line; the pixel checks are imported in-process, except under a plant, where they run in a child process. Nothing
in the folder needs the machine to itself and nothing in it is timed, so it has no `lane.json` and runs in the shared
lane.

## Choices this suite made beyond the brief

- "A pack palette of the same colors" (AC3) is the same 9 colors given as a list, as `palette` takes today; no pack
  palette holds the walk's 9 colors *(chosen)*.
- A refusal's text is the tool's `refused` string, `<code>: <message>`, and "naming" a number accepts it with or
  without a thousands mark *(chosen)*. "Stores nothing" is an answer with no `outputs` *(chosen)*.
- `palette.unreadable` for a doubled color names that color, in any case *(chosen)*.
- The report is matched on `duplicates` and `transparent` only, so other keys may sit beside them *(chosen)*.
- The sprite import's tool name, params, input names and sheet JSON form (an array of frames with `frame`,
  `spriteSourceSize`, `sourceSize`, `duration`, and `meta.frameTags`) are this suite's reading of #516's
  `sprites {file: a sheet with its JSON}`; its frames are any PNG outputs *(chosen)*. `sprite.rows`'s params follow
  #2372's Fields, with the 64-color asset's ID as `palette` *(chosen)*.
