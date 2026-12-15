# #5666 blind redraft b: the replica draws the 1498 note's Arabic run in Noto Sans Arabic

Written blind from issue #5666 (its body and two criteria), AGENTS.md, the design and the base commit `dad329a393`, by a
job that saw no implementation, branch, pull request or other `tests/acceptance/5666*` folder. The implementing agent
doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft.

| AC | ID | Test (`arabic-run.test.ts`) |
| --- | --- | --- |
| 1 | `#5666.4b0853fc` | the replica's screenshot of #1498's note shows the Arabic run as Arabic ink with no missing-glyph box |
| 2 | `#5666.e39311c2` | the same check fails on the planted replica `no_arabic_fallback` |

IDs are `scripts/proof-change.mjs`'s `criterionId`: `#5666.` and the first 8 hex of the SHA-256 of the criterion's text,
trimmed, white space collapsed.

## What was read

- Issue #5666: the note in `tests/acceptance/1498/fixtures/note.doc.json`, its third line
  `Paid in ريال سعودي and USD by March`, the run `ريال سعودي`; `looks/clean.json` lists Noto Sans Arabic
  (`NotoSansArabic-Regular.ttf`) as the Arabic fallback.
- `docs/canvas-primitives.md`: Replica `deep_drive`, Text `text@1` (`fallback: [font name] = the look's fallback list`, a
  grapheme the run's font lacks is set in the first face that has it), Look `look@1` (fonts, fallback list).
- `tests/acceptance/1498/` (README, `helpers.ts`, `ac1-two-lines.test.ts`, fixtures) as the model; its fixtures are read
  by path, never copied or edited.
- At the base, for surfaces only: `crates/deep-replica/src/deep_drive.rs` (`DEEP_DRIVE_PLANT`, `ready: false` for an
  unknown plant), `drive/mod.rs` (`show`, `open`, `wait_for`, `probe`, `screenshot` with `target: "window"` writing a PNG
  and answering its `path`), `drive/locate.rs` (the caret locator `{item, offset}`, its box `[x, top, 1, height]` in
  device pixels), `drive/plant.rs`, `drive/glyphs.rs`; `crates/deep-canvas-marks/looks/clean.json`.

## How the screenshot is judged

No library in `node_modules` rasterizes a TrueType face or shapes Arabic (no opentype.js, fontkit, harfbuzz, canvas or
sharp), and none was added, so the run isn't drawn from `NotoSansArabic-Regular.ttf` for a pixel comparison. The judge
(`arabicRunFailures` in `helpers.ts`) reads the replica's own window screenshot (PNG decoded with `node:zlib`) in device
pixels, in two regions found with the caret locator on the note's third line:

- the Latin reference, from the line's start to the caret after "Paid": its ink gives the baseline and the cap height;
- the Arabic run, from the caret after "in" to the caret before "and" (both carets sit in left-to-right text, so neither
  is a bidi boundary), with the line's caret top and height as its band.

Ink is a pixel more than 96 (sum of |ΔR|+|ΔG|+|ΔB|) from the line's commonest color. The run fails when:

1. it holds no ink;
2. any connected ink shape at least 40% of the cap height tall and 30% as wide as tall has all four sides of its bounding
   box at least 70% ink: a missing-glyph box (hollow or filled), which no Arabic letter or dot is;
3. its ink spans under half the region's width;
4. its ink reaches less than 15% of the cap height below the baseline: Noto Sans Arabic's ر and final ي (and its dots)
   fall below the baseline, which "Paid" and missing-glyph boxes don't;
5. its ink rises less than 60% of the cap height above the baseline: ا and ل do.

Why this: it doesn't depend on antialiasing, the scale or the exact glyph raster, so it holds across Macs and GPU drivers,
and it fails both ways the fallback can go wrong: boxes (the issue's picture) and an empty or flat run. What it can't tell
apart is Noto Sans Arabic from another Arabic face with the same descent and ascent; the replica sets text only in bundled
faces, and the clean look names Noto Sans Arabic as its only Arabic face. A synthetic check of the judge (nine hollow boxes on the
baseline fail with criteria 2 and 4; strokes with a descent and a rise pass) was run once by this job and not committed.

## The contract (for the implementer)

- `DEEP_DRIVE_PLANT=no_arabic_fallback`, in a build with `--features env-plants`: the replica's look's fallback list
  leaves out the Arabic face (Noto Sans Arabic); everything else is the honest replica. `Plant::parse` must accept that
  exact name; at the base it doesn't, so `deep-drive` answers `ready: false` and AC2 fails.
- Used as at the base: `launch {from: "fixture", fixture}` on `tests/acceptance/1498/fixtures/record.events.jsonl`,
  `show {session: 01DD1498NT0000000000000002, document}` with `note.doc.json`, `open {address: "session/<id>"}`,
  `wait_for {locator: {item: "dd-note"}, wait_for: {state: "visible"}}`, `probe {locator: {item: "dd-note", offset}}`
  answering the caret's `box` in device pixels, and `screenshot {target: "window"}` answering a `path` to an 8-bit RGB or
  RGBA PNG in the same device pixels.

## How to run

macOS, Node 24 and cargo on `PATH`, from the repo root:

```sh
npm ci                                                      # once
npx tsc -p tests/acceptance/5666-redraft-b/tsconfig.json    # typecheck
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- \
  npx vitest run --root tests/acceptance/5666-redraft-b --no-file-parallelism --testTimeout=600000
```

- `beforeAll` builds `deep-drive` with `cargo build --locked -q -p deep-replica --bin deep-drive --features env-plants`
  and copies it to `/tmp/dd5666b-bin-<uid>/deep-drive`; it waits up to an hour.
- Each replica gets `HOME` and `TMPDIR` in its own `/tmp/dd5666b-*` folder, removed after the file, and is stopped by its
  own PID. Off macOS each test fails `INCONCLUSIVE:` and never passes.
- `lane.json` runs the folder alone: it builds a binary and renders on the GPU.
- With `--root`, Vitest may write `node_modules/.vite/` under this folder; delete it before committing.
