# Acceptance tests for #4370, redrafted: AC1 as amended, and AC3's parity and planted decoders without its timing

Written blind from issue #4370 as its owner amended it on 2026-12-02, the design it links and the base commit
`cca70d6f7` ("Merge pull request #4327 …"), by a job that never saw an implementation. The implementing agent doesn't
edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

This folder replaces `tests/acceptance/4370/lockfile.test.mjs` for AC1. That file was written after this base by
another blind job; this job never saw it, and names it here only so the redraft can be registered
(`redrafted['tests/acceptance/4370/lockfile.test.mjs'] = 'tests/acceptance/4370-redraft-amended/'` in
`scripts/lanes-lists.mjs`, which the implementer adds). AC3's tests here are new; they are not judged against any
earlier file.

## What was read

- Issue #4370: its problem, Scope, five criteria, the "Amended 2026-12-02 (owner)" paragraph (AC1 no longer holds the
  lock to 980 packages; AC3's 2x p50 and AC4 are best effort and not judged for closing) and its Proof line.
- `docs/technical-design.md`: Numbers version 0 has to hold (the one section `node scripts/design-section.mjs --issue
  4370` prints), and `docs/canvas-primitives.md` "Image `image@1`" (its link in the issue is broken): "a level is a
  box reduction by a power of two in linear light … kept by hash as a proxy, and canonical renders use the same levels".
- At the base, for surfaces only: `crates/deep-images` (`level.rs`: `Level`, `reduce`, the stored form `DLV1` + width +
  height + RGBA and its sha256, the pinned sRGB transfer through f32 tables; `lib.rs`: `Plant`, `make`, the proxy rows
  `proxies/<aa>` of `source level x y w h flip tool sha256`), `crates/deep-codecs/src/lib.rs` and `maps.rs`
  (`--planted applies_image_gamma` on the decode worker's `transcode`), `crates/deep-marks-render` (`raster`'s
  `planted` names and its `levels` answer), `scripts/repo-rules.mjs` (no `single-version` check at the base) and
  `scripts/lanes-lists.mjs` (the `lane.json` shape).
- Prior suites, for conventions: `tests/acceptance/1486/` (its README, `helpers.ts`, `levels.test.ts`, `grid.test.ts`:
  this folder imports its pictures, stores, build and `raster` call) and `tests/acceptance/423/` (README, `encoding.test.ts`,
  `helpers.ts`: the planted `applies_image_gamma` and its gAMA 0.2 fixture).

## Criteria to tests

IDs are `scripts/proof-change.mjs`'s: the first 8 hex digits of SHA-256 of each criterion's text, trimmed, whitespace
collapsed. AC1 keeps `#4370.9f40e638`, the ID the owner gave this redraft for AC1 as amended.

| ID | Criterion (as amended) | Test, what it asserts, and the wrong programs it catches |
|---|---|---|
| AC1 `#4370.9f40e638` | Root `Cargo.lock` eliminates duplicate `vello_cpu`, `vello_common`, `glam`, `png`, `zune-jpeg` and `gif` versions; a check fails if a second version of any of those re-enters root `Cargo.lock` | `lockfile.test.mjs` (1) "each of the six crates is in root Cargo.lock at exactly one version": reads `[[package]]` blocks; none of the six missing or at two versions. Catches: the base (all six duplicated); a crate dropped from the lock. (2) "the lockfile judge, given the real lockfile with a second glam or a second png planted, names exactly that crate": the planted twin of (1)'s judge; passes at the base. (3) "repo-rules prints PASS single-version on the real lockfile and FAIL single-version naming exactly glam, then exactly png, on a copy with that crate's second version planted": copies the checkout's files to the temp folder, writes the planted lock and runs `node scripts/repo-rules.mjs` there. Catches: the base (no such check); a check that reads another file, names every crate, or names none |
| AC3 `#4370.f5600003` | `deep-images` decodes and builds full mip pyramids for #1486's 1,000-tile grid fixture with pixel output within 0–1 LSB of the merge base and identical `Level::sha256` where byte-exact; a planted decoder that silently applies PNG `gAMA` or skips linear-light conversion fails #423/#1486 tests (the 2x p50 is not judged) | `parity.test.ts` (1) "all 1,000 grid pictures decode and reduce to levels 0 to 10 …": every level of every picture, read back from the store's kept proxies, either carries the base's name or is within 1 LSB of the base's pixels and then not byte-exact. (2) planted `applies_image_gamma`: #1486's PNG 1 with a gAMA 0.2 chunk (#423 AC4's value): the real decoder gives the base's pyramid, the planted one fails parity. (3) planted `skips_linear_light`: pictures 0 (JPEG) and 1 (PNG): the real reduction gives the base's, the planted one fails parity at levels 1 to 6 of both. Catches: a decoder or reduction off the base by 2 LSB anywhere; a SIMD reduction that renames byte-exact levels (another stored form or hash); a decoder that reads gAMA; a reduction in codes |

AC2, AC4 and AC5 have no tests here: AC2 is #220's suite run from the standalone workspace, AC4 is timing only, and AC5
is the existing suites run unchanged.

## The surface AC3 calls

