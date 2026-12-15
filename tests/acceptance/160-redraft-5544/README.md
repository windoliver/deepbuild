# #160 arc-length cases with behavior names (redraft for #5544)

A blind redraft of `tests/acceptance/160/oracle/arclength.test.ts`, as issue #5544 asks for #160's "path length,
square traversal and tangent rotation" cases and the curve arc-length cases ported beside them. Every test of the
first draft is here with the same documents (only their IDs renamed), inputs, expected values, tolerances, planted
case and surface: `deep-canvas-render path` with its `#length` and `#at:<f>` anchors, a `trim` op, an `end` arrow
and the planted value `moved:trim`, through the parent suite's `../160/helpers.ts`, imported read-only. Names say
what each case checks; no third-party product or library name is in a title, a fixture or item ID, a variable, a
label or a failure message. The first draft and its vendored files are unchanged.

## Criteria

| Tag | Label | Text (issue #160, Acceptance criteria) |
|---|---|---|
| `#160.d7a11c75` | AC1 | A trim with start 0, end 0.25 and offset 90° on a circle covers the quarter of its length that starts 90° round it, within 0.01 u at 64 sampled points, and an offset of 450° gives the same arc |
| `#160.722b5447` | AC7 | A path drawn on by a trim from 0 to 1 over 1 s with an arrow at its end has the arrow's tip at the trim's end within 0.1 u at 0.25, 0.5 and 1 s, pointing along the tangent there within 1°, and an end attached with a 4 px gap to a 100 × 40 u box at (200, 100), from a start at (0, 120), ends at (196, 120) |
| `#160.1ee10a32` | AC13 | `#at:0.5` of a path made of a 100 u line then a 300 u line lies 100 u into the second line within 0.1 u, and `#length` reads 400 ± 0.01 u |

Tags are `scripts/proof-change.mjs` `criterionId`: the first 8 hex digits of the SHA-256 of the criterion's text,
trimmed, white space collapsed. The first draft's `ACn` labels stay beside them.

## What was read

`AGENTS.md`, `GLOSSARY.md`, `docs/adr/0001-code-carries-no-comments.md`; the Dogfooding section of
`docs/technical-design.md` and its "Wrong programs" bullet; issue #5544's body and issue #160's body (no comments of
either); `tests/acceptance/160/oracle/arclength.test.ts`, `tests/acceptance/160/oracle/README.md`,
`tests/acceptance/160/oracle/vendor/NOTICE.md`, the test names and cases in the vendored
`kurbo-9366cda80e/kurbo/src/{cubicbez,quadbez,line}.rs` and `godot-ed1daf0bf0/tests/scene/test_{curve,path_follow}_2d.cpp`,
`tests/acceptance/160/helpers.ts`; at the base, `crates/deep-canvas-marks/src/pathops.rs` and
`crates/deep-marks-render/src/raster/path_answer.rs` (for the twins), `scripts/lanes-lists.mjs`,
`scripts/proof-change.mjs` `criterionId`, the heads of the four lint scripts, and one earlier redraft folder's
`tsconfig.json` and `lane.json` and one suite's `twins.json` and `lines.json` for their shapes
(`tests/acceptance/1016-redraft-4578/`, `tests/acceptance/5540/`). Nothing else: no PR, no branch or comment of
#5544, no other `*-redraft-5544` folder, no notes folder. `node scripts/design-section.mjs --issue 160` printed
`BLOCKED`: #160 is closed and not among the open issues it reads, so #160's design sections were not printed.

## First draft to redraft

Base commit `d4164943b067034c9032dc1b7425b5903c848d87`.

