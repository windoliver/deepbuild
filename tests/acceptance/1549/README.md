# Acceptance tests for #1549: a scroll paints on whole device pixels

Written blind from the issue body as retargeted on 2026-12-11 onto `deep_shell::ui`, the design section it links
(`node scripts/design-section.mjs --issue 1549`: Decided, which has no scroll row, so the issue text is the spec) and
the base commit `850a2d2bf1`. No implementation of the issue was read. The implementer doesn't edit these files.

## What was read

- The issue body and its three criteria.
- `crates/deep-shell/README.md`; in `crates/deep-shell/src/ui/`: `div.rs` (`ScrollHandle`, `overflow_y_scroll`, the
  wheel handler and the offset `prepaint` gives the children), `uniform_list.rs`, `list.rs` (`ListState`), `window.rs`
  (`scene`, `set_scale_factor`, element offsets), `window/paint.rs` (`paint_text`, `paint_quad`), `scene.rs`
  (`Primitive`, `Paint`), `glyph_tiles.rs`, `text.rs`, `layout.rs`, `test.rs`, `mod.rs` (the public entry).
- `crates/deep-shell/tests/lists.rs`, `harness.rs` and `replica_reads.rs` for how a test sends a wheel and reads the
  scene and glyph tiles.
- For the recording: `crates/deep-replica/src/drive/mod.rs` (`launch`, `act` `wheel`, `record`, `see`),
  `crates/deep-replica/src/drive/arms.rs` (the `lists` arm), and `tests/acceptance/1482/`, `tests/acceptance/991/`
  and `tests/acceptance/1184/` for a suite that drives the replica and one that reads a taste call.
- `tests/acceptance/3626/README.md` for the form of a deep-shell test target.

## Files

| File | What it is |
|---|---|
| `scroll.rs` | Criteria 1 and 2, their planted twins and a right program: the cargo test target `acceptance_1549_scroll` of `crates/deep-shell`, headless, through `deep_shell::ui` alone. |
| `shown.test.mjs` | Criterion 3: builds `deep-drive`, records the replica's `lists` arm scrolled slowly at scale 1 and reads the taste call. Node's test runner, no install. |
| `lane.json` | Alone, with `shown.test.mjs` slow. |
| `BASE-FAILURE.txt` | What each test met at the base. |

The one manifest change, at the end of `crates/deep-shell/Cargo.toml`:

```toml
[[test]]
name = "acceptance_1549_scroll"
path = "../../tests/acceptance/1549/scroll.rs"
```

It keeps the default `test = true`: the target opens no window, needs no GPU and takes seconds, so once the change
lands every `cargo test -p deep-shell` keeps the scroll on device pixels.

## How to run

From the repository root, with cargo on `PATH`:

```sh
export PATH=/opt/homebrew/opt/rustup/bin:$PATH
scripts/lease cargo test --locked -p deep-shell --test acceptance_1549_scroll --no-run
node scripts/throttle.mjs test --wait 30 -- cargo test --locked -p deep-shell --test acceptance_1549_scroll
node scripts/throttle.mjs test --wait 30 -- node --test tests/acceptance/1549/shown.test.mjs
```

`shown.test.mjs` runs `cargo build --locked -p deep-replica --bin deep-drive` itself and drives the binary in the
target folder (`$CARGO_TARGET_DIR` or `target/`). It runs on macOS only; elsewhere it reads INCONCLUSIVE.

## Criteria and tests

| Criterion | Test | What it does |
|---|---|---|
| 1 `#1549.42088bb0` | `scroll.rs` `a_div_uniform_list_and_list_with_fractional_line_heights_hold_each_rows_baseline_minus_top_at_scales_1_1_25_and_2_over_500_fractional_wheels` | For each of `div` (`.id(..).overflow_y_scroll()`), `uniform_list` and `list` (`ListState`, top aligned, every row measured), at scales 1, 1.25 and 2: 40 rows of text whose line height is 17.3 px, then 500 fractional wheels, a frame after each. After every frame each row that painted both its background and a glyph gives its baseline minus its top in device px, and that value must stay within 0.01 device px of the row's first reading. It fails naming the container, the scale, the row, both readings and the scroll offsets they were read at. |
| 1, twin | `a_planted_unsnapped_offset_fails_the_baseline_check_naming_the_row_and_offset` | The same check over a test-local column that offsets its rows by its raw stored offset, as the base's three containers do. It must fail, and its message must name a row and an offset. |
| 2 `#1549.10607a09` | `twenty_wheels_of_0_1_px_move_a_div_uniform_list_and_list_2_px_within_one_device_px` | Each of the three at scale 1, 20 wheels of 0.1 px, a frame after each: row 0's top must move 2 px within one device px. |
| 2, twin | `a_planted_snap_of_the_stored_offset_moves_0_px_and_fails_the_twenty_wheel_check` | The same check over a test-local column that snaps its stored offset to device pixels at each wheel. It must fail with a move of 0. |
| 1 and 2, right program | `a_column_snapping_only_its_painted_offset_passes_both_checks` | A test-local column that keeps its stored offset raw and snaps only the offset it paints with passes both checks. At the base nothing passes criterion 1, so this is the run that shows its reading can pass. |
| 3 `#1549.be8d15e1` | `shown.test.mjs` | See The taste call. |

