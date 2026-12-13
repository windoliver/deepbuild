# Acceptance tests for #4394: the font folder, read lazily and checked by digest (blind redraft 5596)

Written blind from issue #4394's body, `AGENTS.md`, `docs/technical-design.md` (The app's footprint, Which text shaper,
Dogfooding, Proven on the base, Wrong programs, Failing on an assertion, Criteria to tests), `docs/canvas-primitives.md`
(Look `look@1`: fonts) and the base commit `24996ee784c06b729f3fd7d01988ed98e7567186` (main, which already holds #4394's
work). No other issue, pull request, branch or commit history was read, and no earlier suite for #4394.

## What was read at the base

- `crates/deep-text/src/fonts.rs` (`FACES`, each face's file and SHA-256; `Face::bytes`, `take_loaded`, `take_refused`),
  `crates/deep-text/src/shape.rs` (`Shaper::register`), `crates/deep-fonts/src/lib.rs` (the folder beside the binary,
  the checkout fallback, `plant_system_fallback`), `docs/adr/0069-font-folder.md`, `crates/deep-text/fonts/`.
- `crates/deep-marks-render/src/lib.rs` (`raster`'s `fonts_loaded`, `font_refused`, its `font_*` plants) and
  `src/raster.rs` (a glyph's `font`), `crates/deep-canvas-marks/looks/clean.json` (the look's `body`, `cjk` and `arabic`
  files and its fallback order).
- `crates/deep-shell/src/ui/text_system.rs` and `headless.rs` (chrome text shapes through deep-text), `crates/deep-replica`
  (`deep-drive`), `scripts/app-bundle`, `scripts/app-runtime.mjs`, `scripts/release-stage.mjs`, `scripts/release.mjs`.
- For conventions and reused helpers: `tests/acceptance/124`, `1550`, `496`, `377`, `1215`, `1496`, `1832/README.md`.

The font inventory is read at run time from `FACES` in `crates/deep-text/src/fonts.rs`, each file checked against its
digest there; the look's faces come from `clean.json`. The only file names written here are the two the criterion names.

## Run them

```sh
npx tsc -p tests/acceptance/4394-redraft-5596/tsconfig.json
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  npx vitest run --root tests/acceptance/4394-redraft-5596 --no-file-parallelism --testTimeout=28800000
```

| File | Criterion | Machine |
| --- | --- | --- |
| `size.test.ts` | `#4394.b021192b` | The reference Mac: release builds of four binaries, then `npm run build`, `scripts/app-runtime.mjs` and `scripts/app-bundle` with `DEEP_APP_PROFILE=release`. The binary test also runs on Linux; the bundle test reads INCONCLUSIVE off macOS. |
| `lazy-map.test.ts` | `#4394.eecbd220` | macOS (the replica renders with GPUI's offscreen Metal renderer); INCONCLUSIVE elsewhere. Builds `deep-drive` through #124's helper. |
| `lazy-draw.test.ts` | `#4394.eecbd220` | The reference Mac, alone, for the 5 ms reading; the pixel test runs on any platform. Builds dev `deep-canvas-render` through #496's helper. |
| `refusal.test.ts` | `#4394.61d32d56` | Any platform; the system-font twin is caught on macOS, where Arial Unicode exists. |

Nothing here was run when it was drafted: the drafting machine takes no builds or timed runs outside its coordinator.

## The comparison builds, and why

- **AC1, the binaries.** The issue measures the shrink against the build that compiled every bundled face in with
  `include_bytes!`. That build's size is this commit's stripped binary plus the bytes of each face it doesn't already
  hold, since a compiled-in face adds its file to the binary verbatim. So the test builds each release binary, strips it,
  searches it for three 1,024-byte windows of every face in `FACES`, each window found in no other bundled face (the two
  JetBrains Mono files share whole tables), and judges the shrink as the summed size of the
  faces it doesn't hold, at least 13,000,000 bytes. This means the same on this base and on any later commit, needs no
  history, and grows with the inventory. Its limit: a face compiled in compressed isn't found by its windows.
- **AC1, the bundle.** The release bundle is `DeepBuild.app` as `scripts/release.mjs` makes it: `app-bundle` around a
  runtime folder from `app-runtime.mjs` (here staged from this checkout, as `--here` does). Each face counts once per
  regular file that is its exact copy or a program that holds one of its windows; links are not followed. Each face must
  count exactly once. The zipped size (`ditto`, as the release zips) is printed as a reading, never judged.
- **AC2, the pixels.** The merge base differs from this build in when faces are read and registered, never in their
  bytes, which the digest pins. Its counterpart on any commit is a process in which every bundled face was read and
  registered before the card: one `deep-canvas-render` process first draws a text holding a grapheme of every fallback
  script, then a document holding that text and the card; a fresh process draws the card alone. The card's band (the
  document's top half, where the other text never reaches) must match pixel for pixel.
- **AC2, the 5 ms.** The load time is `raster`'s `fonts_loaded` reading for the fallback face, timed by deep-text around
  the read and the digest check, in a fresh process whose first text needs that face. The replica answers no such
  reading, so the card's mapping is read from the replica and its face's load from the canvas core's own binary.

## The memory map

`lazy-map.test.ts` drives #124's `deep-drive` replica, the app's own views headless in one process, through #1550's
card fixtures and a Latin one of its own (`fixtures/card-latin.events.jsonl`), and reads that process's map with
`vmmap -w` (`/proc/<pid>/maps` on Linux). Inter must show as mapped there, or the reader can't show a face unmapped and
the test is BLOCKED; the two faces the criterion names must not show at all, which is stricter than 0 resident bytes.

## Refusal, line by line

A refused face is named once per process (`docs/adr/0069-font-folder.md`): a later text that needs it is refused by the
document check as `text.glyph_missing`. So `refusal.test.ts` runs three fresh processes of two lines each: every first
line must answer `font_refused` with the face's file, identically, and every second line must draw nothing, with the
same answer in every process.

## Twins

Each is a `twins/<name>/lines.json`, named under its tag in `twins.json`.

| Twin | Edit | Fails |
| --- | --- | --- |
| `embeds-cjk-face` | deep-fonts' `read` falls back to `include_bytes!` of the Han face | both AC1 tests: every binary holds 8.3 MB of it, so shrinks by about 11 MB; the app holds it twice |
| `ships-fonts-twice` | `app-bundle` also copies the folder into `Contents/MacOS/fonts` | the bundle test: each face ships twice |
| `reads-every-face-at-start` | deep-fonts' constructor reads every face before `main` | the map test: the Latin session maps the Han and emoji faces; the load test: no fallback face loads at the card |
| `registers-by-first-grapheme` | `Shaper::register` keeps only the text's first sorted grapheme open | the pixel test: in the fresh process the card's Han or Arabic face never registers, while the warmed process has it |
| `skips-digest` | `Face::bytes` takes any non-empty bytes as verified | the tampered-face test: the card draws |
| `falls-back-to-system-font` | `raster` runs every line with the system-font plant | the missing-face test on macOS: the card draws from Arial Unicode |

## Not decided

- Whether `deep-canvas-render`'s text module shapes a document's texts on one shaper, and keeps it between lines; the
  pixel test warms both ways so `registers-by-first-grapheme` is caught if either holds.
- Whether the replica's chrome on a Latin record needs a grapheme Inter lacks; if it does, the Han face registers as
  the first fallback and the map test fails on the base.
