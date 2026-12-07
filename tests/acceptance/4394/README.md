# Acceptance tests for #4394: the bundled faces leave the binaries for one verified font folder beside them

Written first, blind, from issue #4394, its comments, epic #4366 and the design sections it links, at base commit
`d26dfa8e4` (origin/main), by a job that never saw an implementation. The implementing agent doesn't edit these
files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- Issue #4394 and the owner's rulings in its comments of 2026-12-03, which bind these tests:
  - the static Inter faces stay, and all 11 faces move out of the binaries;
  - "<= 8 MB compressed" is read and recorded, not judged; the folder ships uncompressed and mmappable, each file once;
  - the loader sits at the binaries' edge (the canvas lint keeps `std::fs` out of deep-text); deep-text holds the
    SHA-256 manifest and verifies a face's bytes when it is handed them.
- Epic #4366; #417 (bundled faces, fallback); #1550 (the Chinese and Arabic question cards); #1496 (more scripts).
- `docs/canvas-primitives.md`: Text `text@1`, Look `look@1` ("bundled fonts only", no system font).
- At the base: `crates/deep-text/src/fonts.rs` (`FACES`, 11 faces by `include_bytes!`, 15,146,600 bytes),
  `crates/deep-text/fonts/`, `crates/deep-marks-render/src/{lib,raster}.rs` (`raster`, its `planted` values, the
  glyph report's `font`), `crates/deep-app/src/lib.rs` (`add_fonts`), `crates/deep-show/src/shaper.rs`,
  `crates/deep-replica/src/drive/` (deep-drive), `scripts/app-bundle`, `scripts/release.mjs` (the zip), and the suites
  `tests/acceptance/{417,1550,124,4428,3503}/` for conventions.

## Criteria and tests

| Criterion (from #4394, as the owner ruled) | Tests |
| --- | --- |
| AC1. deep-app, deep-show, deep-replica and deep-canvas-render each shrink by at least 13 MB stripped; each font file ships once; the compressed size is recorded | `size.test.ts`: each of the four binaries is built at HEAD and at the merge base (a `git archive` of it under `$CARGO_TARGET_DIR/acceptance-4394/base/<commit>/`), stripped, and must be ≥ 13,000,000 bytes smaller; no stripped binary holds a 4 KB probe from any of the 11 faces; `scripts/app-bundle`'s `DeepBuild.app` holds each face exactly once, as `Contents/Resources/fonts/<file>`; its `ditto -c -k` zip size is printed as a `READING`. Twins: the base measured against itself and a binary 12.9 MB smaller are refused; the base's `deep-app` beside a fonts folder ships each face twice and is refused, and a folder missing a face is refused |
| AC2. A Latin-only session maps 0 bytes of NotoSansSC-Regular.otf and NotoEmoji-Regular.ttf | `mapping.test.ts`: `deep-canvas-render raster` drawing a Latin caption, and a `deep-drive` replica launched on the Latin-only Needs you fixture (`docs/spikes/338/fixtures/needs-you.events.jsonl`), each read with `vmmap -wide <pid>`: neither face has resident bytes, no mapped binary of ours carries their bytes, and the files' access times show they were never read. Twins: the same process after a Han caption is named; the merge base's `deep-canvas-render` is refused (both faces compiled in) |
| AC2. CJK or Arabic text loads the verified fallback face in < 5 ms; pixels byte-identical to the base | `mapping.test.ts`: a Han and an Arabic caption, each in a fresh process, report the face's load time in `fonts_loaded`; one reading each, load printed; a reading is a PASS only on a reference Mac (Mac15,7, Mac15,12, Mac17,10, Mac18,1) with the one-minute load under half the cores, else `INCONCLUSIVE:`. The Han, Arabic and #417 four-script captions, and #1550's Chinese and Arabic question cards in the replica, hash to the merge base's pixels and faces. Twins: the budget refuses 5 ms and 9 ms and calls a loaded reading INCONCLUSIVE; a caption moved by one pixel hashes differently |
| AC3. A tampered or missing pack file is refused deterministically against the embedded SHA-256 digests, with no system-font fallback | `refusal.test.ts`: one flipped byte in NotoSansSC-Regular.otf refuses a Han caption, naming the file, identically in two runs; a missing NotoSansArabic-Regular.ttf and a tampered InterVariable.ttf each refuse; an intact folder draws from its own files and nothing outside them. Twins: the planted `font_skips_digest` loader draws the tampered face and the check fails it; the planted `font_system_fallback` loader draws a missing face from outside the folder and the check fails it; the merge base, which ignores the folder, draws beside a tampered one and the check fails it |
| AC4. The #390, #417, #496, #856, #1496 and #1550 suites pass unchanged | Not copied. Run them as they are (How it runs). #1496 has no suite at the base: it is open, and nothing under `tests/acceptance/` or `crates/deep-text/tests/` names it; it applies once it lands |

## How it runs

On the reference Mac (vmmap and the replica are macOS only):

```
export PATH=~/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH
NO_COLOR=1 npx vitest run --root tests/acceptance/4394 --no-file-parallelism
```

The files build with cargo and honour `CARGO_TARGET_DIR`; the merge base is `git merge-base HEAD origin/main`, built
from its own archive. Work files go under `$CARGO_TARGET_DIR/acceptance-4394/`. `lane.json` runs the folder alone.
From an empty target the two sides' builds take hours on a loaded machine; later runs reuse them.

AC4, unchanged suites:

```
NO_COLOR=1 npx vitest run --root tests/acceptance/390 --no-file-parallelism
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 npx vitest run --root tests/acceptance/417 --no-file-parallelism
NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 npx vitest run --root tests/acceptance/496 --no-file-parallelism
NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 npx vitest run --root tests/acceptance/856 --no-file-parallelism
npx vitest run --root tests/acceptance/1550 --no-file-parallelism --testTimeout=600000
cargo test --locked -p deep-text
```

The last line covers #1496's `deep-text` test once it lands.

## Surfaces these tests read that the base lacks

The implementation supplies exactly these names.

- The font folder: a directory named `fonts` beside the running executable (`<dir of current_exe>/fonts/<file>`)
  holding the 11 face files under their base names (`Inter-Regular.ttf`, `Inter-Medium.ttf`, `Inter-SemiBold.ttf`,
  `InterVariable.ttf`, `JetBrainsMono-Regular.ttf`, `JetBrainsMono-Medium.ttf`, `STIXTwoMath-Regular.ttf`,
  `Caveat-Regular.ttf`, `NotoSansSC-Regular.otf`, `NotoSansArabic-Regular.ttf`, `NotoEmoji-Regular.ttf`), byte-equal
  to the base's `crates/deep-text/fonts/`. deep-canvas-render and deep-drive read it there; a test hard-links the
  built binary into a fresh folder and copies the faces beside it.
- `DeepBuild.app` from `scripts/app-bundle` (it prints the bundle's path last on stdout): the faces at
  `Contents/Resources/fonts/<file>`, the only copy of each anywhere in the bundle.
- A face is opened only when text first needs it: a Latin-only process never reads or maps NotoSansSC-Regular.otf or
  NotoEmoji-Regular.ttf.
- `deep-canvas-render raster` answer: `fonts_loaded: [{file, ms}]`, each face this line opened and verified, by base
  name, with the milliseconds its read and SHA-256 check took.
- `deep-canvas-render raster` refusal for a face whose bytes fail its digest or whose file is missing: the answer line
  `{"ok": false, "code": "font_refused", "file": "<base name>"}`. (A process that exits non-zero with no answer line
  and names the file on stderr also counts as refused.)
- Two `planted` values on a `raster` line: `font_skips_digest`, a loader that draws whatever bytes the file holds,
  and `font_system_fallback`, a loader that draws a missing face from a system font, its glyphs' `font` the system
  file's path.
- Glyph reports keep #417's `font` field; with the folder in use it may be `crates/deep-text/fonts/<file>` or a path
  under the folder, and the comparison with the base reads only its base name.

At the base, the AC2 mapping twins and the pixel comparison need no new surface: the base passes them or its twin is
refused on its own.
