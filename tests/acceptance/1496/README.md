# Acceptance tests for #1496: Korean, Hindi, Bengali, Tamil, Telugu, Thai and Hebrew text draws from bundled faces

Written blind from issue #1496 (its title and body only), the design sections it links and base commit `1c55869618`
(origin/main), by a job that never saw an implementation. The implementing agent doesn't edit these files (AGENTS.md,
Proof); a dispute goes to a blind redraft of this job.

## What was read

- Issue #1496: scope, the seven acceptance criteria, the proof line ("A `deep-text` test over the fixture strings, on
  the real bundled faces, with both planted cases") and its dependencies #417 and #390.
- `docs/canvas-primitives.md`: Text `text@1` (one shaper; runs, hit tests, fit checks and drawing read one shaped
  run; `fallback`; `text.glyph_missing {item, grapheme}`; "be measured by one engine and drawn by another" is
  forbidden) and Look `look@1` (`fonts`, `fallback`: the seven Noto Sans faces after the Latin, Greek, Cyrillic, Han,
  kana and Arabic faces, each with its license file, in one fixed order; a Thai line with no break doesn't fit and
  ellipsizes).
- At the base: `crates/deep-text` (`src/fonts.rs` `FACES`, `src/shape.rs` fallback, `missing`, the grapheme cut of the
  ellipsis, `src/unicode.rs`), `crates/deep-text-lines` (`deep-text fit | shape | fonts | graphemes`),
  `crates/deep-fonts` (the font folder beside the binary), `crates/deep-marks-render` (`deep-canvas-render look |
  check | raster | render`, the planted `font_skips_digest`, the glyph report, `hit` and `carets`),
  `crates/deep-canvas-marks/looks/*.json` and `packs/studio-1.0.0/looks/*.json` (`fonts`, `fallback` = `cjk, arabic,
  emoji`), `scripts/app-bundle`.
