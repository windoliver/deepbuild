# Acceptance tests for #5666: the replica draws the 1498 note's Arabic run

Written first and blind, from issue #5666 and the base commit `dad329a393`. No implementation of #5666 existed. The
implementer doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft.

## What was read

- `AGENTS.md`; issue #5666 (no design section is linked: `node scripts/design-section.mjs --issue 5666`).
- `docs/canvas-primitives.md`: Replica `deep_drive`, Text `text@1` (`fallback`, `text.glyph_missing`), Look `look@1` (fonts and
  the fallback list).
- `tests/acceptance/1498/` (README, `helpers.ts`, `ac1-two-lines.test.ts`, `fixtures/note.doc.json`,
  `fixtures/record.events.jsonl`), `tests/acceptance/1175/helpers.ts` (PNG reading), `tests/acceptance/5681/` (lane file,
  `scripts/lease` build).
- For surfaces only: `crates/deep-replica/src/deep_drive.rs`, `crates/deep-replica/src/drive/{mod.rs,plant.rs,glyphs.rs,locate.rs}`,
  `crates/deep-canvas-marks/looks/clean.json` (the `arabic` face, `NotoSansArabic-Regular.ttf`, second in `fallback`).

## How to run

macOS, Node 24 and cargo on `PATH`:

```sh
npm ci                                                     # once
npx tsc -p tests/acceptance/5666/tsconfig.json             # typecheck
node scripts/throttle.mjs test --wait 60 -- \
  npx vitest run --root tests/acceptance/5666 --no-file-parallelism --testTimeout=600000
```

- `beforeAll` builds `deep-drive` once with `scripts/lease cargo build --locked -q -p deep-replica --bin deep-drive --features
  env-plants` and copies it to `/tmp/dd5666-bin-<uid>/deep-drive`.
- Each replica gets `HOME` and `TMPDIR` in its own `/tmp/dd5666-*` folder, removed after the file; each is stopped by its own
  PID. Off macOS every replica test fails `INCONCLUSIVE:` and never passes.
- #1498's fixtures are read by path from `tests/acceptance/1498/fixtures/`; nothing here copies or edits them.
- With `--root`, Vitest may write `node_modules/.vite/` under this folder; delete it before committing.

## Criteria and tests

All in `arabic-run.test.ts`.

| AC | Criterion, in short | Test |
| --- | --- | --- |
| AC1 | a replica on #1498's fixture record draws the note's Arabic run "ريال سعودي" (third line "Paid in ريال سعودي and USD by March") in Noto Sans Arabic glyphs, no missing-glyph box, read from its screenshot | the fixture holds the line; the screenshot of the honest replica passes the run check |
| AC2 | the same check fails on a program whose fallback list leaves out the Arabic face | the run check fails on the planted replica `no_arabic_fallback` |

What a test does: launch `deep-drive` on `record.events.jsonl`, `show` `note.doc.json` as session
`01DD1498NT0000000000000002`'s document, open that session's page, wait for item `dd-note`, probe the caret before the space
ahead of the run and the caret before "and" after it (#1498's `{item, offset}` locator, logical offsets), and take a window
screenshot. The run's region is the third line's caret box (top and height) between those two carets' x, inset by 1 px.

### How the screenshot is judged, and why

No library in `node_modules` shapes or rasterizes a TrueType face, and AGENTS.md allows no new dependency, so the expected
run can't be drawn here and compared pixel by pixel. The judge reads the region's pixels instead (`arabicRunFailures`): ink is
every pixel whose luma differs from the region's most common luma by more than 80; parts are its 8-connected components.

- **No missing-glyph box.** A part is a box when it is at least 5 × 8 px, each of its bounding rectangle's four sides (outermost
  two rows or columns) is at least 85% ink, and its inside (inset 30% each side) at most 15% ink: the hollow rectangle a body
  face's `.notdef` draws. Any such part fails.
- **Arabic ink is there.** At least half a line height squared of ink pixels; less fails ("no Arabic ink"), which catches a run
  drawn as nothing.
- **Joined letters.** At least one stroke part (area over 3 × (line height / 8)²) as wide as 0.7 of a line height: "سعو" joins
  into one stroke in Noto Sans Arabic; separate glyphs, boxes or Latin stand-ins don't.
- **Dots below.** At least two small parts (at most a fifth of a line height each way, not a stroke) whose top is below the
  middle of the strokes: the two dots of "ي" in "ريال" and in "سعودي".

These read script shape, not the face's identity: the face is pinned by the contract (the only bundled Arabic face is Noto Sans
Arabic, and the twin that drops it must fail). A box-free, dotted, joined run drawn from another Arabic face would pass; the
bundled look has none. The thresholds are relative to the line height the caret reports, so window scale doesn't move them.

## The contract

Everything #124's and #1498's READMEs define for `deep-drive --out <dir>` stands; these tests use `launch` with `from: "fixture"`,
`show`, `open`, `wait_for`, `probe` with the caret locator `{item, offset}` (box `[x, top, 1, h]` in device px), and `screenshot`
`{target: "window"}` (its reply's `path`, a PNG at the window's device px, the same px `probe` answers in).

### Planted program (`DEEP_DRIVE_PLANT`, an `env-plants` build only)

| Name | The wrong program | Test |
| --- | --- | --- |
| `no_arabic_fallback` | the look's fallback list the text shaper and the drawing use leaves out the Arabic face (`arabic`, Noto Sans Arabic); every other face and the rest of the replica are the honest one's | AC2 |

The implementer adds this plant to `crates/deep-replica/src/drive/plant.rs`. A planted replica may draw the run as missing-glyph
boxes, draw nothing there, or refuse the note at `show` with `text.glyph_missing`: the AC2 test takes any of those as the check
failing (a refusal must name `glyph_missing`). An unknown plant name makes the replica exit, which fails the test rather than
passing it.

## Readings a redraft may revisit

- "In Noto Sans Arabic glyphs" is read as Arabic script shape with no missing-glyph box, since no renderer is available to compare
  against the face's own outlines; see the judge above.
- "The same check" on the twin is this suite's screenshot check, run unchanged on the planted replica.
