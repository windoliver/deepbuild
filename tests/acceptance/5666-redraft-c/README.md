# Acceptance tests for #5666: the replica draws the 1498 note's Arabic run

Blind redraft c, written from issue #5666 and the base commit `dad329a393` only. No implementation of #5666 existed. The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft.

## What was read

- `AGENTS.md`; issue #5666 (its body and two criteria, not its comments); `docs/canvas-primitives.md`: Replica
  `deep_drive`, Text `text@1`, Look `look@1` (fonts and fallback).
- `tests/acceptance/1498/` (README, `helpers.ts`, `ac1-two-lines.test.ts`, `fixtures/note.doc.json`,
  `fixtures/record.events.jsonl`): the "#1498 fixture record" and the note the issue names.
- For surfaces only: `crates/deep-replica/src/deep_drive.rs`, `drive/mod.rs` (the `screenshot` call), `drive/plant.rs`,
  `drive/glyphs.rs`, `drive/locate.rs` (the caret locator `{item, offset}`, whose box is `[x, top, 1, line height]` in
  device pixels), `crates/deep-text/src/fonts.rs` and `crates/deep-text/fonts/`, `crates/deep-canvas-marks/looks/clean.json`'s
  `fallback`; `tests/acceptance/124/ac6-scrim.test.ts` and `tests/acceptance/377/helpers.ts` (`decodePng`) for screenshots.

## The contract

- The replica is the real `deep-drive`, built by #1498's `useDrive()` (`cargo build --locked -p deep-replica --bin
  deep-drive --features env-plants`), launched on #1498's `fixtures/record.events.jsonl`, showing #1498's
  `fixtures/note.doc.json` on session `01DD1498NT0000000000000002`'s page. Both fixtures are read in place, by path, through
  #1498's helpers; nothing is copied.
- **Planted program, for the implementer to add:** `DEEP_DRIVE_PLANT=no_arabic_fallback` (that exact name, with
  underscores, in a build with `env-plants`) is a replica whose text fallback list leaves out the Arabic face, Noto Sans
  Arabic (`NotoSansArabic-Regular.ttf`); everything else is the honest replica. Until it exists, `deep-drive` refuses the
  name and the AC2 test fails at launch; it never passes.
- Calls used, all present at the base: `launch`, `show`, `open`, `wait_for`, `probe` with `{item: "dd-note", offset}`, and
  `screenshot` with `target: "window"`, whose reply names the PNG's `path`.

## How the screenshot is judged

No library in `node_modules` rasterizes a TrueType face (there is no opentype.js, fontkit or HarfBuzz build, and AGENTS.md
allows no new dependency), and shaping the run's joined forms by hand is not something a 30-minute job can get right. So the
check reads the pixels of the run's own region and tells Arabic ink from missing-glyph boxes:

1. The region: from the caret before the space after "Paid in" (the line's offset 7) to the caret before the "a" of "and" (its offset 19; the code adds the line's start in the note), both Latin, so bidi cannot move them; its height is
   the carets' line, widened 20% each way for dots and
   descenders.
2. The window screenshot is decoded; the region's commonest colour is the ground, and a pixel more than 80 from it in any
   channel is ink. Ink is split into 8-connected marks.
3. A mark at least 6×9 px whose four bounding edges are each at least 80% inked (within 2 px) and whose inside is under half
   inked is a missing-glyph box. Any such box fails the check, naming how many and where. No letter of "ريال سعودي" is a
   closed rectangle, and Arabic dots are filled and small, so neither reads as a box.
4. With no box, the region must hold real ink: at least 2% of its pixels and at least four separate marks (the run's
   letters do not all join: ر, ل, و, د and ا break it).

This is robust to the window's size and scale, the look's colours, antialiasing and the run's exact position, because it
uses the replica's own caret positions and only shape, not exact pixels. Its limit: the pixels prove Arabic glyphs and no
missing-glyph box, not the family that drew them. That they are Noto Sans Arabic's rests on it being the only Arabic face
the look lists and the bundle ships (`crates/deep-text/fonts/`); the AC2 plant, which removes that face, must then fail.

## Criteria and tests

| AC | Tag | Test |
| --- | --- | --- |
| AC1 | `#5666.4b0853fc` | `arabic-run.test.ts`: the honest replica's screenshot passes the check |
| AC2 | `#5666.e39311c2` | `arabic-run.test.ts`: the `no_arabic_fallback` replica's screenshot fails it, naming missing-glyph boxes |

## How to run

macOS (the replica renders only there; elsewhere #1498's launcher fails `INCONCLUSIVE`), Node 24 and cargo on `PATH`:

```sh
npm ci
npx tsc -p tests/acceptance/5666-redraft-c/tsconfig.json
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  npx vitest run --root tests/acceptance/5666-redraft-c --no-file-parallelism --testTimeout=600000
```

Every replica gets `HOME` and `TMPDIR` in its own `/tmp/dd1498-*` folder (#1498's launcher), removed after the file, and is
stopped by its own PID. `lane.json` runs the file alone. Delete any `node_modules/.vite/` Vitest leaves in this folder.