| First-draft describe / test | Redraft describe / test | Shared inputs and expected values |
|---|---|---|
| AC13 kurbo's arc-length cases through #length and #at | AC13 #160.1ee10a32 arc lengths and points by arc length on curves, through #length and #at | figure `oracle-kurbo` → `oracle-arc-length-curves`, 300 × 300 |
| AC13 #length of kurbo's cubic, quadratic, accuracy cubic, line and pathological quadratic is each one's true arc length within 0.01 u | AC13 #160.1ee10a32 #length of a cubic parabola, the same parabola as a quadratic, an asymmetric arch cubic, a diagonal line and a quadratic that runs past its end and back is each one's true arc length within 0.01 u | items `cubic`, `quad`, `accuracy` → `arch`, `line`, `pathological` → `overshoot`; each ×100 moved by (50, 50) (the last as `M 0 50 Q 203 50 200 50`); lengths 100 × (0.5√5 + 0.25 ln(2 + √5)) for both parabolas, the integrated length for the arch, 100√2, 100 × 2.0008737864167325; ± 0.01 u; quadrature self-checks 1e-9 and 1e-3 |
| AC13 cubicbez_inv_arclen: #at:j/10 on the parabola, as a cubic and as a quadratic, lies j/10 of its arc length along it within 0.1 u, along its tangent within 1° | AC13 #160.1ee10a32 #at:j/10 on the parabola, as a cubic and as a quadratic, lies j/10 of its arc length along it within 0.1 u, along its tangent within 1° | `#at:0` … `#at:1` in tenths; points and angles by Gauss–Legendre arc length and bisection; 0.1 u, 1° |
| AC13 cubicbez_inv_arclen_accuracy and line_arclen: the point 50 u along kurbo's accuracy cubic, and a third of the way along its line | AC13 #160.1ee10a32 the point 50 u along the asymmetric arch cubic, and the point a third of the way along the diagonal line, lie there by arc length within 0.1 u and 1° | `#at:<50 ÷ length>` on the arch; `#at:0.3333…` on the line at its t = 1/3 point, 45°; 0.1 u, 1° |
| AC1 AC7 a trim and a trimmed arrow on kurbo's cubic, by its arc length | AC1 AC7 a trim and a trimmed arrow on the cubic parabola, by its arc length | figure `oracle-kurbo-trim` → `oracle-trimmed-parabola`, item `curve` |
| AC1 trim 0.25..0.75 of the parabola covers it from a quarter to three quarters of its arc length within 0.01 u | AC1 #160.d7a11c75 trim 0.25..0.75 of the parabola covers it from a quarter to three quarters of its arc length within 0.01 u | `trim {start 0.25, end 0.75}`; Hausdorff both ways against the parabola between those arc fractions (2049 points; output flattened at 512); 0.01 u |
| AC1 a planted change in trim's output (moved:trim) fails the arc-length reference | AC1 #160.d7a11c75 a planted change in trim's output (moved:trim) fails the arc-length reference | the same document with `planted: 'moved:trim'`; failures must name `trim` |
| AC7 an arrow at the end of the parabola trimmed to 0.25, 0.5 and 1 has its tip at that fraction of its arc length within 0.1 u, along the tangent within 1° | AC7 #160.722b5447 an arrow at the end of the parabola trimmed to 0.25, 0.5 and 1 has its tip at that fraction of its arc length within 0.1 u, along the tangent within 1° | `trim {start 0, end e}`, `ends: {end: 'arrow'}`, e ∈ {0.25, 0.5, 1}; tip 0.1 u, angle 1° |
| AC13 Godot's PathFollow2D and Curve2D cases through #at and #length | AC13 #160.1ee10a32 traversal of straight-line paths and a sample cubic through #at and #length | figure `oracle-godot` → `oracle-straight-paths`, 300 × 300 |
| AC13 PathFollow2D: the square of four 100 u lines has #length 400, and by progress ratio and by progress each point lies where Godot puts it within 0.1 u (progress 150 is 50 u into the second side) | AC13 #160.1ee10a32 a square of four 100 u lines has #length 400, and sampled by progress ratio and by progress each point lies on the square within 0.1 u (progress 150 is 50 u into the second side) | item `square`, `M 0 0 L 100 0 L 100 100 L 0 100 L 0 0`; `#length` 400 ± 0.01; ratios 0 … 1 by eighths and progress 0 … 400 by 50 (as `#at:` p ÷ 400) at the same nine points; 0.1 u |
| AC13 PathFollow2D, removal of a point: #at:0.5 of (0,0) (100,0) (100,100) is (100, 0), and of (0,0) (100,100) is (50, 50) | AC13 #160.1ee10a32 removing a point: #at:0.5 of (0,0) (100,0) (100,100) is (100, 0), and of (0,0) (100,100) is (50, 50) | items `three` → `corner`, `two` → `diagonal`; 0.1 u |
| AC13 Curve2D: a 50 u line's #length is 50 and it samples (0, 0), (0, 25), (0, 50); sample_baked_with_rotation at 25 gives each line's midpoint and its angle, 0°, 90°, 180° and −90° | AC13 #160.1ee10a32 a 50 u line's #length is 50 and it samples (0, 0), (0, 25), (0, 50); sampled with rotation 25 u along, each of four lines gives its midpoint and its angle, 0°, 90°, 180° and −90° | items `down`, `east`, `south`, `west`, `north`, moved by (100, 100); `#length` 50 ± 0.01; points (100, 100), (100, 125), (100, 150); midpoints (125, 100) 0°, (100, 125) 90°, (75, 100) 180°, (100, 75) −90°; 0.1 u, 1° |
| AC13 Curve2D's sample Bézier is longer than its 50 u chord, as Godot checks, and its #length and #at:0.5 are its arc length's within 0.01 u and 0.1 u | AC13 #160.1ee10a32 a sample cubic is longer than its 50 u chord, and its #length and #at:0.5 are its arc length's within 0.01 u and 0.1 u | item `bezier` → `sample`, `M 100 100 C 150 100 50 150 100 150`; `#length` > 50 and within 0.01 u of the integrated length; `#at:0.5` within 0.1 u and 1° |

