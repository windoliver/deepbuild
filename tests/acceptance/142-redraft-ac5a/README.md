# Blind redraft of #142's reveal criterion

> A reveal-aligned push, wipe and zoom-through put the frame where the incoming side covers half the picture (a push:
> 90% of its travel) on the cut's time, within one frame

Its ID is `#142.ee5f5cff`, which both tests carry. Nothing was run to write this suite: no build, test, type-check or
lint. Every claim below about a result is arithmetic or reading.

## What was read

- Issue #142 as saved for this job, and AGENTS.md (Proof).
- `docs/canvas-primitives.md`: Transition, and Transition: operator, iris and dip. `docs/technical-design.md`: Wrong
  programs, Dogfooding.
- At the base commit `c1a6965ce`: `crates/deep-show/src/main.rs` (the `deep show` and `eval` calls), `film.rs`,
  `frames.rs` (an `eval` with `pixels`), `evidence.rs`; `crates/deep-canvas-motion/src/shots.rs`, `shots/kinds.rs` and
  `shots/pose_fields.rs` (where a transition is compiled and placed), `curve.rs` (the ease names);
  `crates/deep-canvas-marks/looks/clean.json` (its roles); `scripts/twins-lint.mjs` and `criterionId` in
  `scripts/proof-change.mjs`.
- `tests/acceptance/493/` (`helpers.ts`, `transitions.test.ts`), `504-redraft-ac1/` and `504-redraft-ac8/`
  (`helpers.ts`, a test file), and `1832/README.md` (the line form of a twin).

The base already places a reveal-aligned window for these three kinds, so the merge base passes if it is right. The
planted twins are the wrong programs.

## The surface

`deep-show run` with one JSON scenario on stdin, built once with `cargo build --locked --bin deep-show
--no-default-features --features full`. The scenario presents a film with `deep show`, then calls `eval` with
`pixels: true` at each sampled frame. Each picture is read from the evidence store by the SHA-256 its reply names.

The film is 320 × 180 px at 60 frames a second and 4 s long. The shot `first` (0 to 2 s) shows a page in the `ground`
role, white; `second` (2 to 4 s) shows one in `ink`, near black. One transition joins them, with the design's fields:
`kind`, `span: 1s`, `align: reveal`, and `progress` of `in_cubic` or `out_cubic`. The cut is at 2 s, frame 120.

## What is measured

Each picture's mean color is placed on the line between the outgoing page alone (frame 30) and the incoming page alone
(frame 210), both outside every window. That share is the part of the picture the incoming side covers:

- a wipe covers by area;
- a push with angle 0 covers by area too, and its area is its travel, so 90% of its travel is a share of 0.9;
- a zoom-through covers by area or by blending, and the mean reads either.

The test takes frames 90 to 150 in order, finds the first whose share reaches the threshold (0.5, or 0.9 for a push)
and requires it to be frame 119, 120 or 121.

## The arithmetic

With u = k ÷ 60 at frame k of the window, `in_cubic` is u³ and `out_cubic` is 1 − (1 − u)³.

| Progress | First k at 0.5 | First k at 0.9 |
|---|---|---|
| `in_cubic` | 48 (0.512; 47 gives 0.481) | 58 (0.903; 57 gives 0.857) |
| `out_cubic` | 13 (0.519; 12 gives 0.488) | 33 (0.909; 32 gives 0.898) |

The window therefore starts 48, 58, 13 or 33 frames before the cut, never longer than a neighbouring shot. Neither ease
reaches its threshold at k = 30, so a window centred on the cut misses it. A linear wipe would reach half at k = 30 and
could not tell the two apart.

## The twins

Both edit `crates/deep-canvas-motion/src/shots/kinds.rs`.

| Twin | What it plants | What the tests read |
|---|---|---|
| `reveal-aligns-on-the-centre` | `align: reveal` centres the window on the cut, as `align: center` does | the wipe and the zoom-through reveal at frames 138 and 103, the push at 148 and 123; both tests fail |
| `push-reveals-at-half-its-travel` | a push's reveal is where it covers half the picture, not 90% of its travel | the push is at 90% at frames 130 and 140; the push test fails, the other passes |

## Run

```sh
npx vitest run --root tests/acceptance/142-redraft-ac5a --no-file-parallelism
npx tsc -p tests/acceptance/142-redraft-ac5a/tsconfig.json
```

The suite runs alone, since it builds with cargo (`lane.json`). It reads no timing. The binary and the evidence are kept
in a temporary folder of the file's own, removed after it.

## Not covered

Other angles, feather, a zoom-through's `center`, other frame rates, and a film recipe's own transitions. A zoom-through
that showed anything but its two pages, such as a dark border, would count toward the share.
