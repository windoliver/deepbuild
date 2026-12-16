# #4388 AC2, blind redraft for #1927 (4388-redraft-1927)

## The criterion

`#4388.7604b288`, AC2 of #4388:

> Calling `UvMap::of` and `UvMap::at` on a thin beveled quad with aspect ratio `1e9 : 1` produces finite UVs at every bevel vertex

The ID is `#4388.` and the first 8 hex digits of the SHA-256 of that line as the issue body holds it, trimmed, white space collapsed. The base is main's head, `85163f49e1`.

## Why a redraft

The first draft of this criterion no longer compiles at the base, since #1927 changed the bevel's options. It is retired, and this folder's test becomes the criterion's test. It was written blind: nothing of the first draft, of the work's own tests or of the git history of `bevel.rs` was read.

## What was read

- Issue #4388, its body (it has no comments).
- The design: `node scripts/design-section.mjs 'docs/canvas-primitives.md#modifier-bevel'` (`--issue 4388` prints `BLOCKED`, the issue being closed), and Wrong programs and Dogfooding in `docs/technical-design.md`; `AGENTS.md`, `GLOSSARY.md`, `docs/adr/0001-code-carries-no-comments.md`.
- At the base, for what a call takes: in `crates/deep-canvas-scene3d/src/bevel.rs` the public items `bevel`, `Bevel`, `Limit`, `Affect`, `Miter`, `Plants`, `Beveled`, `UvMap` with `of` and `at`; `Poly` in `crates/deep-canvas-scene3d/src/poly.rs`; the module list of `crates/deep-canvas-scene3d/src/lib.rs`.
- Beyond those, read while finding the surfaces: in `bevel.rs` the module's doc comment, the private `order3` (the order `of`'s doc names, "its three corners that sort first"), the doc of the private `Slots`, the tail of the private profile-weights function and the first and last lines of `bevel`'s body; the first 80 lines of `bevel/params.rs`; the list of `poly.rs`'s public items.
- For the shape of a Rust redraft folder: `tests/acceptance/5335-redraft-5408/`, `tests/acceptance/2663-redraft-ac2a/` and `tests/acceptance/4382-redraft-4457/`.
- `scripts/proof-change.mjs`'s criterion ID rule and `scripts/proof-runs.mjs`'s `twinOverlay`, for the ID and the twin's form.

Not read: `tests/acceptance/4388/` (its file names were seen in `crates/deep-scene3d-render/Cargo.toml`, not their text), any test of bevel or `UvMap`, and the history of `bevel.rs`. The only `git diff` on `bevel.rs` was of this job's own twin laid in the working tree, and the check that it was taken off.

## The quad

A single open quad has no edge a bevel rounds: `bevel` gives it back unchanged, 4 points and 1 face, at the base. So the thin quad is given a thickness and every edge is rounded, the smallest closed shape whose edges have two faces each.

- The quad is `1e9` long along y and `1` wide along x at its near end, narrowing to `0.5` at its far end: corners `(0, 0)`, `(1, 0)`, `(0.75, 1e9)`, `(0.25, 1e9)`, so its length is `1e9` times its greatest width. It is the bottom face at z = 0 and the top face at z = 1 of an 8-point, 6-face solid, each face's corners given the uv `(0, 0)`, `(1, 0)`, `(1, 1)`, `(0, 1)`.
- The bevel: width `0.1`, `segments` 2, `shape` 0.5, `limit: all`, `clamp` and `harden` on, `affect: edges`, both miters `patch`, no `profile`, no plants. It gives 48 points and 38 faces.

It narrows because `UvMap::of` fits a face at the three corners that sort first in (x, y, z) order, and in a rectangle those three always meet at a right angle, so a thin rectangle never reaches the cancellation #4388 is about. In the narrowing quad, each beveled thin face's first three corners are one near corner and both far ones: their two sides meet at about `3e-10` rad, past `1e-12` in `of`'s cross product, where `uu * vv - uv * uv` cancels to exactly 0 in f64.

## The test

`thin.rs`, registered in `crates/deep-scene3d-render/Cargo.toml` (which links `deep-canvas-scene3d`) as `acceptance_4388_redraft_1927_thin`. Its failures begin with `#4388.7604b288`.

| File › test | Criterion |
| --- | --- |
| `thin.rs` › `ac2_uv_map_of_and_at_give_a_finite_uv_at_every_vertex_of_a_beveled_quad_of_aspect_1e9_to_1` | AC2 `#4388.7604b288` |

It bevels the quad through `bevel`, requires that the bevel made vertices (more points out than in), then for every face of the beveled quad calls `UvMap::of` and, for every vertex of that face, `UvMap::at` at the vertex's point. It fails listing each face `of` gives no map and each vertex whose uv is `NaN` or infinite.

## The planted twin

`twins.json` names `unguarded-gram-determinant` for `#4388.7604b288`. Its `lines.json` replaces the body of `UvMap::at` in `crates/deep-canvas-scene3d/src/bevel.rs` with the unguarded 2 × 2 Gram solve the issue describes: `let det = uu * vv - uv * uv;`, then `(du * vv - dv * uv) / det` and `(dv * uu - du * uv) / det`, with no guard. On the two beveled thin faces, faces 0 and 1, `uu`, `vv` and `uv` round to the same value and `det` is 0, so `at` gives `NaN` at their corners, and at ten bevel faces beside them: the test fails naming 52 of the beveled quad's 168 face corners.

## Wiring

The `[[test]]` entry is in `crates/deep-scene3d-render/Cargo.toml` in the working tree this job ran in, not committed by it:

```toml
[[test]]
name = "acceptance_4388_redraft_1927_thin"
path = "../../tests/acceptance/4388-redraft-1927/thin.rs"
```

## How to run

```sh
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo test --locked -p deep-scene3d-render --test acceptance_4388_redraft_1927_thin --no-run
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- cargo test --locked -p deep-scene3d-render --test acceptance_4388_redraft_1927_thin
```

It runs in well under a second, writes nothing, reads no clock and no network, and needs no GPU and no person. It needs no lane of its own.

## The runs

`BASE-RUN.txt` holds one run at the base under a test grant, where the test passes, and one with the twin laid over `bevel.rs`, where it fails for the reason the twin plants, each with its command, date, load and output.