The first draft's inline notes, kept here since this folder holds no comments: a length read from the parabola
flattened at the design's 0.1 px is about 0.037 u short, past the 0.01 u bound; `#at` by the curve's parameter puts
the cubic's `#at:0.5` at (100, 75), 16.6 u from (111.07, 87.30); a trim by the parameter ends 13.4 u off at 0.75
and starts 11.0 u off; `moved:trim` moves an arrow's tip 0.02 u, inside AC7's 0.1 u, so no planted value fails the
arrow test.

## Attribution

Each ported case keeps its upstream reference here; the first draft's vendored copies stay at
`tests/acceptance/160/oracle/vendor/` (licenses and URLs in its `NOTICE.md`).

| Redraft case | Upstream file (path in its repository) | Commit | Upstream test | License | First draft's vendor path |
|---|---|---|---|---|---|
| `cubic` (length, `#at:j/10`, the trim and the arrow) | linebender/kurbo `kurbo/src/cubicbez.rs` | `9366cda80ebb56f41e5d09509a89dbfe81bc4f5b` | `cubicbez_arclen`, `cubicbez_inv_arclen` | Apache-2.0 OR MIT | `tests/acceptance/160/oracle/vendor/kurbo-9366cda80e/kurbo/src/cubicbez.rs` |
| `quad` | linebender/kurbo `kurbo/src/quadbez.rs` | `9366cda80ebb56f41e5d09509a89dbfe81bc4f5b` | `quadbez_arclen` | Apache-2.0 OR MIT | `tests/acceptance/160/oracle/vendor/kurbo-9366cda80e/kurbo/src/quadbez.rs` |
| `arch` | linebender/kurbo `kurbo/src/cubicbez.rs` | `9366cda80ebb56f41e5d09509a89dbfe81bc4f5b` | `cubicbez_inv_arclen_accuracy` | Apache-2.0 OR MIT | `tests/acceptance/160/oracle/vendor/kurbo-9366cda80e/kurbo/src/cubicbez.rs` |
| `line` | linebender/kurbo `kurbo/src/line.rs` | `9366cda80ebb56f41e5d09509a89dbfe81bc4f5b` | `line_arclen` | Apache-2.0 OR MIT | `tests/acceptance/160/oracle/vendor/kurbo-9366cda80e/kurbo/src/line.rs` |
| `overshoot` | linebender/kurbo `kurbo/src/quadbez.rs` | `9366cda80ebb56f41e5d09509a89dbfe81bc4f5b` | `quadbez_arclen_pathological` | Apache-2.0 OR MIT | `tests/acceptance/160/oracle/vendor/kurbo-9366cda80e/kurbo/src/quadbez.rs` |
| `square` by progress ratio and by progress | godotengine/godot `tests/scene/test_path_follow_2d.cpp` | `ed1daf0bf001b61586d9930840f2f1394092c079` | `[SceneTree][PathFollow2D] Sampling with progress ratio`, `[SceneTree][PathFollow2D] Sampling with progress` | MIT | `tests/acceptance/160/oracle/vendor/godot-ed1daf0bf0/tests/scene/test_path_follow_2d.cpp` |
| `corner`, `diagonal` | godotengine/godot `tests/scene/test_path_follow_2d.cpp` | `ed1daf0bf001b61586d9930840f2f1394092c079` | `[SceneTree][PathFollow2D] Removal of a point in curve` | MIT | `tests/acceptance/160/oracle/vendor/godot-ed1daf0bf0/tests/scene/test_path_follow_2d.cpp` |
| `down` length and samples | godotengine/godot `tests/scene/test_curve_2d.cpp` | `ed1daf0bf001b61586d9930840f2f1394092c079` | `[Curve2D] Baked` / `Straight line`; `[Curve2D] Sampling` / `sample`, `samplef` | MIT | `tests/acceptance/160/oracle/vendor/godot-ed1daf0bf0/tests/scene/test_curve_2d.cpp` |
| `east`, `south`, `west`, `north` | godotengine/godot `tests/scene/test_curve_2d.cpp` | `ed1daf0bf001b61586d9930840f2f1394092c079` | `[Curve2D] Sampling` / `sample_baked_with_rotation, cubic = false` | MIT | `tests/acceptance/160/oracle/vendor/godot-ed1daf0bf0/tests/scene/test_curve_2d.cpp` |
| `sample` | godotengine/godot `tests/scene/test_curve_2d.cpp` | `ed1daf0bf001b61586d9930840f2f1394092c079` | `[Curve2D] Baked` / `Beziér Curve` (curve from `add_sample_curve_points`) | MIT | `tests/acceptance/160/oracle/vendor/godot-ed1daf0bf0/tests/scene/test_curve_2d.cpp` |