- Suites for conventions: 417 (fallback, licence oracle, fsType), 390, 381, 1042, 1215 (`hit`, `carets`), 1484 (#390's
  bar), 4394 (the font folder, `font_skips_digest`, `DeepBuild.app`'s `Contents/Resources/fonts`, `lane.json`).

## The fixtures

One text per script, set at 13 u in the body role with no `lang`, so the look's fallback list alone picks the face:

| Script | Text |
| --- | --- |
| Hangul | 한국어 텍스트 |
| Devanagari | क्षमा करें (its first grapheme is the cluster क्ष) |
| Bengali | বাংলা লেখা |
| Tamil | தமிழ் எழுத்து |
| Telugu | తెలుగు లిపి |
| Thai | สวัสดีครับ (marks on ว, ด and ร) |
| Hebrew | שלום עולם |

AC5's sentence: ภาษาไทยเขียนติดกันโดยไม่มีช่องว่างระหว่างคำ, in a 120 u box on one line.

## Criteria and tests

| Criterion | File | Tests |
| --- | --- | --- |
| AC1 one fixture per script passes check and draws ink at 13 u, each grapheme in the expected face; a planted look without that face fails `text.glyph_missing`, naming the grapheme | `ac1-scripts.test.ts` | "each of the seven fixtures passes check in the clean look and draws ink at 13 u, every grapheme of its script set in the first face of the look's order whose character map holds it"; "every shipped look lists the faces already listed first, all in one fixed fallback order, and passes check on the seven fixtures"; twin: "the clean look with the face that draws a script taken off its fallback list is refused by check and raster with text.glyph_missing, naming the item and each grapheme no other face holds" |
| AC2 क्ष is one grapheme and fewer glyphs than code points, a Thai mark sits on its base, a Hebrew line runs right to left; a planted face with its shaping tables stripped fails, naming the cluster | `ac2-shaping.test.ts` | "the shaper reads क्ष as one grapheme of the Hindi fixture, and the canvas draws it in fewer glyphs than its three code points"; "each Thai mark of สวัสดีครับ draws over its base's ink, above its top, and the Hebrew line שלום עולם runs right to left"; twin: "the Devanagari face with its GSUB, GPOS and GDEF tables stripped, drawn through the planted loader that takes a face's bytes as read, fails the shaping check, naming क्ष" |
| AC3 each fixture's live atlas frame and Vello CPU snapshot agree at #390's bar | `ac3-atlas.test.ts` | "each of the seven fixtures drawn at 13 u in the live atlas frame holds its Vello CPU snapshot's summed coverage within 2% and its centroid within 0.1 device px, at zoom 2"; "the bar refuses a snapshot one device pixel lower than the frame, naming the run" |
| AC4 runs, hit tests and the fit check treat a cluster as one grapheme; a planted count by code point fails, naming the cluster | `ac4-clusters.test.ts` | "runs on graphemes 0 and 1 of क्षमा करें style every glyph of क्ष and of मा, the glyphs counting one index a grapheme"; "a hit test across the ink of क्ष and of मा answers that grapheme's index, and the text has one caret a grapheme boundary"; "the fit check of क्षमा करें in boxes from 4 u to its width cuts on grapheme boundaries only, reports each cut text as not fitting, and draws the cut it reports"; twin: "the planted count by code point fails the run, hit and cut checks, naming क्ष" |
| AC5 a Thai sentence wider than its box reports that it doesn't fit and ellipsizes on a grapheme boundary; a planted cut inside a cluster fails, naming the cluster | `ac5-thai-fit.test.ts` | "the Thai sentence in a 120 u box reports fits: false, and the fit check and the canvas cut it on one grapheme boundary, ending in an ellipsis, its Thai drawn from the expected face"; twin: "a planted cut inside a Thai cluster fails the cut check, naming the cluster" |
| AC6 every new face has its license file and an embedding bit that allows embedding; a planted face without them fails the font check, naming the file | `ac6-licenses.test.ts` | "the faces that draw the seven scripts are new bundled faces, each with its license file beside it and embedding bits that allow embedding, and every shipped look names each with embed: true and its license"; twin: "each new face copied without its license file and with restricted embedding bits fails the font check, naming its file" |
| AC7 added font bytes stay within 8 MB (drafted), read from the release app | `ac7-size.test.ts` | "DeepBuild.app from scripts/app-bundle ships a face for each of the seven scripts, and its font files hold at most 8,000,000 bytes more than the merge base's"; "the budget takes 8,000,000 added bytes and refuses 8,000,001" |

## Readings

- **The expected face** of a grapheme is the first face, in the look's order (the body face, then its `fallback` list),
  whose own character map holds every code point of the grapheme but white space and default-ignorables, read from
  the font file test-side (text@1: "a grapheme the run's font lacks is set in the first face that has it"). Only
  graphemes holding a letter of the fixture's script are held to it; spaces may come from the body face.
- **Draws ink**: every script grapheme draws a glyph that is not `.notdef` and one of its glyphs has an outline, and
  the frame holds inked pixels.
- **The planted look** is the clean look with the face that draws the fixture's first script grapheme taken off its
  `fallback` list, built test-side; `check` must name the item and every script grapheme no remaining face holds, and
  `raster` must refuse with `text.glyph_missing`.
- **Fewer glyphs than code points**: the glyphs `raster` reports for the grapheme index of क्ष number fewer than three.
  **A Thai mark sits on its base**: in each Thai grapheme with an above mark, the mark glyph's ink (its outline at its
  pen) centres over the base glyph's ink and above its top. **A Hebrew line runs right to left**: each grapheme's
  leftmost pen lies left of the one before it.
