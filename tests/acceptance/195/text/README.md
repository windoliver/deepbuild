# Acceptance tests for #195, part T: text in a pixel font and the pictures

Written first, blind, from issue #195, the design sections it links and the base commit fe5c2e690b, by a job that
never saw an implementation; none existed, and no other worktree, branch, pull request or stash was read. Part T of
three (J: jobs, S: sprites and checks, T: this folder) covers criteria 9 and 10. The implementing agent doesn't edit
these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- Issue #195: Scope, Fields, the ten criteria (IDs by `scripts/proof-change.mjs`'s rule), Proof, Oracle.
- `node scripts/design-section.mjs --issue 195`; in `docs/canvas-primitives.md` also Text `text@1`, Look `look@1` and
  its indexed basis, Mark set: atlas tiles, Mark set: hex grid, Pack.
- The owner's surface brief for the blind jobs (the pack's fields and its check, the jobs' tools, text in a pixel font,
  the two-GPU and taste rules).
- For surfaces only, read and imported, never edited: `tests/acceptance/464/helpers.ts` (the indexed look, `film2d`'s
  frame and index-target readers, the GPU family), `tests/acceptance/1056/` (records from a second GPU),
  `tests/acceptance/161/` (`deep-show run`'s `install_pack` and `packs`, a pack copy changed in one field),
  `tests/acceptance/467/` and `tests/acceptance/1653/helpers.ts` (`deep-canvas-render raster`, atlas tile sets, the asset
  store, PNG writing), `tests/acceptance/536/` (pictures and `TASTE.json`), `tests/acceptance/969/` (the asset-tools
  plug-in registered through a Proxy and a tool spawned from its `run.dir`; the taste test).
- At the base, for shapes only: `crates/deep-show/src/{hub.rs,packs.rs}` (`install_pack`), `crates/deep-canvas/src/document/mod.rs`
  (an issue's `path` and `what`), `crates/deep-gpu-layer/src/{marks2d_call.rs,records.rs}` (`film2d`'s `packs`),
  `crates/deep-canvas-marks/src/atlas.rs` (margin, separation, a square cell's centre), `packages/jobs/asset-tools/index.ts`.

## Criteria to tests

| ID | Criterion (short) | Test | Twin |
| --- | --- | --- | --- |
| AC9 #195.ad1ad2e5 | "128" in the 3 × 5 font at scale 2 on a 320 × 180 indexed look covers exactly its cells as 2 × 2 blocks, origins 8 apart, same on two GPUs; a 4-wide glyph row refused at pack check; a planted outline renderer fails naming the pixel | `ac9-pixel-font.test.ts`: the cells; the two GPUs; the planted renderer; the pack check | `pixel_font_outlined`, `glyph_row_4_wide` |
| AC10 #195.b3a91ed0 | Screenshots of the fixture sprites, the transition tiles, the packed atlas and the text from the renderer's own output, one recorded taste call, INCONCLUSIVE without it | `ac10-taste.test.ts` | none (a taste call) |

## Run them

```sh
npm ci                          # once, if node_modules is missing
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/195/text \
  --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/195/text/tsconfig.json
```

Each binary is built with cargo on its first use in a file, not before (`deep-gpu`; `deep-show --no-default-features
--features full`; `deep-canvas-render`), from `CARGO_TARGET_DIR` when set, and copied out of the target folder; so a test
that fails on a missing pack or job fails before any build. The folder runs alone (`lane.json`). Off macOS a test that
draws on the GPU fails `INCONCLUSIVE:`, never passing. Nothing is timed. Every process is the test's own child; nothing
leaves the machine; no model is called.

The two-GPU leg: the test writes this GPU's record `index-record-195-text128-<family>.json` (`{issue: 195, gpu:
{family}, indices: {text128: <sha256 of the index target>}}`) into `DEEPBUILD_EVIDENCE_DIR`, else
`$TMPDIR/deep-195-evidence`, and compares it with the record file `DEEPBUILD_SECOND_GPU_RECORD_195` names. Without one
from another GPU family it fails `BLOCKED:` with its one unblock ask (run the same test on a Mac of another family at
this tree and name its record), never passing.

## The taste call

`ac10-taste.test.ts` writes `docs/evidence/195/sprites.png`, `transitions.png`, `atlas.png` and `text-128.png`, each
exactly as the renderer wrote it, and prints their SHA-256s. Record the call in `tests/acceptance/195/text/TASTE.json`
as #536's: `{issue: 195, criterion: "#195.b3a91ed0", verdict: "looks_right" | "looks_wrong", who, when (ISO 8601),
screenshots: {"sprites.png": sha256, "transitions.png": sha256, "atlas.png": sha256, "text-128.png": sha256}, note,
maker}`. No call, or one on other pictures, is INCONCLUSIVE; `looks_wrong` fails. The test judges no picture, and no
test in this folder reads a picture to judge a criterion: criterion 9 reads the index target.

## Surfaces this suite invented (beyond the brief)

All marked as this job's own; an implementation may dispute any of them through a blind redraft.

- The text fixture: a `text@1` item `label` with `{text: "128", font: "pixel@1/3x5", scale: 2, paint: {fill: {role:
  "glyph"}}}` at `at.pos` (160, 120, 0), in a 1280 × 720 document drawn by #464's `indexedLook` (320 × 180 at scale 4,
  palette `[ground, glyph]`, so the glyph role is index 1). The document lists `packs: ["deepbuild/pixel@1.0.0"]` and
  the `film2d` call `packs: ["packs/pixel-1.0.0"]`, as #161's suite passes fx@1 *(chosen)*.
- `deep-gpu run --planted pixel_font_outlined` reached as #464's plants are (a `--planted` flag), the brief's name.
- The two-GPU record file and its name, in #464's form, above.
- The twin fixture `glyph_row_4_wide`: a copy of `packs/pixel-1.0.0` whose 3 × 5 glyph `Q` has its first row `####`,
  offered as `deepbuild/pixel` in a fresh `deep-show run` process with its own evidence folder (as #161's twins).
- The pictures: 40 fixture sprites of 16 px (seeded mirrored shapes in a 16-color fixture palette of this suite's, one
  named `door_open`), and 16 px floor, wall and water base tiles in that palette; each set packed by `atlas.pack`
  (cell [16, 16], padding 1, size 512) run as its tool; the transitions from `tiles.transitions` (pairs floor.wall,
  floor.water, wall.water, `corners_and_sides`, `ragged`, seed 195, the palette as a list). `raster` draws each atlas as
  an atlas tile set with `atlas {cell [16, 16], margin [1, 1], separation [2, 2], padding 1}` (the brief's layout), the
  sprites eight to a row at zoom 4 and each pair's 47 tiles sixteen to a row at zoom 3, and the sprites' atlas whole as
  one row whose cell is [512, 512], padding 0, at zoom 2. The text picture is `film2d`'s `final` frame.
- The picture names and `TASTE.json`'s place in this folder.

## Readings where the issue leaves a choice

- "Covers exactly the cells its glyph rows list": every target pixel holding the glyph role's index is one a `#` cell
  of glyph g, row r, column c covers, at x = 40 + 8g + 2c (+0, +1) and y = 30 + 2r (+0, +1), and every such pixel holds
  it; the index of the pixels around the text isn't read *(chosen)*. The origins' step, 8, is the criterion's; the
  shipped font is read for cell [3, 5] and advance 4, and each glyph of "128" for five rows of three cells with at
  least one `#`.
- "Refused at pack check, naming the font and the glyph": the copy's outcome is `refused` with an issue at
  `fonts/3x5/glyphs/Q` whose `what` holds `3x5` and `Q` as a whole token; the shipped pack is admitted (`installed`,
  version 1.0.0, no issue but warnings) *(chosen)*.
- "Fails, naming the pixel": the planted renderer's index target gives at least one coverage failure naming a pixel
  `(x, y)` *(chosen)*.
- "The packed atlas" in criterion 10 is the 40 fixture sprites' atlas *(chosen)*.
- `atlas.pack`'s `tiles` input holds each distinct PNG once: names whose tiles have the same bytes (mask 0 of
  floor.wall and floor.water is floor whole) share one input, found by its SHA-256 *(chosen)*.

## Base result

`BASE-FAILURE.txt`: every test fails for the expected reason at the base, none passes.