## Readings where the issue leaves a choice

- **Row top** *(chosen)*: the top edge of the row's background quad in the window's scene, times the scale factor:
  device px, fractional where the quad is.
- **Baseline** *(chosen)*: the whole device pixel a row's glyphs are set on, read from what was painted: a glyph
  sprite's top in the scene times the scale (a whole device pixel, as `paint_text` places it) minus its atlas tile's
  top offset, which `deep_shell::ui::glyph_tiles` reports for each tile it watches. All glyphs of a line share it.
  The sub-pixel phase lives in the tile and is not read.
- **Holds one value** *(chosen)*: every reading of a row within 0.01 device px of its first, which is f32 noise; the
  base moves by tenths. A row is told by its colors: row n's background is `rgb(0xE00000 + n)`, its text
  `rgb(0x203000 + n)`.
- **Fractional line heights** *(chosen)*: each row is a `div` of height 17.3 px holding a 13 px text with line height
  17.3 px, so the baseline sits at a fractional depth in its row. The layout engine rounds the rows' places to whole
  px (17 or 18 apart); the scroll offset and the scale 1.25 are what move them off device pixels.
- **500 fractional wheel deltas** *(chosen)*: an xorshift32 seeded with 1549 gives each delta, −(0.05 + 0.9 u) px for
  u in [0, 1): all fractional, all downward, about −250 px in all, never at the end of the 40 rows. The offset a
  failure names is the sum of the deltas sent so far, which is the stored offset since none reaches the end.
- **The window**: 240 × 160 px, the container filling it, the scale set with `Window::set_scale_factor` before the
  first frame. Each wheel is a `ScrollWheel` event at the window's middle, then a frame.
- **20 wheels move content 2 px** *(chosen)*: row 0's background top in px before the wheels minus after them, at
  scale 1, the scale the issue calls worst and the one where a device px is a px. Within one device px is
  |moved − 2| ≤ 1.
- **The planted twins.** The issue names no plant switch in deep-shell and the tests add none: each twin is a wrong
  program this file holds, a `Column` element written against `deep_shell::ui`'s public `Element` trait that lays its
  rows out as `uniform_list` does and takes wheels as it does. Criterion 1's paints at its raw stored offset, so a row's
  quad keeps the fraction and its glyphs land on a whole pixel and a phase. Criterion 2's rounds its stored offset to
  device pixels at each wheel, so 0.1 px rounds to 0 and nothing moves.

## The taste call

`shown.test.mjs` builds `deep-drive` and launches the replica's `lists` arm (#1482) *(chosen as the page of text
rows)*: deep-shell's `uniform_list` and `list` side by side, each 1,000 rows of 32 pt reading "Row n", at 480 × 320
points and scale 1, in `frames: "dirty"` mode. Its rows paint no background or rule, so the recording shows how the
text itself moves under a slow scroll (smooth sub-pixel phases at the base, whole device pixel steps once the painted
offset snaps), not text against a drawn row edge; a page of the app's own rows would show both and needs a record
fixture and a probe of which element takes the wheel, which this job didn't run. It records at 30 frames a second while 200 wheel events of 0.35 pt, one a frame, go to the `uniform_list` and
then 200 to the `list`: each list moves 70 pt over 200 frames, about 21 pt a second. Before it keeps the recording it
checks by `see`, never by a picture, that row 5 of each list moved 70 pt within a device px. It copies the replica's
animated PNG to `target/acceptance/1549/slow-scroll-scale-1.png` and prints its SHA-256.

Then it reads `tests/acceptance/1549/TASTE.json`, in the form `scripts/taste.mjs` reads:
`{"issue": 1549, "criterion": "#1549.be8d15e1", "verdict": "looks_right" | "looks_wrong", "who", "when": ISO 8601,
"maker": {"person": …} | {"agent": {"model", "session"}}, "files": {"slow-scroll-scale-1.png": <sha256>}, "note"?}`.
No recording, no file, or a call on another SHA-256 is INCONCLUSIVE; `looks_wrong` fails; `looks_right` on exactly
this recording passes. No other test reads a picture. Attaching the recording to the PR and showing it in the session
is the implementer's; this job writes no `TASTE.json`. A recording whose bytes differ from run to run (another
machine's GPU) leaves the call on the old SHA-256, which reads INCONCLUSIVE until it is shown again.

## Legs that read BLOCKED or INCONCLUSIVE

- Criterion 3 reads INCONCLUSIVE until a taste call on the run's recording is recorded in `TASTE.json`; at the base it
  read INCONCLUSIVE with the recording taken (`BASE-FAILURE.txt`). Off macOS it reads INCONCLUSIVE; a `deep-drive`
  that doesn't build or answer reads BLOCKED.
- Criteria 1 and 2 have no BLOCKED or INCONCLUSIVE leg: the target is headless and needs no GPU.