The upstream URLs are `https://github.com/linebender/kurbo/tree/9366cda80ebb56f41e5d09509a89dbfe81bc4f5b` and
`https://github.com/godotengine/godot/tree/ed1daf0bf001b61586d9930840f2f1394092c079`. The cases are ported as their
inputs and expected values (scaled and moved as the table above says), not as code, so no license notice is copied
into the test file.

## Required literals

These are inputs the surface reads, kept as they are: the anchor names `#length` and `#at:<f>`; the op `trim` with
`start` and `end`; `ends: { end: 'arrow' }` and the frame's `ends.end`; the planted value `moved:trim`, and `trim`
as the name its failures must carry; the path data strings and numbers in the table above. None names a third party.

## Wrong programs

`twins.json` maps each tag to its twins; each twin is `twins/<name>/lines.json`, each `find` matching one place at
the base (checked).

| Twin | One-line change | Redraft tests it fails, and why | First-draft test it should fail too |
|---|---|---|---|
| `curve-length-by-chord` | `Seg::length` in `crates/deep-canvas-marks/src/pathops.rs` returns every segment's chord | the `#length` of curves test (the parabola reads 141.42, not 147.89) and the sample cubic test (its `#length` reads 50, not over 50) | the same two |
| `position-by-parameter` | `Measured::t_of` in `pathops.rs` returns s ÷ l as the parameter instead of the arc-length table's | `#at:j/10` on the parabola (16.6 u off at 0.5), the trim 0.25..0.75 (13.4 u), the arrow tip at 0.25 and 0.5 (11.0 u and 16.6 u); not the arch and line test, where it moves the arch's point only 0.03 u | the same three |
| `anchors-in-y-up` | `path_answer.rs` reports each `#at` point with y negated and its angle negated | every test that reads an `#at` anchor: `#at:j/10`, the arch and line, the square, removing a point (the diagonal's (50, 50) reads (50, −50)), the line samples and rotations, and the sample cubic's midpoint | the same six |
| `planted-trim-moves-nothing` | `apply_planted` in `pathops.rs` skips the planted shift when the op is `trim` | the planted `moved:trim` test: the trim's output matches the reference, so there is no failure naming `trim` | the same |

## How to run

```sh
node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/160-redraft-5544 --no-file-parallelism
```

The parent helpers build `deep-canvas-render` once (`cargo build --locked --bin deep-canvas-render`) and fail the
tests if they can't, so run it under the machine's build rules. A twin is laid over the base's source by the proof
tooling (`scripts/proof-runs.mjs`) before the same command. Type check:
`node node_modules/typescript/bin/tsc -p tests/acceptance/160-redraft-5544/tsconfig.json`.

## What was not run

The tests themselves, on the base or on any twin: no cargo, no vitest, as this job's rules say. Run were the type
check (clean), `scripts/twins-lint.mjs`, `scripts/comment-ratchet.mjs`, `scripts/glossary-lint.mjs` and
`scripts/wait-ratchet.mjs` (no finding names this folder), and a check that each twin's `find` lines match exactly
one place at the base. The twins' effects above are worked out from the code and from the first draft's own
figures, not observed.
