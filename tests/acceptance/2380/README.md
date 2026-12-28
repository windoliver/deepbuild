# Acceptance tests for #2380: a still picture's color profile is applied or named

Written first, blind, from issue #2380 (its body: problem, Scope, Fields, six acceptance criteria, Proof, Depends on),
the design sections it links, and the base commit `a7314d9509` ("Merge pull request #5649 …", origin/main), by a job
that never saw an implementation. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to
a blind redraft of this job (design: Dogfooding).

## What was read

- The issue. Each criterion's ID was computed as `scripts/proof-change.mjs`'s `criterionId` does (SHA-256 of the
  criterion's text, spaces collapsed, first eight hex digits) and checked against the IDs the brief gave.
- `node scripts/design-section.mjs --issue 2380`: Image `image@1` ("Size comes from the probe", "EXIF orientation applies
  on decode, other still formats convert to PNG at intake with the source kept in `made_by`"), Asset, Units and axes,
  and the technical design's Media asset; `docs/technical-design.md`: How we know version 0 works (criteria to tests,
  Wrong programs, Dogfooding); `docs/canvas-primitives.md`'s issue shape `{check, code, severity, …}` and render-back's
  `notices`.
- AGENTS.md.
- At the base, for surfaces only: `crates/deep-codecs/src/lib.rs` (`probe`, `Planted`, `open`, `over_caps`),
  `still.rs` (`probe_jpeg`, `convert`, `jpeg_color`, `rgba`, `PLANT`), `helper.rs` (`Helper::json`: the `workers`
  listing, one `{op, file}` per job), `crates/deep-show/src/media.rs` (`media_import`: a probe job, then a `convert`
  job for a still whose probe says `convert: png`, the reply's `source`, `worker_planted`), `crates/deep-images/src/
  source.rs`; `scripts/benchmark.mjs` (`references`, `fingerprint`, `idleMark`, `idleSince`, `judgeLimit`),
  `scripts/lanes.mjs` and `lanes-lists.mjs` (the lane file); and the suites `tests/acceptance/1488/` (README, helpers,
  intake, probe, orientation), `499/video/helpers.ts`, `1486/helpers.ts`, `195/sprites/helpers.ts` and
  `195-redraft-2373/` (`pixel.grid` is `gridHolds` in `packages/jobs/asset-tools/check/pixel.mjs`), `2423/budget/`,
  `2750-redraft-4688/` and `551/helpers.ts` (how a budget and a reference-Mac part are judged).

## What the base does, as far as reading tells

Nothing here was run on this machine (no cargo, no vitest: the machine is shared and timed readings would be spoiled);
the base run is read by the proof lanes. By reading `a7314d9509`:

- A PNG's probe reports `color: {primaries: bt709, transfer: srgb, matrix: rgb, range: full, assumed}`, with no `tag`
  and no `gamma`; a JPEG's names `primaries: p3` when its ICC profile's text holds "Display P3", but no `tag`. Only WebP,
  GIF, HEIF/HEIC/AVIF, TIFF and BMP reach `convert`, so every PNG and JPEG keeps its bytes: the Display P3 PNG's asset is
  the file, (200, 100, 50) and all (AC1 fails at "the asset is a converted PNG"), the gamma 1.0 PNG stays 128 (AC3),
  the wide-gamut PNG has no `made_by.color` (AC5), and no notice `image.profile_unapplied` exists (AC5).
- The `workers` listing's jobs carry `op` and `file` only, no `decodes` (AC4 and AC6's second test fail there).
- `deep-show run` refuses a scenario whose `planted` it doesn't know (`{"ok": false, "code": "bad_input"}`, as #1488's
  README records), so every planted test fails at the base.
- AC2's first test may pass at the base: it keeps every PNG, which is what that test asks; its wrong program is the plant.

## Run them

```sh
npm ci --ignore-scripts         # once, if node_modules is missing
PATH="$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH" CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  scripts/lease npx vitest run --root tests/acceptance/2380 --no-file-parallelism --testTimeout=3600000 --hookTimeout=3600000 --silent=false
npx tsc -p tests/acceptance/2380/tsconfig.json   # type-check
```

- **Builds.** Each file builds `deep-show` once with #499's `useBinary` (`cargo build --locked --bin deep-show`, debug,
  copied out of `target/debug`); a build that fails fails each test, naming cargo's words.
- **Machines.** The decode worker is macOS's sandboxed process (#498); the conversion itself is the pinned color
  library's, so AC1 to AC5's first tests run on any machine the worker runs on. AC1's comparison with the system and
  AC6's timing are the reference Mac's (below).
- **Tools.** Node and the repo's builds only. On the reference Mac, AC1's third test also runs the system's own
  converter, `/usr/bin/sips -m "/System/Library/ColorSync/Profiles/sRGB Profile.icc"` (missing: `BLOCKED:`); it is
  the criterion's oracle there, not a fixture tool.
- **Folders.** Fixtures and evidence stores go under the OS temp folder (`deep-499-2380-*`, #499's `useTemp`) and are
  deleted after each test. A run with `--root` leaves Vitest's cache in `tests/acceptance/2380/node_modules/.vite`.
- **Lanes.** `lane.json` runs the folder alone (`binary`: every file builds `deep-show` and starts decode workers) and
  names `budgets.test.ts` timed. The whole folder is meant to fit one 20-minute run once `deep-show` is built: the
  slowest part is AC6's twelve `deep-show run`s of a 12-megapixel import.

## The surface under test

`deep-show run` (#393's scenarios, #498's decode-worker calls, #499's documents and `eval`), as #1488 uses it, with the
smallest additions. Every name marked *(chosen)* is this job's; the implementer builds exactly these, or a dispute
goes to a blind redraft.

| Call | What the tests send and read | Criteria |
|---|---|---|
| `media_import {path}` *(base)* | `asset.sha256`; the asset's bytes from the run's evidence store (`<aa>/<62 hex>`), or the imported file itself when the hash is the file's | all |
| `media_import` of a converted still | `asset` is the sRGB PNG by its hash, kept in the evidence store, 8 bits a channel; `asset.made_by.input` the source's SHA-256, kept in the store (#1488); `asset.made_by.color: {from, clipped}` (the issue's Fields): `from` the profile's own name, `clipped` the count of clipped pixels | AC1, AC3, AC5, AC6 |
| `media_import`'s `source` *(base, #1488's convert reply)* | the source's asset with its probe; its `image` stream's `color.tag` *(chosen place for the Fields' `color.tag`)* is the profile's own name. For a still kept as it is, the asset's own probe | AC4 |
| `workers` *(base, #498)* | each job of the `decode_worker` gains `decodes` *(chosen)*: how many pictures that job decoded to pixels, counted by the worker. A `probe` job on the file's hash must show 0 | AC4, AC6 |
| `media_decode {path, out, format: "bgra"}` *(base)* | the worker's decode of the pixel fixture, for `pixel.grid` | AC2 |
| `deep show` then `eval {doc, t, pixels: true}` *(base, #499)* | the snapshot (the board drawn); the replies' `issues` and `notices` | AC5, AC6 |
| scenario `planted` *(base mechanism, names chosen)* | the wrong programs below | AC1–AC5 |

**The notice (AC5).** `image.profile_unapplied` is read from the `issues` and `notices` of the three replies of one run
(the import, `deep show` of a board holding the picture, and its `eval`): an entry whose `code` is
`image.profile_unapplied` and whose JSON holds both the asset's SHA-256 and the profile's own name.

**`pixel.grid` (AC2)** is `gridHolds` in `packages/jobs/asset-tools/check/pixel.mjs` (#195, #2373), called with the
fixture's 16 colors and cell 1, on the kept asset's bytes and on the worker's decode written back to an RGBA PNG.

## The wrong programs

Each is a scenario `planted` name *(chosen)*, reaching wherever the implementer's intake and probe run (the worker, as
`worker_planted` does for #1488's plant). No twins.

| Plant | The wrong program | Test that must fail on it |
|---|---|---|
| `intake_keeps_profile_bytes` | intake keeps a still tagged with a profile as stored, nothing converted | AC1: the pixel (0, 0) is (200, 100, 50) where (215, 93, 31) is due, both named |
| `intake_converts_every_tagged` | intake converts every tagged picture, the sRGB-tagged ones too | AC2: the 16-color sRGB fixture's asset hash isn't the file's |
| `intake_ignores_gamma` | intake reads a PNG's gamma as sRGB's | AC3: the pixel (0, 0) is (128, 128, 128) where 188 is due |
| `probe_decodes_for_tag` | the probe decodes the picture to read its tag | AC4: each probe job's `decodes` isn't 0 |
| `intake_raises_no_notice` | an unapplied profile leaves the picture as stored and raises nothing | AC5: no `image.profile_unapplied` |

## Fixtures

Made at test time by Node (zlib for deflate and CRC), none committed; `helpers.ts` holds the recipes.

- **The profiles.** ICC v4 display profiles built byte by byte: `desc` and `cprt` (`mluc`, en-US), `wtpt` D50, `chad`
  (Bradford, D65 to D50), `rXYZ`/`gXYZ`/`bXYZ` from the published primaries and the D65 white point adapted to D50 by
  Bradford, and one `para` curve (type 3: the sRGB curve, γ 2.4, a 1/1.055, b 0.055/1.055, c 1/12.92, d 0.04045) shared
  by `rTRC`, `gTRC`, `bTRC`. "Display P3" has the P3 primaries (0.680, 0.320), (0.265, 0.690), (0.150, 0.060);
  "Studio Monitor RGB" has sRGB's primaries (0.64, 0.33), (0.30, 0.60), (0.15, 0.06) and the same curve, under a name
  that isn't sRGB's.
- **PNG tags.** `iCCP` (keyword = the profile's name, zlib-compressed profile), `sRGB` (intent 0), `gAMA` (1.0 is
  100000, 0.45455 is 45455). 8-bit RGB, no interlace.
- **The Display P3 PNG (AC1, AC4)**: 12 × 4, three 4 px bands (200, 100, 50), (100, 160, 120), (128, 128, 128). The
  published primaries and curve give (214.90, 92.61, 30.95), (78.42, 161.93, 116.46), (128, 128, 128): the issue's
  values, which `checkFixtures` checks.
- **The Display P3 JPEG (AC4)**: #1486's baseline encoder, 16 × 16 of (200, 100, 50), with the same profile in one
  APP2 `ICC_PROFILE` segment after the JFIF APP0.
- **The kept PNGs (AC2)**: 8 × 4, bands (200, 100, 50) and (100, 160, 120): untagged, `sRGB`-tagged, and with "Studio
  Monitor RGB" embedded. **The pixel fixture**: 16 × 16 of 16 colors (`PALETTE`), pixel (x, y) the color
  (x + 5y) mod 16, so neighbors differ and `pixel.grid` reads 1 px art; `sRGB`-tagged.
- **The gamma PNGs (AC3)**: 8 × 8 of 128 grey, gAMA 1.0 and gAMA 0.45455. 128 as linear light is 187.84 in sRGB.
- **The cut-short PNG (AC5)**: 16 × 16 of (200, 100, 50) with the profile "Wide Gamut Cut Short" (P3 primaries) cut
  after its `cprt` data: the header names the full length, the tag table and `desc` are whole, and the colorants and
  curves are missing.
- **The wide-gamut PNG (AC5)**: 16 × 16 tagged "Display P3"; pixel i (row-major) is, where i mod 7 is 3, P3 red
  (255, 0, 0) or green (0, 255, 0) in turn, else (200, 100, 50), (100, 160, 120), (128, 128, 128) in turn. **It states
  37 clipped pixels**: the 37 red and green pixels fall outside sRGB by 4% or more (red's sRGB-linear green is −0.042,
  green's red −0.225), and every other pixel lies inside by 1% or more.
- **The 12-megapixel photo (AC6)**: 4000 × 3000, red rising left to right, green top to bottom, blue a 64-level 8 px
  checker; one IDAT (deflate level 1) written twice, untagged and tagged "Display P3".

While the suite was written, this Mac's ColorSync (`sips -m "sRGB Profile.icc"`) converted the Display P3 PNG to
(215, 93, 31), (78, 162, 116), (128, 128, 128), the gamma 1.0 PNG to 188, kept "Studio Monitor RGB"'s colors, read
"Display P3" from the PNG and the JPEG, and read no profile from the cut-short PNG; `gridHolds` passed the pixel
fixture. No test reads these readings.

## Criteria to tests

Each test's name starts `AC<n> #2380.<h8>`, the criterion's ID, written literally.

| ID | Test, and the wrong program it fails on |
|---|---|
| AC1 `#2380.b1328a1e` | `convert.test.ts` (3). One: the P3 PNG's intake answers an asset that isn't the file, kept in the store, 12 × 4, 8 bits a channel, every pixel within one code of its band's value (a failure names the pixel, what it is, what is due and the stored color); `made_by.input` is the source's hash, kept; `made_by.color.from` is "Display P3", `clipped` 0; a second run in its own process and store gives the same hash. Two: `intake_keeps_profile_bytes` must fail at (0, 0) naming (200, 100, 50) and (215, 93, 31). Three: on a reference Mac, `sips`'s conversion of the fixture and the intake's agree within one code a pixel; off one, `INCONCLUSIVE:` |
| AC2 `#2380.22c29f63` | `keep.test.ts` (2). One: the untagged, sRGB-tagged and "Studio Monitor RGB" PNGs and the pixel fixture keep their hashes through intake; `pixel.grid` passes the pixel fixture's asset and the worker's decode of it with no finding. Two: `intake_converts_every_tagged` must change the pixel fixture's hash |
| AC3 `#2380.a483fcd4` | `gamma.test.ts` (2). One: the gamma 1.0 PNG's asset is 8 × 8 of 188 within one code; the gamma 0.45455 PNG's asset is the file. Two: `intake_ignores_gamma` must fail at (0, 0) naming 128 and 188 |
| AC4 `#2380.f3afec70` | `probe.test.ts` (2). One: both the P3 PNG's and the P3 JPEG's source probes have `color.tag` "Display P3"; the worker's `probe` job on each file has `decodes` 0; some job of the worker (the conversion) has `decodes` 1 or more, so the count counts. Two: `probe_decodes_for_tag` must fail the count for both |
| AC5 `#2380.df8e22e4` | `unapplied.test.ts` (3). One: the cut-short PNG's asset is the file with no `made_by.color`, the board draws it at (120, 120) within 2 codes of (200, 100, 50), and `image.profile_unapplied` names the asset and "Wide Gamut Cut Short". Two: `intake_raises_no_notice` must fail the notice. Three: the wide-gamut PNG's `made_by.color` is `{from: "Display P3", clipped: 37}` |
| AC6 `#2380.9972c904` | `budgets.test.ts` (2). One: a warm-up pair, then five pairs of `deep-show run`s, each an import of the untagged 12-megapixel photo then of the tagged one (each with `workers`); a run's reading is the tagged run's wall time less the untagged one's, which is the conversion's cost. Every tagged import must be converted, name the profile and show the conversion's decode in a decode worker apart from `deep-show`'s process. `judgeLimit` (limit 300 ms, idle cores and loads per run, `fingerprint`) judges: FAIL fails; anything but PASS is `INCONCLUSIVE:`. Two: a board of the untagged and the sRGB PNG, imported, shown and drawn: every decode-worker job is a `probe` with `decodes` 0, the base's work, and nothing converts |

## Readings where the issue leaves a choice

- **"An sRGB PNG … 8 bits a channel"** is the asset's IHDR bit depth 8 and its pixels; whether it carries an `sRGB`
  chunk, an sRGB `iCCP` or nothing isn't read.
- **"Within one code"** is per channel, per pixel, of every pixel.
- **"Names the source and the profile"** is `made_by.input` (the source's hash, the source kept, #1488's field) and
  `made_by.color.from` equal to the profile's own name, here the `desc` text and the `iCCP` keyword, which agree.
- **"Two intakes give one hash"** is two runs, each its own process and store.
- **"On the reference Mac the system's own conversion"** is `sips` to the system's sRGB profile, on a machine whose
  model, chip and memory are one of `scripts/benchmark.mjs`'s `references` (power and heat don't matter to a color).
- **"Keep their asset hash"** is `asset.sha256` equal to the file's SHA-256.
- **"Every color exact" (AC2)** is `pixel.grid` with no finding, on the asset and on the worker's decode.
- **"Decode count of 0, by the count the worker keeps" (AC4)** is the chosen `decodes` on each `workers` job. The
  intake converts both P3 pictures, so the probe is read as its own job; the conversion's own count proves the count
  isn't a constant 0.
- **"Draws as stored" (AC5)** is the asset being the file and the canonical snapshot's pixel at the picture's middle
  within 2 codes of the stored color (the converted color would be 19 codes off); 2, not 1, leaves the renderer its
  rounding.
- **"Converting … takes under 300 ms once, off the UI thread" (AC6)** is the intake's added wall time for the tagged
  photo over the untagged one, both through `deep-show run`'s dev binary, as the repo reads its budgets off dev
  binaries (`Cargo.toml`'s `profile.dev.package` lines, #96, #1486); and the decode happening in the decode worker, a
  process apart. **"A document of sRGB and untagged pictures gains no work"** is read as the decode worker's work: the
  merge base runs only probes for such a board, so any other job, or a probe that decodes, is work gained. Its timing
  against the merge base is the local preflight's, not this suite's.

## Known limits

- AC1's third test and AC6's first are `INCONCLUSIVE:` off a reference Mac (and AC6's on a loaded one); neither can
  pass anywhere else. AC6's second is a count and is judged on any machine.
- The web player and the app's chrome thumbnails aren't driven; AC5 draws through `deep-show`'s canonical snapshot only.
- A CMYK still, an ink profile and a gain map are outside this suite (Not in this task, or no criterion names them).
- The Proof's pictures (the photo before and after beside the system's viewer) are the PR's, not this suite's.

## What the implementer adds outside this folder

- The decode worker: the probe's `color.tag` (`srgb`, `none` or the profile's name) and `gamma`; at intake, the
  conversion of a still whose profile is neither absent nor sRGB-equivalent, and of a PNG whose gamma isn't sRGB's,
  to an sRGB PNG with `made_by.color: {from, clipped}`; `decodes` on each job the `workers` listing shows.
- The notice `image.profile_unapplied` naming the asset and the profile.
- The five plants above in `deep-show`'s scenario `planted`.
- If the conversion's crates are slow in the dev binary, `profile.dev.package` lines for them, as #1486 did.

## Files

| File | What |
|---|---|
| `README.md` | this |
| `helpers.ts` | the profiles, PNG and JPEG writers, fixtures and their checks, the pixel, notice and job readings; imports #1486's JPEG encoder, #499's builds and scenarios and #1488's `deep-show run` driver and PNG reader, unchanged |
| `convert.test.ts` | AC1 (3 tests) |
| `keep.test.ts` | AC2 (2) |
| `gamma.test.ts` | AC3 (2) |
| `probe.test.ts` | AC4 (2) |
| `unapplied.test.ts` | AC5 (3) |
| `budgets.test.ts` | AC6 (2) |
| `lane.json` | runs the folder alone; `budgets.test.ts` timed |
| `tsconfig.json` | the type-check |
