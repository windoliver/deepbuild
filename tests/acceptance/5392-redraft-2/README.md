# Second blind redraft of #5392's plays criterion

Written blind from issue #5392's body, the design and the base commit `5f4657f3b4`, by a job that saw no
implementation, no other branch, pull request or worktree, and no other `5392*` suite. The implementing agent doesn't
edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft.

## What was read

- Issue #5392's body: the web player's `crates/deep-player/src/draw.rs` (`evaluated`) reads a bundle's assets from
  its store for meshes but never calls `deep_canvas_scene3d::terrain::set_reader`, so a heightmap plate is refused
  at `params/terrain/height` in the player.
- At the base, for surfaces only: `crates/deep-player/README.md`, `src/draw.rs`, `src/gpu.rs` (`show`, `show3d`),
  `src/play.rs` (the ground a refused frame is filled with), `web/element.js` (the canvas is the document's size; a
  seek draws at once); `crates/deep-show/src/export/web.rs` (the bundle takes every hash the document names from the
  evidence store; the index page's policy), `src/evidence.rs` (the store's `<2 hex>/<62 hex>` layout),
  `src/extended.rs` (`hashes`).
- The suites `5328/` (the heightmap plate, its strip map and the strip reading, imported) and `1042/` (`deep-show`
  built with `full`, the web export, the bundle server, headless Chrome on WebGPU and the canvas read-back, imported).

## The surface

`deep-show run`: the plate shown with `deep show`, then `export` with `video.codec: web`; the bundle's folder served
on loopback and its `index.html` opened in headless Chrome; the `<deep-player>` element's `ready` and `currentTime`;
the player's canvas read back as a PNG. The index page's policy (`img-src 'self'`, `connect-src 'self'`) blocks a
`data:` image in the page, so the picture is never loaded in the page: the canvas's `toDataURL` is taken in the task
that drew it (1042's `Page.canvas`, a seek away and back) and decoded in the test. A read-back whose every pixel is
transparent is a canvas the browser didn't hand back: `BLOCKED`, never a pass. No WebGPU adapter, no Chrome at
`CHROME_BIN` and a page the browser can't load are `BLOCKED` by 1042's helpers.

## The fixture

5328's plate: a terrain `plate@1` 32 × 32 m at 1 m spacing, unlit white over a black sky, through an orthographic
camera 40 m wide (320 × 240 px) from `[0, 54, 50]` toward `[0, 4, 0]`. Its height is `{heightmap: {sha256, range:
[1, 7]}}`, a 16-bit greyscale PNG of four strips across x holding 5, 1, 7 and 3 m, put into the export's evidence
store by its hash and named in the document's `assets`. The reading takes the first row with red ≥ 128 in the column
at each strip's middle, turns it back into a height and holds it to the strip's height within 0.4 m.

## Criteria to tests

| ID | Criterion | Test (`plays.test.ts`) | Expected |
|---|---|---|---|
| `#5392.a5601906` | Set the terrain reader from the bundle's store, so a heightmap plate plays in the web player as it draws in the app. | "the exported bundle of a heightmap plate holds its heightmap, and the web player draws each strip's top edge at its heightmap height" | the export is `exported`; the manifest lists one file keyed by the heightmap's SHA-256; the player is ready; strips read 5, 1, 7 and 3 m ± 0.4 |
| `#5392.a5601906` | planted twin | "planted twin: the strip reading tells the heightmap's heights from a flat 3 m plate …" | a flat 3 m plate's bundle reads 3 m on every strip and fails strips 0, 1 and 2 against 5, 1, 7, 3; a copy of the heightmap bundle with the heightmap's file taken out of its manifest and folder doesn't play or fails all four strips |

The base is the first wrong program: its player refuses the plate's height and fills the frame with its ground, so
the first test should fail at "the played plate stands at the heightmap's heights" on all four strips. The twin
doesn't depend on the fix and should pass at the base too. The app's own drawing of the same plate is #5328's suite;
here the heights the app draws are the fixture's own.

## Run it

On a Mac whose headless Chrome gives WebGPU and reads WebGPU canvases:

```sh
npm ci
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/5392-redraft-2 --no-file-parallelism plays.test.ts --testTimeout=3600000
node node_modules/typescript/bin/tsc -p tests/acceptance/5392-redraft-2/tsconfig.json
rm -rf tests/acceptance/5392-redraft-2/node_modules
```

The file builds `deep-show` once (`cargo build --locked --bin deep-show --no-default-features --features full`) and
copies it out of `target/`. The folder runs alone (`lane.json`): it shares the GPU and this checkout's `target/`.
Not run here: only the type check (exit 0).
