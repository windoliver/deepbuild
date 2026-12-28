# Upstream files in this folder

Copied unchanged, at the commit the #515 oracle map pins, under the paths they have upstream (each file's bytes were
checked against the upstream blob at its commit). Only the files the suite's README cites are here, with the project's
own licence file. No GPL file is copied.

| Folder | Project | Commit | Licence | Upstream |
|---|---|---|---|---|
| `rs-tiled-d0f407c779/` | mapeditor/rs-tiled | `d0f407c779d0418976afcb51fd97da52078458a5` | MIT, Copyright (c) 2015-2021 Matthew Hall; `LICENSE` | https://github.com/mapeditor/rs-tiled/tree/d0f407c779d0418976afcb51fd97da52078458a5 |

The files, and how the tests use them:

- `tests/lib.rs`: the upstream tests. Their rules are ported into this suite's own fixture, not run as they are, since
  they need the rs-tiled crate and read its loader, not our import: `test_flipped` (a GID's high bits are flip h
  0x80000000, flip v 0x40000000 and the diagonal turn 0x20000000, the tile id the rest) and
  `test_gzip_and_zlib_encoded_and_raw_are_the_same` (a CSV layer and a base64 zlib layer read to the same cells).
  `../fixtures.ts` writes the 40 x 30 map's `Ground` layer as CSV and its `Top` layer as base64 zlib, with every one of
  the seven nonzero flip and turn combinations among their cells.
- `assets/tiled_flipped.tmx`, `assets/tiled_csv.tmx`, `assets/tiled_base64_zlib.tmx`, `assets/tilesheet.tsx` and
  `assets/tilesheet.png`: the maps those tests read, kept for the record of what was ported. No test here reads them.

mapeditor/tiled at `1fd984638f9898af920103799bcd68b467287295` is GPL, its `tests/` folder included, so nothing of it is
copied. Its error map for a missing tileset image (an isometric 25 x 25 map, 64 x 32 tiles, the tileset
`isometric_grass_and_water` of 24 tiles in 4 columns, its image `../../examples/isometric_grass_and_water_typo.png`)
is written again from that description as this suite's own fixture, `missingImageTmx()` in `../fixtures.ts`, with one
tile placed so the refusal has a tile to name.
