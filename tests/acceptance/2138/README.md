# #2138 blind acceptance tests: the marks module's limits, anchors, ranks, locale, float calls and help

Written blind from issue #2138, the design sections it links (Paint; Text animator and counter; Rules every primitive follows) and the base commit 01c5af53e.

## Run

```
cargo test -p deep-marks-render --test acceptance_2138_bounded -- --test-threads=1
cargo test -p deep-marks-render --test acceptance_2138_marks
node --test tests/acceptance/2138/lint.test.mjs
```

The two Rust files are `[[test]]` entries of deep-marks-render, not deep-canvas-marks: `bounded.rs` starts a child of its own test binary under a deadline, and the canvas lint refuses `std::process`, clocks and a target outside the crate in a canvas crate (as tests/acceptance/2660 did). Both use only deep-canvas-marks' and deep-canvas' public API. `lane.json` says why the folder runs alone.

## Tests and surfaces

| Criterion | Test | Surface |
| --- | --- | --- |
| 1 numbers check holds a text set to the row limit | `bounded.rs` `ac1_…` | `check::numbers` and `check::check` on a document with `n: 4000000000` and constant text `"7"`: no row of the set, and an `out_of_range` naming it |
| 2 series box refused before sizing | `bounded.rs` `ac2_…` | `data::decimated` with `box: [0, 0, 1e13, 60]`: `bad_doc` at `items/s/params/box` |
| 3 a set's dash keeps the 10,000 limit | `bounded.rs` `ac3_…` | `data::mark_set` on a 500 u line, `dash: [1e-6, 1e-6]`: `out_of_range` at `items/line/params/paint/stroke/dash`; first, `dash: [6, 4]` over 480 u draws 48 dashes |
| 4 per-point column on several sub-paths | `marks.rs` `ac4_…` | `scene::frame` of a `path@1` with `width: [1, 1, 8, 8]`: the stroke profile's anchor lengths `[0, 10, 10, 20]`; an open and a closed single sub-path keep `[0, 10, 20]` |
| 5 stepped fill by key is a total order | `marks.rs` `ac5_…` | `scene::frame` of a point set with `steps: {over: rows, by: key}`, one stop a rank: keys 10, 9, 5a in rows 5a, 10, 9 (the row order whose sort shows the cycle at the base) rank 9, 10, 5a; a mixed list of eight keys ranks numbers by value, then texts by text |
| 6 counter on an anchor in the view's locale | `marks.rs` `ac6_…` | the sealed text, look, data and marks2d modules run by `Session::frame` with `view(locale)` set: the counter on `items/set#head/v`, the head of a set revealed to its last row (1234.5), shows `1,234.5` in `en` and `1.234,5` in `de` |
| 7 float calls through the ops module | `lint.test.mjs` | `scripts/canvas-lint.mjs` over the checkout: no `FAIL` naming a disallowed method in animator.rs, data.rs, held.rs, chrome_fx.rs or interp.rs |
| 8 help names every accepted value | `marks.rs` `ac8_…` | each module's `Registrar` catalog after its register call: `format_notation`'s fix names `clock`, `bad_axis`'s names `zero` |

Bounds: criteria 1 to 3 run their call in a child of the test binary (`--ignored --exact child_…`), which the parent stops by its own PID after 60 s or once it holds more than 2 GiB, so the base fails instead of hanging or exhausting memory.

Deviations from the issue's wording, each because no nearer surface exists at the base:
- Criterion 1's "returns at once" is read as within the 60 s deadline and the 2 GiB cap.
- Criterion 5's "transitive over every triple" is read through the ranks of one eight-key mixed list (four numbers, four texts): a transitive comparator gives that one order. The comparator itself is private.
- Criterion 6 checks the anchor's counter in both locales; the counter on a bound value, which the issue says already shows `1.234,5`, is left out, since its reading needs a record the test would invent.
- Criterion 3's legend swatch is not tested: the issue names it in scope but gives it no criterion.