`deep-canvas-render raster` (one JSON line in, one out), as #1486 runs it, built `cargo build --locked --release --bin
deep-canvas-render` once per file and copied out of `target/`:

```json
{"doc": <board>, "look": {"light": {"ground": [128,128,128], "ink": [0,0,0]}}, "view": {"zoom": 1}, "store": "<flat store>", "out": "<png>", "planted": "applies_image_gamma" | "skips_linear_light"}
```

The board holds, for each picture, 11 `image@1` items `fit: fill` at 0.75 of level k's size (k = 0 … 10), so each asks
level k; 16 pictures a request (176 items). The test reads:

- the answer's `ok: true` and `levels: {"p<n>k<k>": k}` (each item drew level k);
- the store's `proxies/<aa>` rows: exactly one row `<source sha256> <k> 0 0 1024 640 0 <tool> <level sha256>` for each
  picture and level (the tool word is not read, so a new `TOOL` version is fine);
- the file named by the row's last field: its bytes hash to that name, start `DLV1`, then width and height (u32 LE),
  then RGBA; `Level::sha256` is that name.

`planted` on `raster` is new: the implementation adds two `deep_images::Plant` names reachable there,
`applies_image_gamma` (the image path's decoder applies a PNG's gAMA, as #423's transcode plant does) and
`skips_linear_light` (the box reduction averages sRGB codes, not linear light). Any other wiring is the implementer's;
the test only needs `raster` to accept the name and draw through the plant, keeping its levels as proxies.

## Readings where the issue leaves a choice

- **AC1's check.** "A check fails if a second version … re-enters root Cargo.lock" is read as the repo's rules check:
  `node scripts/repo-rules.mjs`, run on a copy of the checkout with a planted `Cargo.lock`, prints a line `FAIL
  single-version: …` naming the crate (as a whole word) and no other of the six, and on the real lockfile prints `PASS
  single-version: …`. The planted versions are `glam 0.24.2` and `png 0.16.8`, each a copy of the real block with its
  version changed and its checksum dropped. The test reads only `single-version` lines; other checks' lines (in the
  copy some fail, as git's index there is fresh) are not judged. The 980-package limit is gone, as amended.
- **"Within 0–1 LSB of the merge base."** Per 8-bit channel of every level's straight RGBA, alpha included.
  "Identical `Level::sha256` where byte-exact": a level whose pixels equal the base's must carry the base's name.
- **The merge base's levels** are recorded, not recomputed at run time: `base-levels.json` holds, for each of the
  1,000 grid pictures, the first 16 hex digits of each level's `Level::sha256` at `cca70d6f7` (read through the
  surface above). Where a level's name differs, its pixels are compared with the base's pixels, which this folder gets
  two ways: for the PNGs (odd n) by an independent reference in `helpers.ts` (`referencePyramid`: the design's box
  reduction by 2 in linear light through the pinned sRGB transfer, f32 tables as the base holds them, alpha-weighted
  color, alpha rounded), which reproduces every recorded PNG name exactly; for the JPEGs, whose decoded pixels depend
  on the decoder, by the same reference over the base's decoded level 0 when the new level 0 keeps the base's name, or
  over `base-jpeg/<n>.rgba.br` (the base's decoded level 0, brotli) for pictures 0, 2, 4 and 6. A JPEG outside those
  four whose level 0 changed and whose level names differ can't be judged: the test fails `INCONCLUSIVE:` naming how
  many. So a new JPEG decoder passes only if it is byte-exact on level 0 for the 496 other JPEGs, or this folder is
  redrafted with more of the base's pixels.
- **Levels 0 to 10.** Level 10 of 1024 × 640 is 1 × 1; past it a level is itself. "Full mip pyramid" is read as these
  11.
- **The gAMA fixture** is #1486's picture 1 (a PNG) with a `gAMA` chunk of 0.2 after IHDR, the value #423 AC4 uses.
  Its pyramid at the base equals picture 1's (the base decodes as stored), so it is judged against picture 1's record.

## Run them

```sh
npm ci                         # once, if node_modules is missing
PATH="$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH" CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  npx vitest run --root tests/acceptance/4370-redraft-amended --no-file-parallelism --testTimeout=3600000 parity.test.ts
node --test tests/acceptance/4370-redraft-amended/lockfile.test.mjs
npx tsc -p tests/acceptance/4370-redraft-amended/tsconfig.json   # type-check
```

`parity.test.ts` runs `deep-canvas-render`, which draws with GPUI on macOS: off macOS each test fails `INCONCLUSIVE:`.
Nothing is timed. Making the 1,000 pictures takes about 40 s; the parity run about 2 minutes on an idle M-series Mac.
`lockfile.test.mjs` copies the checkout's files (clones on APFS) to the temp folder and runs `repo-rules.mjs` three
times there, about a minute. Both write under the OS temp folder and delete what they wrote. A run with `--root` may
leave Vitest's cache in `node_modules/.vite` here; delete it. `lane.json` runs the folder alone: its files build and
run a cargo binary.

## Base

`BASE-FAILURE.txt` is this folder run at `cca70d6f7`, in this worktree with only these files added.