- **The stripped face** is the face that draws क्ष, copied with the directory tags of GSUB, GPOS and GDEF changed so
  no shaper finds them, into a `fonts` folder beside a copy of `deep-canvas-render` (#4394's folder), drawn with the
  planted `font_skips_digest` loader so its changed bytes load. The shaping check must fail, naming क्ष.
- **#390's bar** is #1484's reading of it: the live frame (`render`, GPUI's frame path drawing from the canvas's atlas)
  against the Vello CPU snapshot (`raster`), summed coverage within 2% and coverage centroid within 0.1 device px, the
  run alone in a figure in the clean look's dark theme at zoom 2.
- **Runs count a cluster as one index**: runs `{from 0, to 1, accent}` and `{from 1, to 2, muted}` style every glyph of
  क्ष and of मा and no other, and the glyphs' grapheme indices run 0, 1, 2… in order, one a grapheme. **A hit test
  never lands inside a cluster**: `hit` at five points across each of the two graphemes' advance answers that
  grapheme, and `carets` holds one caret a grapheme boundary.
- **The fit check** is `deep-text fit`; it must report `fits: false` for a cut text and its `shown` must be what
  `raster` draws for the same text, size, box and line limit (text@1: one shaped run for fit and drawing).
- **The planted count by code point** and **the planted cut inside a cluster** are built test-side and fed to the same
  checks: the real report's glyphs re-indexed by the code point their grapheme starts at and restyled as runs counted
  that way would style them, hits that answer the code point under the pointer, one caret a code point, and a cut one
  code point into a cluster. Each must fail, naming the cluster.
- **The font check** is test-side, as #417's: for each new face (`deep-text fonts` lists it and the base's eight faces
  don't include it) the license `deep-text fonts` records allows embedding, its license file sits beside the face and
  holds that license's text, and the face's OS/2 fsType is neither restricted nor bitmap-only. The planted folder holds
  each new face with fsType 0x0002 and no license file.
- **8 MB** is 8,000,000 bytes (as #4394 read 13 MB). **Added font bytes** are the font files in the app's
  `Contents/Resources/fonts` less the font files in `crates/deep-text/fonts` at `git merge-base HEAD origin/main`.
  **The release app** is `scripts/app-bundle`'s `DeepBuild.app`, the bundle `scripts/release.mjs` zips.

## How it runs

```sh
npm ci   # once, if node_modules is missing
export CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR=$PWD/target
scripts/lease cargo build --locked --bin deep-text --bin deep-canvas-render
node scripts/throttle.mjs test --wait 30 -- env NO_COLOR=1 npx vitest run --root tests/acceptance/1496 --no-file-parallelism --testTimeout=600000
npx tsc -p tests/acceptance/1496/tsconfig.json
```

Each file runs `cargo build --locked --bin <name>` before its tests (a no-op after the build above) and reads the
binary from `$CARGO_TARGET_DIR/debug`. `ac3-atlas.test.ts` needs macOS (GPUI's offscreen Metal renderer); elsewhere it
fails `INCONCLUSIVE:`. `ac7-size.test.ts` runs `scripts/app-bundle`, which builds `deep-app`; it is slow, and the lane
runs it alone (`lane.json`). Temporary folders go under the OS temp folder and are deleted.

## Surfaces these tests read that the base lacks

- Bundled faces for Hangul, Hebrew, Devanagari, Bengali, Tamil, Telugu and Thai in `crates/deep-text/fonts`, each
  listed by `deep-text fonts` with its `license` and its `license_file` beside it, and so shipped by
  `scripts/app-bundle` in `DeepBuild.app/Contents/Resources/fonts`.
- Every look that `deep-canvas-render look {"list": "shipped"}` lists names them in `fonts` (`embed: true`, the face's
  license) and lists them in `fallback` after `cjk`, `arabic`, `emoji`, one list in every shipped look.
- `deep-text fit` sets a grapheme the role's face lacks in the shipped looks' fallback faces, as a text@1 item in the
  clean look is drawn, so its `shown` for a Thai or Devanagari text in a box is the `texts.<item>.shown` that
  `deep-canvas-render raster` draws for the same text, size, box and `max_lines`.

Everything else the tests read exists at the base: `deep-text graphemes`, `deep-canvas-render check`, `raster` with
its glyph rows (`font`, `id`, `grapheme`, `role`, `advance`, `transform`, `outline`), `hit` and `carets`, `render`, the
planted `font_skips_digest` and the `fonts` folder beside the binary. No new planted value is asked for.

## The base run

`BASE-FAILURE.txt`: INCONCLUSIVE. The throttle gave no test grant in two 30-minute waits, so the suite did not run at
the base; it records what the base binaries answer to one probe and what each test is expected to do there.
