# Blind redraft of #142's fifth criterion: a reveal lands on the cut

> A reveal-aligned push, wipe and zoom-through put the frame where the incoming side covers half the picture (a push:
> 90% of its travel) on the cut's time, within one frame

Its ID is `#142.ee5f5cff`. Drafted from the issue, the design and an export of the base commit `c1a6965ce`. **Nothing
was run**: no build, test or type check, so there is no `BASE-FAILURE.txt`, and no twin has been seen to fail.

## What was read

- `ISSUE-142.md`, `AGENTS.md`, and `docs/canvas-primitives.md` (Transition; Transition: operator, iris and dip).
- `crates/deep-canvas-motion/src/shots.rs`, `shots/kinds.rs`, `shots/pose_fields.rs` and `curve.rs`, and
  `crates/deep-show/src/film.rs`, `frames.rs`, `snapshot.rs` and `evidence.rs`: the fields read, and lines for the twins.
- `tests/acceptance/493/` (`helpers.ts`, `transitions.test.ts`), `504-redraft-ac1/`, `504-redraft-ac8/` and
  `1832/README.md`; `scripts/twins-lint.mjs` and `scripts/proof-change.mjs`.

The base already holds reveal alignment for the three kinds, so the test is expected to pass there, and the planted
twins are its wrong programs.

## The surface

`deep-show run` (the `full` set): `deep show` presents a film, then `eval` with `pixels: true` draws each frame, read
as a PNG from the evidence store. The test reads only pictures, never a window, a progress or a coverage the program
reports.

The film is 320 x 180 at 30 frames a second. Two 2 s shots each look at a world of one flat color, and a 1 s transition
joins them with `align: "reveal"`, `progress: "in_quad"` and the kind's fields from the issue. One film is drawn a kind.

## Expected values

The cut is at 2 s, frame 60. Frames 30 to 90 are drawn: a 1 s window that touches the cut lies inside them, so the first
picture is the outgoing side alone and the last the incoming one. A frame's incoming share is the mean over its pixels
of how far each has gone from the outgoing color to the incoming one. It is the covered area for a push or a wipe, and
counts blended pixels by their blend for a zoom-through.

- A push at angle 0 that has travelled a share of its way covers that share, so its reveal is the first frame at 0.9 or more.
- A wipe and a zoom-through reveal at the first frame at 0.5 or more.
- That frame must be 59, 60 or 61, and the frame before it must already show over 0.1 of the incoming side, so a hard
  cut fails.

With `in_quad`, progress is u^2. It reaches 0.5 at u = 0.707 (the window's frame 22 of 30, 0.538) and 0.9 at u = 0.949
(frame 29, 0.934), both far from the window's middle at frame 15. The frames before hold 0.49 and 0.871.

## The twins

Each is `lines.json` over `crates/deep-canvas-motion/src/shots/kinds.rs`, named in `twins.json`.

| Twin | Plants | Expected failure |
|---|---|---|
| `reveal_aligned_on_the_window_centre` | `reveal` places the window as `center` does | push 14 frames late, wipe and zoom-through 7 |
| `push_reveals_at_half_its_travel` | a push's reveal is half its travel | push 7 frames late |
| `zoom_through_reveals_at_nine_tenths` | a zoom-through takes the push's 90% rule | zoom-through 7 frames early |

## Run it

```sh
npx vitest run --root tests/acceptance/142-redraft-ac5b --no-file-parallelism
npx tsc -p tests/acceptance/142-redraft-ac5b/tsconfig.json
```

## Not covered

Other angles, a feather, a zoom's off-centre `center`, reduced motion, 3D films and frame rates other than 30.
