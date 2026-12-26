# Acceptance tests for #5882: plan sheets from a PDF page rendered at a set dpi

Written first, from issue #5882 (its opening, "What this adds" and three acceptance criteria) and its parent #1260,
the design sections #1260 links and base commit `a952c234a0` ("Merge pull request #6107 …", main), by a job that never
saw an implementation, a plan or anyone's notes for this issue. The implementing agent doesn't edit these files
(AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- Issue #5882 and its parent #1260, live (`gh issue view`), `AGENTS.md`, `GLOSSARY.md`, `docs/technical-design.md`.
- `node scripts/design-section.mjs --issue 1260`: Building module, Asset job: imports, Check input: asset kinds,
  Geometry audit: scenes, Units and axes.
- At the base, only to find the surfaces: `crates/deep-canvas-scene3d/src/building/plan.rs` (`calibrated`, `open`,
  `report`: a sheet whose image isn't a PNG is BLOCKED `plan.sheet_unreadable` at `items/<sheet>/params/image`),
  `building/sheet.rs` (the PNG reader), `building.rs` (`params/image` is an asset ref), `spec/building.rs` (the
  `plan.sheet@1` params) and `crates/deep-show/src/verdict.rs` (`assets_of` hands the check the bytes of
  `params/image` from the evidence store; a report's `blocked` makes the row BLOCKED, each entry with its `path`).
- For conventions and reused tools only: `tests/acceptance/1260/` (README, `helpers.ts`, `sheets.ts`) and
  `tests/acceptance/1219/helpers.ts`. This suite imports `../1260/helpers.ts` and `../1260/sheets.ts` read-only: the
  #1260 plan sheet, its document, `judge`, the row readers.

Code was read only to learn the surfaces. Every expected value comes from the issue.

## Run them

```sh
npm ci                          # once, if node_modules is missing
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 30 -- npx vitest run --root tests/acceptance/5882 --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/5882/tsconfig.json
rm -rf tests/acceptance/5882/node_modules/.vite
```

Each file builds `deep-show` once (`useBins(['deep-show'])`, #1219's build) and drives it through `deep-show run`: the
working agent's `deep_show` of each document, then `verdict` on a claim whose one requirement is `plan.overlay`
(#1260's `judge`). All of it is CPU work, so it runs on any machine. `lane.json` runs the folder alone, since every file
starts cargo on this checkout's target. `pdf.ts` imports nothing of vitest, so the PDF can be drawn with plain node
(`node --experimental-strip-types -e "import('./tests/acceptance/5882/pdf.ts').then((m) => …m.planPdf().pdf…)"`).

## Criteria, files and tests

| AC | ID | File | Test |
| --- | --- | --- | --- |
| AC1 | `#5882.471a4d90` | `ac1-pdf-sheet.test.ts` | `… calibrated from the same printed 5.000 m dimension, the PDF reads within 0.1% of 1:100 and passes both passes, as the PNG does` |
| AC2 | `#5882.361ec3ec` | `ac2-two-dpis.test.ts` | `… the two reads give the same m_per_px within 0.1% of each other, compared at one raster resolution` |
| AC3 | `#5882.02e145cd` | `ac3-page-past-last.test.ts` | `… page 2 is blocked, naming the sheet's params/image, where page 1 of the same PDF is read` |

Every test name starts with its criterion's ID (`#5882.` and the first 8 hex digits of the SHA-256 of the criterion's
text, as `scripts/proof-change.mjs` computes it), and each file holds its ID as a literal.

## The surfaces (chosen)

Each is this job's choice where the issue leaves the interface open; an implementation that needs another disputes it
by blind redraft. #1260's chosen surfaces (its README) hold unchanged: the row, its `results` per pass with `holds`,
`share`, `offset`, `m_per_px`, and the BLOCKED row's `blocked` entries with their `path`.

- **The page and the dpi (chosen).** A `plan.sheet@1` names its PDF as it names a PNG, `params.image` the PDF's
  SHA-256 (the document's `assets` holds the same SHA-256 with its license, the bytes in the evidence store), and two
  more params: `page`, the page's number counted from 1 as a PDF viewer shows it, and `dpi`, the raster's resolution
  in pixels per inch of the page. Reason: these are the two numbers the issue names ("a PDF asset and a page, rendered
  at a set dpi"), kept beside `image` so the sheet stays one item.
- **Pixels of a PDF sheet (chosen).** `calibrate` and `origin` are in pixels of the raster that page renders to at the
  sheet's `dpi`, x right and y down from the page's top-left corner, as a PNG sheet's are in its own pixels; the
  result's `m_per_px` is metres per pixel of that raster. Reason: the issue keeps `calibrate` the source of the scale
  and the dpi only the raster's resolution, so a PDF sheet reads exactly as a PNG of its render would.
- **"The same `m_per_px`" at two dpis (chosen).** A pixel at 150 dpi covers two of 300 dpi, so the two reads'
  `m_per_px` are compared at one raster resolution: `m_per_px × dpi` (metres per inch of paper), each read's, within
  0.1% of the other's. Reason: read literally, metres per pixel at two dpis differ by the dpis' ratio for any right
  program, and equal values would mean the scale came from a fixed dpi, which #1260 says the sheet can never do.
- **Blocked, naming (chosen).** The row is `BLOCKED` and an entry of its `blocked` holds, in a field other than the
  prose `what` and `fix`, the path `items/sheet/params/image` (exactly, or ending `/items/sheet/params/image`). Reason:
  that is how the base already blocks a sheet it can't read; the issue says "naming the sheet's `params/image`".
- **The PDF (chosen).** `pdf.ts` draws it at test time with node's own `zlib`, no dependency: a PDF 1.4 file of one
  page (`/Count 1`), MediaBox 360 × 240 pt (5 × 3⅓ in), whose one Flate-compressed content stream fills, in black
  (`0 g`), one `re` rectangle per horizontal run of ink pixels of the #1260 plan sheet's PNG (`planSheet()`, 1:100 at
  300 dpi, 1500 × 1000 px), each pixel 0.24 pt square, then one `f`. So it is vector line work that, rendered at
  300 dpi, falls on exactly the PNG's pixels, and at 150 dpi on half of them each way. The same code gives the same
  bytes, so the SHA-256 is a function of the drawing. Its render (macOS `sips`, 1500 × 1000) was looked at once while
  drafting: the two rooms, both doors and the 5.000 dimension, upright.
- **The documents (chosen).** `pdfDoc(page, dpi)` is #1260's `planDoc()` (the level, the five walls, the two doors)
  with the sheet item's `image` the PDF's SHA-256, `page` and `dpi` added, and `calibrate` (`a`, `b` the printed
  dimension's tick centres, `length: 5`) and `origin` the PNG's values times `dpi / 300`, to 0.001 px; its `assets`
  holds `plan-sheet-pdf`. At 300 dpi they are the PNG's values; at 150 dpi half of them.

## What each test expects

- **AC1.** One scenario shows the #1260 PNG document and the PDF document (page 1, 300 dpi); `verdict` on each. Both
  rows are PASS with both passes holding (the PNG's as the reference "as the PNG does"), and each of the PDF's passes
  reads `m_per_px` within 0.1% of 1:100 at 300 dpi (0.0254 × 100 ÷ 300 m), a share of at least 0.95 and a fit within
  0.01 m, #1260's AC1 numbers for the PNG.
- **AC2.** One scenario shows the PDF at 300 dpi and at 150 dpi, page 1, each calibrated in its own pixels. For each
  pass, `m_per_px(150) × 150` is within 0.1% of `m_per_px(300) × 300`.
- **AC3.** One scenario shows the PDF at page 1 and at page 2, both 300 dpi. Page 1's row is not BLOCKED and has a result
  for each pass (the PDF is read); page 2's row is BLOCKED with an entry naming `items/sheet/params/image`. Page 1 is
  there so a program that blocks every PDF doesn't pass.

## Assumptions the issue leaves open

- "Passes both passes as the PNG does" holds the PDF to the PNG's own #1260 AC1 numbers (share ≥ 0.95, fit ≤ 0.01 m),
  and the PNG document is shown beside it to pass the same way.
- A page past the last doesn't refuse the show; the check, which reads the asset, blocks (#1260's `judge` reads such a
  document as still shown). A sheet's `page` past the PDF's pages is a fact of the bytes, not of the params' schema.
- The second dpi is 150, so the page renders to a whole number of pixels (750 × 500) at both.

## At the base

The base reads only PNG sheets: `sheet::read` answers nothing for a PDF, so `open` fails at `image` and the row is
BLOCKED `plan.sheet_unreadable` at `items/sheet/params/image`; and `page` and `dpi` are no params of `plan.sheet@1`. So
AC1 fails at "is presented" or at "the PDF sheet passes plan.overlay"; AC2 at "the row has a result for the plan pass";
AC3 at "page 1 … is read: its row is not BLOCKED". Each is an assertion. `BASE-FAILURE.txt` is written by the base run,
not by this job.

## Twins

`twins.json` maps each criterion to its planted wrong program, a `lines.json` in `twins/<name>/`, each replacing lines
of the base's `crates/deep-canvas-scene3d/src/building/plan.rs` that a PDF read still goes through once it is rendered
to a raster:

- `scale-5pct-off` (AC1): `calibrated` answers `1.05 * length / px` for `length / px`, a read calibrated 5% off. The
  PDF's `m_per_px` reads 5% over 1:100, past 0.1%, and the passes may fail too; either is an assertion.
- `span-read-at-300-dpi` (AC2): `calibrated` takes the printed dimension's span as 590.551 px, its length at 300 dpi,
  whatever the raster: a scale from a fixed dpi. Both reads give 5 ÷ 590.551 m a px, so `m_per_px × dpi` at 150 dpi is
  half that at 300, past 0.1%.
- `blocked-sheet-unnamed` (AC3): a sheet the check can't open is blocked at `items/<sheet>` instead of
  `items/<sheet>/params/<field>`. Page 2's row is still BLOCKED but no entry names `items/sheet/params/image`, so the
  last assertion fails. An implementation that blocks a missing page by another path than the one these lines write
  disputes this twin by blind redraft.
