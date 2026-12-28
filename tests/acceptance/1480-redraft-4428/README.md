# Blind redraft of #1480's AC2 ring test, after #4428 replaced the 32-rect ring

#1480's second criterion is "Over 1,000 new glyphs on one page in a frame, total bytes never exceed one page". Its frozen
file `tests/acceptance/1480/upload.test.ts` holds it with two tests. The second, "AC2 the ring holds 32 rects: 32 new
glyphs upload rects only, 33 take one whole-page upload", came from #1480's Scope ("Each page keeps a ring of 32 changed
rects. A reader that fell behind, or more than 32 rects, takes one whole-page upload"). #4428 replaces that ring with
coalesced dirty tracking: its Scope says adding 48 or 500 new glyphs "uploads strictly the touched strip/tiles … and never
falls back to a full 1 MB upload unless the whole page reset", and its AC2 says "a planted ring capping dirty rects at 32
fails the upload-bytes check". So a correct #4428 fails the frozen test at 33 glyphs. This folder redrafts only that
test, written blind from the inputs below at base `dc2d56347`, which holds #1480's work and none of #4428's. The
implementer doesn't edit these files (AGENTS.md, Proof); the frozen suite's other tests stand.

## What was read

- Issue #1480 (closed) and issue #4428 (open), their bodies, by `gh issue view`. Neither has comments.
- `docs/canvas-primitives.md`, Text `text@1`: Semantics ("A new glyph uploads its own rectangle into its atlas page; a
  page's generation changes only when the page restarts, and each window tracks how far it has read") and Cost ("1 MB per
  atlas page"). `docs/technical-design.md`, Dogfooding (a disputed test's redraft).
- The frozen suite `tests/acceptance/1480/`: README.md, BASE-FAILURE.txt, `helpers.ts`, `upload.test.ts`.
- For form: `tests/acceptance/1430-redraft-ac2/README.md`, `tests/acceptance/2331-redraft-1812/` (REDRAFT.md,
  BASE-RESULTS.txt, tsconfig.json), a few lane.json files, and `scripts/lanes-lists.mjs` / `scripts/lanes.mjs` (how a
  lane.json is read, and the `shared: the GPU` reason).
- At the base, only for how the surfaces are driven: `crates/deep-text/src/atlas.rs` (`PAGE`, `RING`, `changed_since`),
  `crates/deep-text-gpui/src/lib.rs` (the upload loop) and `crates/deep-text-render/src/main.rs` (the per-window report).
- No other worktree, branch, pull request, stash or later commit was read.

## What changed from the first draft

| First draft (`1480/upload.test.ts`) | This redraft (`upload.test.ts`) |
|---|---|
| `AC2 1,000+ new glyphs in one frame upload at most one page in each of two windows` | Copied unchanged: same frames, card, windows and assertions. |
| `AC2 the ring holds 32 rects: 32 new glyphs upload rects only, 33 take one whole-page upload` | Replaced by `AC2 past 32 rects no whole page: 32, 33, 48 and 500 new glyphs on a warm page each upload rects of less than one page in each of two windows`. A warm frame (`abc`) comes first, then one frame adds the burst, in two windows. For each burst and each window: the glyphs sit on one page; `upload_whole_pages` is 0 and `upload_bytes` is under 1,048,576; at least one rect is listed in `upload_rects`; and `upload_bytes` is at least the new glyphs' own bitmap bytes (Σ w × h of `new_glyphs`), so a frame that uploads nothing can't pass. Every fault is collected and named together. |
| — | Added: `AC2 the planted whole-page twin fails the same check at 33 new glyphs, naming 1,048,576 bytes`. It runs the frozen suite's `upload: "whole_page"` twin through the same check, so the check is shown to refuse a whole-page upload. |

Dropped from the first draft's ring test, because #4428 no longer states them: exactly 32 rects for 32 glyphs, an upper
bound of Σ (w + 2)(h + 2) bytes (coalesced strips or tiles can be bigger than the glyphs they hold), and one whole-page
upload at 33. Not asserted here: #4428's `<= 64 KB` for 100 glyphs on a card open. That is #4428's own criterion and
belongs to its suite. The 32 and 33 bursts are the frozen test's labels. 48 is #4428's number, made from the 33 plus
`789defghijklmno`. 500 is #4428's number, made from `many([14..18])`, which adds 520 glyphs.

The planted ring #4428 names is what the base does (`RING = 32`). The base run below shows the check failing it at 33,
48 and 500.

## How it runs

macOS only. Off macOS, or when the render answers `unsupported_platform`, the tests fail INCONCLUSIVE and never pass.
The file builds `deep-text-render` with `cargo build --locked` and reads it from `target/debug/`, as the frozen helpers
do. `lane.json` runs the folder alone (`shared: the GPU`: it draws through GPUI's offscreen Metal renderer) and lists
`upload.test.ts` as slow, the same lane `scripts/lanes-lists.mjs` gives the frozen file.

```sh
PATH=$(dirname "$(rustup which cargo)"):$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  NO_COLOR=1 scripts/lease npx vitest run --root tests/acceptance/1480-redraft-4428 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/1480-redraft-4428/tsconfig.json
```

`helpers.ts` restates the frozen helpers this file needs (the binary path, the build, the JSON line runner, the macOS
gate). It uses Node built-ins and vitest only, and imports nothing from `../1480/`. `BASE-RESULTS.txt` holds the run at
the base.

## The surfaces under test

These are the frozen suite's surfaces, unchanged. Request: `card`, `windows`, `frames: [{labels}]`, `upload: "rect" |
"whole_page"`. Report: `frames[i].new_glyphs[{w, h}]`, and per window `frames[i].windows[k].upload_bytes`,
`upload_rects`, `upload_whole_pages`, `pages`.

## Criterion to tests

| Criterion | Test | What it asserts |
|---|---|---|
| #1480 AC2: over 1,000 new glyphs on one page in a frame, total bytes never exceed one page | `AC2 1,000+ new glyphs in one frame upload at most one page in each of two windows` | ≥ 1,000 new glyphs, one page, 0 < bytes ≤ 1,048,576 in each window |
| #1480 AC2 with #4428's Scope and AC2: past 32 rects, no fallback to a full 1 MB page; a ring capped at 32 fails the upload-bytes check | `AC2 past 32 rects no whole page: …` | 32, 33, 48 and ≥ 500 new glyphs: each on one page, with no whole-page upload, under one page, at least one rect, and at least the glyphs' own bytes, in each of two windows. It fails at the base, which is that ring. |
| The check refuses a whole page | `AC2 the planted whole-page twin fails the same check at 33 new glyphs, naming 1,048,576 bytes` | The `whole_page` twin's 33-glyph frame is refused, and the refusal names 1,048,576 bytes |

## Result at the base

1 failed, 2 passed. The 1,000-glyph test passes, since one whole page is within its bound. The twin test passes. The
ring test fails for the expected reason: 33, 48 and 520 new glyphs each took one whole-page upload of 1,048,576 bytes
and listed no rect, in both windows. The 32-glyph burst passed. See `BASE-RESULTS.txt`.
